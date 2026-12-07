
# Clinic Management System
A production-oriented **Clinic Management System** for a private clinic: React + TypeScript
front end, Express + TypeScript REST API, **PostgreSQL** (via Prisma) as the single datastore.
The UI is **Dari (RTL)** by default and is built to add Pashto/English later.

> Phase 1 (foundation) is implemented and verified: authentication, RBAC, users & roles,
> patients, appointments, reception/queue, a role-aware dashboard, settings, notifications,
> and a shared, permission-gated SPA shell.

## Tech stack

| Layer      | Technology                                                                 |
| ---------- | -------------------------------------------------------------------------- |
| Front end  | React 18, TypeScript, Vite 6, Tailwind CSS 3, TanStack Query 5, React Router 6, react-hook-form + Zod, Recharts, lucide-react |
| Back end   | Node.js, Express 4, TypeScript, Zod, JWT + opaque refresh sessions, bcryptjs, helmet, express-rate-limit |
| Data       | PostgreSQL, Prisma ORM (typed client, migrations, seed)                     |
| Tooling    | npm workspaces (monorepo), tsup (server build), tsx (dev), Vitest           |

## Repository layout

```
.
├─ shared/      # Zod schemas, enums, permission catalog & role templates (used by client + server)
├─ server/      # Express API, Prisma schema/migrations/seed
│  ├─ prisma/   # schema.prisma, migrations/, seed.ts
│  └─ src/      # config, lib, middleware, modules/*
├─ client/      # React SPA (Vite)
│  └─ src/      # components, pages, hooks, context, i18n, lib
├─ scripts/     # backup.mjs (pg_dump/pg_restore helper)
└─ .env.example # environment template
```

## Prerequisites

- **Node.js ≥ 20** and npm.
- A **PostgreSQL** database (local, Docker, or a hosted instance).
- PostgreSQL client tools (`pg_dump`, `psql`) on `PATH` — only needed for backups/restores.

## Quick start (local)

```bash
# 1. Install dependencies (everything is installed from the workspace root)
npm install

# 2. Create your environment file and set DATABASE_URL + JWT secrets
cp .env.example .env        # Windows PowerShell: Copy-Item .env.example .env

# 3. Generate the Prisma client and apply migrations
npm run db:generate
npm run db:deploy           # applies server/prisma/migrations (use db:migrate in dev)

# 4. Seed roles, permissions, settings, catalog and demo data
npm run db:seed

# 5. Run the API and the SPA together
npm run dev
```

- API: http://localhost:4000/api  (health check: `GET /api/health`)
- SPA: http://localhost:5173  (Vite proxies `/api` and `/storage` to the API)

### Demo account (development seed only)

The seed creates one administrator account:

| Username | Password       | Role                 |
| -------- | -------------- | -------------------- |
| `admin`  | `Clinic@12345` | System Administrator |

Override the demo password with `SEED_DEFAULT_PASSWORD`. Create receptionist, doctor, finance,
pharmacy, laboratory and other staff accounts from **Users** after signing in as an administrator.
At login, choose the account's role before entering its username and password. The selected role
must match the role assigned to that account.

> The seed is idempotent and intended for **development/testing only** — never run it against
> production data.

## npm scripts (run from the repository root)

| Script                 | Purpose                                                   |
| ---------------------- | --------------------------------------------------------- |
| `npm run dev`          | Run API (`tsx watch`) and SPA (Vite) together             |
| `npm run dev:server`   | Run the API only                                          |
| `npm run dev:client`   | Run the SPA only                                          |
| `npm run build`        | Build shared → server (tsup) → client (Vite)              |
| `npm start`            | Start the compiled API (`server/dist`)                    |
| `npm run typecheck`    | Typecheck all workspaces                                  |
| `npm test`             | Run the server test suite (Vitest)                        |
| `npm run db:generate`  | Regenerate the Prisma client                              |
| `npm run db:migrate`   | Create/apply a migration in development                   |
| `npm run db:deploy`    | Apply committed migrations (production)                   |
| `npm run db:seed`      | Seed permissions/roles/settings/catalog/demo data         |
| `npm run db:studio`    | Open Prisma Studio                                        |
| `npm run backup`       | Create a compressed PostgreSQL backup (see below)         |

