// Data access + business rules (stamps, rewards). Routes and pass builders call this.
import { db, token, shortCode, now, logEvent } from './db.js';
import { isValidTime } from './slots.js';
import { t, statusLine, LANGS, DEFAULT_SLOTS, guessLang } from './i18n.js';

/** Accept a PNG logo up to 300 KB; returns its width/height. Apple Wallet only takes PNG. */
export function setLogo(merchantId, buf) {
  if (!buf || buf.length === 0) {
    db.prepare('UPDATE merchants SET logo = NULL WHERE id = ?').run(merchantId);
    return null;
  }
  if (buf.length > 300 * 1024) throw new Error('Logo must be 300 KB or smaller');
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (!buf.subarray(0, 8).equals(sig) || buf.toString('ascii', 12, 16) !== 'IHDR') throw new Error('Logo must be a PNG image');
  const width = buf.readUInt32BE(16), height = buf.readUInt32BE(20);
  if (width < 60 || height < 60 || width > 2000 || height > 2000) throw new Error('Logo must be between 60 and 2000 pixels on each side');
  db.prepare('UPDATE merchants SET logo = ? WHERE id = ?').run(buf, merchantId);
  return { width, height };
}

export const getMerchantBySlug = (slug) => db.prepare('SELECT * FROM merchants WHERE slug = ?').get(slug);
export const getMerchantByAdmin = (t) => db.prepare('SELECT * FROM merchants WHERE admin_token = ?').get(t);
export const getMerchantById = (id) => db.prepare('SELECT * FROM merchants WHERE id = ?').get(id);
export const listMerchants = () => db.prepare('SELECT * FROM merchants').all();
export const getSlots = (merchantId) =>
  db.prepare('SELECT * FROM slots WHERE merchant_id = ? ORDER BY id').all(merchantId);

export const getCardBySerial = (serial) => db.prepare('SELECT * FROM cards WHERE serial = ?').get(serial);
export const getCardByCode = (merchantId, code) =>
  db.prepare('SELECT * FROM cards WHERE merchant_id = ? AND (short_code = ? OR serial = ?)')
    .get(merchantId, String(code).trim().toUpperCase(), String(code).trim());

const slugify = (s) =>
  String(s).toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').slice(0, 40)
  || 'shop';

