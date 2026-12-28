// Postgres (Supabase) connection and small helpers shared by the data layer.
import postgres from 'postgres';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { config } from './config.js';

if (!config.databaseUrl) console.warn('[db] DATABASE_URL is not set; database calls will fail.');

const host = (() => { try { return new URL(config.databaseUrl).hostname; } catch { return ''; } })();
const isLocal = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(host) || /sslmode=disable/.test(config.databaseUrl);

export const sql = postgres(config.databaseUrl, {
  prepare: false,               // Supabase's transaction pooler (port 6543) does not keep prepared statements
  max: Number(process.env.DB_POOL_MAX || 5),
  idle_timeout: 20,             // serverless: let idle connections go
  connect_timeout: 10,
  ssl: isLocal ? false : 'require',
  onnotice: () => {},
  // counts and Apple update tags are int8; JS numbers are plenty for them
  types: { bigint: { to: 20, from: [20], serialize: (x) => String(x), parse: (x) => Number(x) } },
});

/** Create or update the tables (idempotent). Supabase users can paste db/schema.sql instead. */
export async function migrate() {
  const ddl = readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8');
  await sql.unsafe(ddl).simple();
}

export const token = (bytes = 16) => randomBytes(bytes).toString('hex');
export const now = () => Math.floor(Date.now() / 1000);

/** 8-char human-readable code (no 0/O/1/I) printed under the QR for manual entry. */
export function shortCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(8);
  let s = '';
  for (const b of bytes) s += alphabet[b % alphabet.length];
  return s;
}

export const logEvent = (merchantId, type, cardId = null, detail = null, tx = sql) =>
  tx`INSERT INTO events (merchant_id, card_id, type, detail) VALUES (${merchantId}, ${cardId}, ${type}, ${detail})`;
