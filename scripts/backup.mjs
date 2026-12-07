#!/usr/bin/env node
/**
 * PostgreSQL backup / restore helper for the Clinic Management System.
 *
 * Usage:
 *   npm run backup                     # create a compressed backup
 *   npm run backup -- --list           # list existing backups
 *   npm run backup -- --restore <file> # restore a previously created backup
 *   npm run backup -- --prune          # delete backups older than retention
 *
 * Configuration (process env, falling back to the repository `.env`):
 *   DATABASE_URL            PostgreSQL connection string (required)
 *   BACKUP_DIR              Output directory             (default: backups)
 *   BACKUP_RETENTION_DAYS   Retention window in days      (default: 30)
 *   BACKUP_ENCRYPTION_KEY   If set, backups are AES-256-GCM encrypted
 *
 * Recovery objectives supported by this script:
 *   - RPO (max data loss) 24h  -> schedule `npm run backup` at least daily
 *   - RTO (max downtime)  4h   -> `--restore` the latest dump into a fresh DB
 */
import { spawn } from 'node:child_process';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { createReadStream, createWriteStream, readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createGunzip, createGzip } from 'node:zlib';
import { finished, pipeline } from 'node:stream/promises';

const BACKUP_PREFIX = 'clinic-backup-';
const ENCRYPTED_SUFFIX = '.enc';
const MAGIC = Buffer.from('CLINICBAK1'); // 10 bytes
const IV_LENGTH = 12;
const TAG_LENGTH = 16;
const HEADER_LENGTH = MAGIC.length + IV_LENGTH;