## Security model

- Passwords hashed with **bcrypt** (`PASSWORD_HASH_ROUNDS`, default 12).
- **JWT access tokens** (short-lived) plus **opaque refresh tokens** stored as SHA-256 hashes
  in an httpOnly cookie; sessions are validated server-side and expire after an idle timeout.
- **Account lockout** after repeated failed logins.
- **RBAC is enforced on the backend** via a `module.action` permission catalog
  (`requirePermission` / `requireAnyPermission`). The front end reuses the same catalog purely
  to hide or disable controls — it is never the source of truth.
- **Audit logging** for sensitive actions; medical data is never written to logs.
- Helmet security headers, CORS allow-list, global + auth rate limiting, optional HTTPS redirect.

## API surface (Phase 1)

All routes are mounted under `/api`:

`/health`, `/auth`, `/dashboard`, `/users`, `/roles`, `/patients` (+ documents),
`/appointments`, `/visits`, `/staff`, `/settings`, `/notifications`.

Responses use a consistent envelope (`{ data }` / `{ error }`), and list endpoints return a
paginated result (`{ items, page, pageSize, total }`).

## Backups & recovery

`scripts/backup.mjs` wraps `pg_dump`/`psql` and honours the backup environment variables:

```bash
npm run backup                      # create a compressed backup (gzip, optional AES-256-GCM)
npm run backup -- --list            # list existing backups
npm run backup -- --restore <file>  # restore a backup into DATABASE_URL
npm run backup -- --prune           # delete backups older than BACKUP_RETENTION_DAYS
```

| Variable                  | Default   | Meaning                                            |
| ------------------------- | --------- | -------------------------------------------------- |
| `DATABASE_URL`            | —         | PostgreSQL connection string (required)            |
| `BACKUP_DIR`              | `backups` | Output directory                                   |
| `BACKUP_RETENTION_DAYS`   | `30`      | Older backups are pruned automatically             |
| `BACKUP_ENCRYPTION_KEY`   | _(empty)_ | When set, backups are AES-256-GCM encrypted        |

Recommended operating targets: schedule the backup **at least daily** (RPO ≤ 24h) and rehearse
a `--restore` into a scratch database so recovery completes within the **4h** RTO.

## Deployment (Replit / Node host)

1. Provision a PostgreSQL database and set `DATABASE_URL` (Replit Secret or `.env`).
2. Set strong `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET`, and `CORS_ORIGINS` to your SPA origin.
3. Build and migrate:
   ```bash
   npm install
   npm run build
   npm run db:deploy
   ```
4. Start the server with `npm start` (serves the API on `PORT`). Serve `client/dist` as static
   assets, or run Vite with `VITE_API_PROXY` pointing at the API origin.
5. Schedule `npm run backup` daily and store the output off-host.

## Project status

**Implemented (Phase 1):** monorepo scaffolding; Prisma schema (~33 normalized tables) +
initial migration + seed; server core (env, logging, errors, pagination, audit, atomic sequence
numbering, timezone helpers); authentication & sessions; RBAC; users & roles management;
patients (+ allergies, documents, duplicate detection/merge); appointments; reception/visits
queue; role-aware dashboard (live PostgreSQL stats); clinic settings; notifications; and the
permission-gated RTL SPA shell.

**Planned next phases:** examinations (immutable finalized + addendums), electronic
prescriptions with allergy checks and partial dispensing, laboratory result versioning/approval,
pharmacy/inventory (FEFO, negative-stock prevention), billing with dual AFN/USD cash drawers,
payroll & doctor commissions, reports with PDF/Excel export, and the automated backup scheduler.

