/**
 * Minimal structured logger.
 *
 * - Emits single-line JSON so entries are easy to ship to an aggregator.
 * - Redacts sensitive fields (passwords, tokens, cookies) before printing.
 * - Never logs full medical record payloads: callers should log identifiers,
 *   not clinical content.
 */

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 } as const;
export type LogLevel = keyof typeof LEVELS;

const SENSITIVE_KEY_PATTERN =
  /pass(word)?|secret|token|authorization|cookie|api[-_]?key|otp|pin|ssn|creditcard/i;

const MAX_DEPTH = 6;

function redact(value: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
  if (value === null || value === undefined) return value;
  if (depth > MAX_DEPTH) return '[Truncated]';
  if (typeof value === 'string') return value.length > 2000 ? `${value.slice(0, 2000)}…` : value;
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Error) {
    return { name: value.name, message: value.message, stack: value.stack };
  }
  if (typeof value === 'object') {
    if (seen.has(value as object)) return '[Circular]';
    seen.add(value as object);
    if (Array.isArray(value)) {
      return value.slice(0, 50).map((item) => redact(item, depth + 1, seen));
    }
    const output: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      output[key] = SENSITIVE_KEY_PATTERN.test(key) ? '[REDACTED]' : redact(val, depth + 1, seen);
    }
    return output;
  }
  return String(value);
}

const currentLevel: LogLevel = (process.env.LOG_LEVEL as LogLevel | undefined) ?? 'info';

function emit(level: Exclude<LogLevel, 'silent'>, message: string, meta?: unknown): void {
  if (LEVELS[level] < LEVELS[currentLevel]) return;
  const payload = {
    level,
    time: new Date().toISOString(),
    message,
    ...(meta === undefined ? {} : { meta: redact(meta) }),
  };
  const line = JSON.stringify(payload);
  if (level === 'error') process.stderr.write(`${line}\n`);
  else process.stdout.write(`${line}\n`);
}

export const logger = {
  debug: (message: string, meta?: unknown) => emit('debug', message, meta),
  info: (message: string, meta?: unknown) => emit('info', message, meta),
  warn: (message: string, meta?: unknown) => emit('warn', message, meta),
  error: (message: string, meta?: unknown) => emit('error', message, meta),
  child: (context: Record<string, unknown>) => ({
    debug: (message: string, meta?: unknown) => emit('debug', message, { ...context, ...(meta as object) }),
    info: (message: string, meta?: unknown) => emit('info', message, { ...context, ...(meta as object) }),
    warn: (message: string, meta?: unknown) => emit('warn', message, { ...context, ...(meta as object) }),
    error: (message: string, meta?: unknown) => emit('error', message, { ...context, ...(meta as object) }),
  }),
};

export type Logger = typeof logger;
