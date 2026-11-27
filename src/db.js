import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomBytes } from 'node:crypto';
import { config } from './config.js';

mkdirSync(dirname(config.dbPath), { recursive: true });
export const db = new DatabaseSync(config.dbPath);

db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS merchants (
  id               INTEGER PRIMARY KEY,
  slug             TEXT UNIQUE NOT NULL,
  name             TEXT NOT NULL,
  lat              REAL,
  lng              REAL,
  timezone         TEXT NOT NULL DEFAULT 'Africa/Algiers',
  default_message  TEXT NOT NULL DEFAULT '',
  stamps_required  INTEGER NOT NULL DEFAULT 10,
  reward_text      TEXT NOT NULL DEFAULT 'Free coffee',
  color            TEXT NOT NULL DEFAULT '#3b2416',
  admin_token      TEXT UNIQUE NOT NULL,
  staff_pin        TEXT NOT NULL,
  active_slot_id   INTEGER,
  broadcast        TEXT NOT NULL DEFAULT '',
  created_at       TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS slots (
  id           INTEGER PRIMARY KEY,
  merchant_id  INTEGER NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
  label        TEXT NOT NULL DEFAULT '',
  start_time   TEXT NOT NULL,   -- 'HH:MM'
  end_time     TEXT NOT NULL,   -- 'HH:MM' (may be < start => crosses midnight)
  message      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cards (
  id                INTEGER PRIMARY KEY,
  serial            TEXT UNIQUE NOT NULL,
  short_code        TEXT UNIQUE NOT NULL,
  auth_token        TEXT NOT NULL,
  merchant_id       INTEGER NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
  stamps            INTEGER NOT NULL DEFAULT 0,
  rewards_available INTEGER NOT NULL DEFAULT 0,
  rewards_redeemed  INTEGER NOT NULL DEFAULT 0,
  last_visit_at     TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        INTEGER NOT NULL   -- unix seconds, used as Apple's update tag
);

CREATE TABLE IF NOT EXISTS registrations (
  device_id   TEXT NOT NULL,
  push_token  TEXT NOT NULL,
  serial      TEXT NOT NULL REFERENCES cards(serial) ON DELETE CASCADE,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (device_id, serial)
);

CREATE TABLE IF NOT EXISTS events (
  id          INTEGER PRIMARY KEY,
  merchant_id INTEGER NOT NULL,
  card_id     INTEGER,
  type        TEXT NOT NULL,   -- join | stamp | redeem | slot_change | broadcast
  detail      TEXT,
  at          TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

// lightweight migrations for columns added after the first release
const cols = db.prepare('PRAGMA table_info(merchants)').all().map((c) => c.name);
if (!cols.includes('lang')) db.exec("ALTER TABLE merchants ADD COLUMN lang TEXT NOT NULL DEFAULT 'ar'");
if (!cols.includes('logo')) db.exec('ALTER TABLE merchants ADD COLUMN logo BLOB'); // PNG bytes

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

export const logEvent = (merchantId, type, cardId = null, detail = null) =>
  db.prepare('INSERT INTO events (merchant_id, card_id, type, detail) VALUES (?, ?, ?, ?)')
    .run(merchantId, cardId, type, detail);
