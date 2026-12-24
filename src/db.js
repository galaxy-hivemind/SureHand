// One small database interface over two Postgres engines:
// Neon (through `pg`) when DATABASE_URL is set, PGlite (Postgres inside Node) otherwise.
import fs from 'node:fs';

const SCHEMA = `
create table if not exists rooms (
  id         text primary key,
  state      jsonb not null,
  version    integer not null default 1,
  created_at timestamptz not null default now()
);
create table if not exists media (
  id         uuid primary key,
  room_id    text not null references rooms(id) on delete cascade,
  kind       text not null,
  mime       text not null,
  bytes      bytea not null,
  sha256     text not null,
  created_at timestamptz not null default now()
);
create index if not exists media_room_idx on media(room_id, created_at);
create table if not exists ai_usage (
  day    text not null,
  model  text not null,
  calls  integer not null,
  primary key (day, model)
);
create table if not exists app_secrets (
  name  text primary key,
  value text not null
);
`;

export class ConfigError extends Error {
  status = 503;
  expose = true;
}

export function databaseKind(env = process.env) {
  if (env.DATABASE_URL) return 'postgres';
  // Vercel's disk is read-only and temporary, so there is no safe fallback there.
  return env.VERCEL ? 'missing' : 'pglite';
}

async function openPostgres(env) {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({
    connectionString: env.DATABASE_URL,
    max: 5,
    idleTimeoutMillis: 5000,
    connectionTimeoutMillis: 15000,
  });
  pool.on('error', (err) => console.error('idle database connection failed:', err.message));
  if (env.VERCEL) {
    const { attachDatabasePool } = await import('@vercel/functions');
    attachDatabasePool(pool);
  }
  try {
    // Two instances starting at once must not create the tables together.
    // A multi-statement query is one transaction, so the lock covers all of it.
    await pool.query(`select pg_advisory_xact_lock(727001);${SCHEMA}`);
  } catch (err) {
    await pool.end();
    throw err;
  }
  return {
    async query(text, params) {
      const result = await pool.query(text, params);
      return { rows: result.rows, changed: result.rowCount ?? 0 };
    },
    close: () => pool.end(),
  };
}

async function openPglite(env) {
  const { PGlite } = await import('@electric-sql/pglite');
  const dir = env.PGLITE_DIR || '.data/pg';
  if (dir !== 'memory') fs.mkdirSync(dir, { recursive: true });
  const lite = dir === 'memory' ? new PGlite() : new PGlite(dir);
  await lite.exec(SCHEMA);
  return {
    async query(text, params) {
      const result = await lite.query(text, params);
      return { rows: result.rows, changed: result.affectedRows ?? 0 };
    },
    close: () => lite.close(),
  };
}

let opening;

export async function getDb() {
  const kind = databaseKind();
  if (kind === 'missing') {
    throw new ConfigError('The database is not set up yet: add DATABASE_URL in Vercel.');
  }
  opening ??= (kind === 'postgres' ? openPostgres : openPglite)(process.env).catch((err) => {
    opening = undefined;
    throw err;
  });
  return opening;
}

export async function closeDb() {
  if (!opening) return;
  const db = await opening;
  opening = undefined;
  await db.close();
}