/** Minimal .env loader so the script works without extra dependencies. */
function loadEnvFile(filePath) {
  let content;
  try {
    content = readFileSync(filePath, 'utf8');
  } catch {
    return;
  }
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const separator = line.indexOf('=');
    if (separator === -1) continue;
    const key = line.slice(0, separator).trim();
    if (!key || key in process.env) continue;
    let value = line.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

function loadEnv() {
  for (const candidate of ['.env', '.env.local', 'server/.env']) {
    loadEnvFile(path.resolve(process.cwd(), candidate));
  }
}

function resolveBackupDir() {
  return path.resolve(process.cwd(), process.env.BACKUP_DIR?.trim() || 'backups');
}

function resolveRetentionDays() {
  const parsed = Number.parseInt(process.env.BACKUP_RETENTION_DAYS ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 30;
}

function requireDatabaseUrl() {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    console.error('DATABASE_URL is required. Set it in the environment or the repository .env file.');
    process.exit(1);
  }
  return url;
}

/** Spawn a command, streaming stdout to `onStdout`. Rejects on non-zero exit. */
function run(command, args, { onStdout } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    if (child.stdout) {
      if (onStdout) child.stdout.on('data', onStdout);
      else child.stdout.resume();
    }
    child.stderr?.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('error', (error) => {
      if (error.code === 'ENOENT') {
        reject(new Error(`"${command}" was not found on PATH. Install the PostgreSQL client tools.`));
        return;
      }
      reject(error);
    });
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} exited with code ${code}${stderr ? `\n${stderr.trim()}` : ''}`));
    });
  });
}

function timestamp() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return (
    `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
    `-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  );
}

function deriveKey(secret) {
  return scryptSync(secret, 'clinic-backup-salt', 32);
}

/** Encrypt `src` (already gzipped) into `dest`: MAGIC | IV | ciphertext | GCM tag. */
async function encryptFile(src, dest, secret) {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv('aes-256-gcm', deriveKey(secret), iv);
  const output = createWriteStream(dest);
  output.write(Buffer.concat([MAGIC, iv]));
  await pipeline(createReadStream(src), cipher, output, { end: false });
  output.end(cipher.getAuthTag());
  await finished(output);
}

/** Decrypt an encrypted backup into `dest` (still gzipped). */
async function decryptFile(src, dest, secret) {
  const stats = await fs.stat(src);
  const handle = await fs.open(src, 'r');
  let iv;
  let tag;
  try {
    const header = Buffer.alloc(HEADER_LENGTH);
    await handle.read(header, 0, HEADER_LENGTH, 0);
    if (!header.subarray(0, MAGIC.length).equals(MAGIC)) {
      throw new Error('Not a recognised clinic backup file (bad magic header).');
    }
    iv = header.subarray(MAGIC.length);
    tag = Buffer.alloc(TAG_LENGTH);
    await handle.read(tag, 0, TAG_LENGTH, stats.size - TAG_LENGTH);
  } finally {
    await handle.close();
  }

  const decipher = createDecipheriv('aes-256-gcm', deriveKey(secret), iv);
  decipher.setAuthTag(tag);
  const payload = createReadStream(src, { start: HEADER_LENGTH, end: stats.size - TAG_LENGTH - 1 });
  await pipeline(payload, decipher, createWriteStream(dest));
}

async function createBackup() {
  const databaseUrl = requireDatabaseUrl();
  const backupDir = resolveBackupDir();
  await fs.mkdir(backupDir, { recursive: true });

  const encryptionKey = process.env.BACKUP_ENCRYPTION_KEY?.trim();
  const baseName = `${BACKUP_PREFIX}${timestamp()}.sql.gz`;
  const fileName = encryptionKey ? `${baseName}${ENCRYPTED_SUFFIX}` : baseName;
  const filePath = path.join(backupDir, fileName);
  const gzipPath = path.join(backupDir, `${baseName}.tmp`);

  console.log(`Creating backup -> ${filePath}`);

  const dumpArgs = ['--no-owner', '--no-privileges', '--clean', '--if-exists', '--dbname', databaseUrl];
  const { PassThrough } = await import('node:stream');
  const dumpStream = new PassThrough();

  const writePipeline = pipeline(dumpStream, createGzip({ level: 9 }), createWriteStream(gzipPath));
  await run('pg_dump', dumpArgs, { onStdout: (chunk) => dumpStream.write(chunk) });
  dumpStream.end();
  await writePipeline;

  if (encryptionKey) {
    await encryptFile(gzipPath, filePath, encryptionKey);
    await fs.rm(gzipPath, { force: true });
  } else {
    await fs.rename(gzipPath, filePath);
  }

  const stats = await fs.stat(filePath);
  console.log(`Backup complete: ${fileName} (${(stats.size / 1024 / 1024).toFixed(2)} MB)`);
  await pruneBackups({ silent: true });
}

async function listBackups() {
  const backupDir = resolveBackupDir();
  let entries;
  try {
    entries = await fs.readdir(backupDir);
  } catch {
    console.log(`No backups found (directory "${backupDir}" does not exist yet).`);
    return;
  }
  const backups = entries.filter((name) => name.startsWith(BACKUP_PREFIX)).sort();
  if (backups.length === 0) {
    console.log('No backups found.');
    return;
  }
  console.log(`Backups in ${backupDir}:`);
  for (const name of backups) {
    const stats = await fs.stat(path.join(backupDir, name));
    console.log(`  ${name}  ${(stats.size / 1024 / 1024).toFixed(2)} MB  ${stats.mtime.toISOString()}`);
  }
}

async function pruneBackups({ silent = false } = {}) {
  const backupDir = resolveBackupDir();
  const cutoff = Date.now() - resolveRetentionDays() * 24 * 60 * 60 * 1000;

  let entries;
  try {
    entries = await fs.readdir(backupDir);
  } catch {
    return 0;
  }

  let removed = 0;
  for (const name of entries) {
    if (!name.startsWith(BACKUP_PREFIX)) continue;
    const filePath = path.join(backupDir, name);
    const stats = await fs.stat(filePath);
    if (stats.mtimeMs < cutoff) {
      await fs.rm(filePath, { force: true });
      removed += 1;
      if (!silent) console.log(`Removed expired backup: ${name}`);
    }
  }
  if (!silent) console.log(removed > 0 ? `Pruned ${removed} expired backup(s).` : 'Nothing to prune.');
  return removed;
}

async function restoreBackup(fileName) {
  const databaseUrl = requireDatabaseUrl();
  const backupDir = resolveBackupDir();
  const filePath = path.isAbsolute(fileName) ? fileName : path.join(backupDir, fileName);

  try {
    await fs.access(filePath);
  } catch {
    console.error(`Backup file not found: ${filePath}`);
    process.exit(1);
  }

  const encryptionKey = process.env.BACKUP_ENCRYPTION_KEY?.trim();
  const isEncrypted = filePath.endsWith(ENCRYPTED_SUFFIX);
  if (isEncrypted && !encryptionKey) {
    console.error('This backup is encrypted. Set BACKUP_ENCRYPTION_KEY to restore it.');
    process.exit(1);
  }

  console.log(`Restoring ${filePath} into the database referenced by DATABASE_URL...`);

  let sourcePath = filePath;
  let decryptedPath = null;
  if (isEncrypted) {
    decryptedPath = `${filePath}.restore.tmp`;
    await decryptFile(filePath, decryptedPath, encryptionKey);
    sourcePath = decryptedPath;
  }

  const psql = spawn('psql', ['--dbname', databaseUrl, '--set', 'ON_ERROR_STOP=on', '--quiet'], {
    stdio: ['pipe', 'inherit', 'inherit'],
  });

  const psqlDone = new Promise((resolve, reject) => {
    psql.on('error', (error) => {
      if (error.code === 'ENOENT') {
        reject(new Error('"psql" was not found on PATH. Install the PostgreSQL client tools.'));
        return;
      }
      reject(error);
    });
    psql.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`psql exited with code ${code}`))));
  });

  try {
    await pipeline(createReadStream(sourcePath), createGunzip(), psql.stdin);
    await psqlDone;
  } finally {
    if (decryptedPath) await fs.rm(decryptedPath, { force: true });
  }

  console.log('Restore complete.');
}

function printHelp() {
  console.log(`Clinic backup utility

  npm run backup                      Create a compressed (optionally encrypted) backup
  npm run backup -- --list            List existing backups
  npm run backup -- --restore <file>  Restore a backup into DATABASE_URL
  npm run backup -- --prune           Delete backups older than BACKUP_RETENTION_DAYS

Environment: DATABASE_URL, BACKUP_DIR, BACKUP_RETENTION_DAYS, BACKUP_ENCRYPTION_KEY`);
}

async function main() {
  loadEnv();
  const [command, ...rest] = process.argv.slice(2);
  const recognized = new Set(['--list', '--prune', '--restore', '--help', '-h']);

  if (command && !recognized.has(command)) {
    console.error(`Unknown option: ${command}\n`);
    printHelp();
    process.exit(1);
  }

  if (command === '--help' || command === '-h') {
    printHelp();
    return;
  }
  if (command === '--list') {
    await listBackups();
    return;
  }
  if (command === '--prune') {
    await pruneBackups();
    return;
  }
  if (command === '--restore') {
    const file = rest[0];
    if (!file) {
      console.error('Usage: npm run backup -- --restore <file>');
      process.exit(1);
    }
    await restoreBackup(file);
    return;
  }
  await createBackup();
}

main().catch((error) => {
  console.error(`Backup failed: ${error.message}`);
  process.exit(1);
});