export function createMerchant(input) {
  const name = String(input.name || '').trim();
  if (!name) throw new Error('Name is required');
  let slug = slugify(input.slug || name);
  if (getMerchantBySlug(slug)) slug = `${slug}-${token(2)}`;
  const adminToken = token(16);
  const pin = String(input.staff_pin || Math.floor(1000 + Math.random() * 9000));
  if (!/^\d{4,8}$/.test(pin)) throw new Error('Cashier PIN must be 4–8 digits');
  const timezone = input.timezone || 'America/New_York';
  try { new Intl.DateTimeFormat('en', { timeZone: timezone }); } catch { throw new Error('Unknown timezone'); }
  const lang = LANGS.includes(input.lang) ? input.lang : guessLang(timezone);
  const defaults = DEFAULT_SLOTS[lang];
  const stamps = Number(input.stamps_required || 10);
  if (!Number.isInteger(stamps) || stamps < 2 || stamps > 30) throw new Error('Stamps required must be 2–30');
  db.prepare(`INSERT INTO merchants
      (slug, name, lat, lng, timezone, default_message, stamps_required, reward_text, color, admin_token, staff_pin, lang)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(slug, name, numOrNull(input.lat), numOrNull(input.lng), timezone,
      input.default_message || defaults.default(name), stamps,
      String(input.reward_text || '').trim() || 'Free coffee', normColor(input.color), adminToken, pin, lang);
  const m = getMerchantBySlug(slug);
  if (input.default_slots !== false) replaceSlots(m.id, defaults.slots);
  return m;
}

export function updateMerchant(id, input) {
  const m = getMerchantById(id);
  const stamps = Number(input.stamps_required ?? m.stamps_required);
  if (!Number.isInteger(stamps) || stamps < 2 || stamps > 30) throw new Error('Stamps required must be 2–30');
  try { new Intl.DateTimeFormat('en', { timeZone: input.timezone ?? m.timezone }); }
  catch { throw new Error('Unknown timezone'); }
  const lang = input.lang ?? m.lang;
  if (!LANGS.includes(lang)) throw new Error(`Language must be one of ${LANGS.join(', ')}`);
  const pin = String(input.staff_pin ?? m.staff_pin);
  if (!/^\d{4,8}$/.test(pin)) throw new Error('Cashier PIN must be 4–8 digits');
  db.prepare('UPDATE merchants SET lang = ? WHERE id = ?').run(lang, id);
  db.prepare(`UPDATE merchants SET name = ?, lat = ?, lng = ?, timezone = ?, default_message = ?,
      stamps_required = ?, reward_text = ?, color = ?, staff_pin = ? WHERE id = ?`)
    .run(String(input.name ?? m.name).trim() || m.name,
      input.lat === undefined ? m.lat : numOrNull(input.lat),
      input.lng === undefined ? m.lng : numOrNull(input.lng),
      input.timezone ?? m.timezone, input.default_message ?? m.default_message, stamps,
      input.reward_text ?? m.reward_text, normColor(input.color ?? m.color), pin, id);
}

export function replaceSlots(merchantId, slots) {
  if (!Array.isArray(slots) || slots.length > 6) throw new Error('Up to 6 time slots');
  for (const s of slots) {
    if (!isValidTime(s.start_time) || !isValidTime(s.end_time)) throw new Error('Slot times must be HH:MM');
    if (!String(s.message || '').trim()) throw new Error('Every slot needs a message');
    if (String(s.message).length > 120) throw new Error('Slot messages must be 120 characters or less');
  }
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM slots WHERE merchant_id = ?').run(merchantId);
    const ins = db.prepare('INSERT INTO slots (merchant_id, label, start_time, end_time, message) VALUES (?, ?, ?, ?, ?)');
    for (const s of slots) ins.run(merchantId, String(s.label || ''), s.start_time, s.end_time, String(s.message).trim());
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
}

export function createCard(merchantId) {
  const serial = crypto.randomUUID();
  let code = shortCode();
  while (db.prepare('SELECT 1 FROM cards WHERE short_code = ?').get(code)) code = shortCode();
  db.prepare('INSERT INTO cards (serial, short_code, auth_token, merchant_id, updated_at) VALUES (?, ?, ?, ?, ?)')
    .run(serial, code, token(20), merchantId, now());
  const card = getCardBySerial(serial);
  logEvent(merchantId, 'join', card.id);
  return card;
}

/**
 * Add one stamp. When the card is full it resets to 0 and a reward becomes available.
 * Returns { card, rewardUnlocked, message } where message is the Wallet notification text.
 */
export function addStamp(card, merchant) {
  let stamps = card.stamps + 1;
  let rewards = card.rewards_available;
  let rewardUnlocked = false;
  if (stamps >= merchant.stamps_required) { stamps = 0; rewards += 1; rewardUnlocked = true; }
  db.prepare(`UPDATE cards SET stamps = ?, rewards_available = ?, last_visit_at = datetime('now'),
      updated_at = ? WHERE id = ?`).run(stamps, rewards, bumpTag(card), card.id);
  logEvent(merchant.id, 'stamp', card.id);
  const updated = getCardBySerial(card.serial);
  const message = rewardUnlocked ? t(merchant).ready(merchant.reward_text) : statusLine(updated, merchant);
  return { card: updated, rewardUnlocked, message };
}

export function redeemReward(card, merchant) {
  if (card.rewards_available < 1) throw new Error('No reward available on this card');
  db.prepare(`UPDATE cards SET rewards_available = rewards_available - 1,
      rewards_redeemed = rewards_redeemed + 1, updated_at = ? WHERE id = ?`).run(bumpTag(card), card.id);
  logEvent(merchant.id, 'redeem', card.id);
  return getCardBySerial(card.serial);
}

/** Mark every card of a merchant as changed (slot change, settings change, broadcast). */
export function touchAllCards(merchantId) {
  db.prepare('UPDATE cards SET updated_at = MAX(updated_at + 1, ?) WHERE merchant_id = ?').run(now(), merchantId);
}

export function setBroadcast(merchantId, text) {
  const t = String(text || '').trim().slice(0, 140);
  db.prepare('UPDATE merchants SET broadcast = ? WHERE id = ?').run(t, merchantId);
  touchAllCards(merchantId);
  logEvent(merchantId, 'broadcast', null, t);
}

export function stats(merchantId) {
  const q = (sql) => db.prepare(sql).get(merchantId);
  return {
    cards: q('SELECT COUNT(*) n FROM cards WHERE merchant_id = ?').n,
    walletDevices: q(`SELECT COUNT(DISTINCT r.device_id) n FROM registrations r
                      JOIN cards c ON c.serial = r.serial WHERE c.merchant_id = ?`).n,
    stamps7d: q(`SELECT COUNT(*) n FROM events WHERE merchant_id = ? AND type = 'stamp'
                 AND at >= datetime('now', '-7 days')`).n,
    redeemed: q(`SELECT COUNT(*) n FROM events WHERE merchant_id = ? AND type = 'redeem'`).n,
    returning: q(`SELECT COUNT(*) n FROM (SELECT card_id FROM events WHERE merchant_id = ? AND type = 'stamp'
                  GROUP BY card_id HAVING COUNT(*) >= 2)`).n,
  };
}

// Apple compares update tags as strings/numbers; must strictly increase per change.
const bumpTag = (card) => Math.max(card.updated_at + 1, now());
const numOrNull = (v) => (v === '' || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));
const normColor = (c) => (/^#[0-9a-fA-F]{6}$/.test(String(c || '')) ? c : '#3b2416');
