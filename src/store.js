// Data access + business rules (stamps, rewards). Routes and pass builders call this.
import { sql, token, shortCode, now, logEvent } from './db.js';
import { isValidTime } from './slots.js';
import { t, statusLine, LANGS, DEFAULT_SLOTS, guessLang } from './i18n.js';

// Merchant columns without the logo bytes (the logo is loaded only where it is needed).
const M = sql`id, slug, name, lat, lng, timezone, lang, default_message, stamps_required, reward_text, color,
  admin_token, staff_pin, active_slot_id, broadcast, owner_user_id, owner_email, plan_status,
  billing_pending_at, created_at, (logo IS NOT NULL) AS has_logo`;
const one = (rows) => rows[0] || null;

/** Accept a PNG logo up to 300 KB; returns its width/height. Apple Wallet only takes PNG. */
export async function setLogo(merchantId, buf) {
  if (!buf || buf.length === 0) {
    await sql`UPDATE merchants SET logo = NULL WHERE id = ${merchantId}`;
    return null;
  }
  if (buf.length > 300 * 1024) throw new Error('Logo must be 300 KB or smaller');
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (!buf.subarray(0, 8).equals(sig) || buf.toString('ascii', 12, 16) !== 'IHDR') throw new Error('Logo must be a PNG image');
  const width = buf.readUInt32BE(16), height = buf.readUInt32BE(20);
  if (width < 60 || height < 60 || width > 2000 || height > 2000) throw new Error('Logo must be between 60 and 2000 pixels on each side');
  await sql`UPDATE merchants SET logo = ${buf} WHERE id = ${merchantId}`;
  return { width, height };
}
export const getLogo = async (merchantId) =>
  one(await sql`SELECT logo FROM merchants WHERE id = ${merchantId}`)?.logo || null;

export const getMerchantBySlug = async (slug) => one(await sql`SELECT ${M} FROM merchants WHERE slug = ${slug}`);
export const getMerchantByAdmin = async (tk) => one(await sql`SELECT ${M} FROM merchants WHERE admin_token = ${tk}`);
export const getMerchantById = async (id) => one(await sql`SELECT ${M} FROM merchants WHERE id = ${id}`);
export const getMerchantForOwner = async (slug, userId) =>
  one(await sql`SELECT ${M} FROM merchants WHERE slug = ${slug} AND owner_user_id = ${userId}`);
export const listMerchantsForOwner = (userId) =>
  sql`SELECT ${M} FROM merchants WHERE owner_user_id = ${userId} ORDER BY created_at`;
export const listMerchants = () => sql`SELECT ${M} FROM merchants ORDER BY id`;
export const getSlots = (merchantId) => sql`SELECT * FROM slots WHERE merchant_id = ${merchantId} ORDER BY id`;

/** All slots grouped by merchant id, in one query (used by the scheduler). */
export async function slotsByMerchant() {
  const map = new Map();
  for (const s of await sql`SELECT * FROM slots ORDER BY merchant_id, id`) {
    if (!map.has(s.merchant_id)) map.set(s.merchant_id, []);
    map.get(s.merchant_id).push(s);
  }
  return map;
}

export const getCardBySerial = async (serial) => one(await sql`SELECT * FROM cards WHERE serial = ${serial}`);
export async function getCardByCode(merchantId, code) {
  const c = String(code).trim();
  return one(await sql`SELECT * FROM cards WHERE merchant_id = ${merchantId}
    AND (short_code = ${c.toUpperCase()} OR serial = ${c})`);
}
export const serialsOf = async (merchantId) =>
  (await sql`SELECT serial FROM cards WHERE merchant_id = ${merchantId}`).map((r) => r.serial);
export const cardsOf = (merchantId) => sql`SELECT * FROM cards WHERE merchant_id = ${merchantId}`;

const slugify = (s) =>
  String(s).toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').slice(0, 40)
  || 'shop';

/** `owner` = { userId, email } when Clerk is on. */
export async function createMerchant(input, owner = null) {
  const name = String(input.name || '').trim();
  if (!name) throw new Error('Name is required');
  if (name.length > 60) throw new Error('Name must be 60 characters or less');
  let slug = slugify(input.slug || name);
  if (await getMerchantBySlug(slug)) slug = `${slug}-${token(2)}`;
  const adminToken = token(16);
  const pin = String(input.staff_pin || Math.floor(1000 + Math.random() * 9000));
  if (!/^\d{4,8}$/.test(pin)) throw new Error('Cashier PIN must be 4–8 digits');
  const timezone = input.timezone || 'America/New_York';
  try { new Intl.DateTimeFormat('en', { timeZone: timezone }); } catch { throw new Error('Unknown timezone'); }
  const lang = LANGS.includes(input.lang) ? input.lang : guessLang(timezone);
  const defaults = DEFAULT_SLOTS[lang];
  const stamps = Number(input.stamps_required || 10);
  if (!Number.isInteger(stamps) || stamps < 2 || stamps > 30) throw new Error('Stamps required must be 2–30');
  const row = {
    slug, name, lat: numOrNull(input.lat), lng: numOrNull(input.lng), timezone,
    default_message: input.default_message || defaults.default(name), stamps_required: stamps,
    reward_text: String(input.reward_text || '').trim().slice(0, 40) || 'Free coffee', color: normColor(input.color),
    admin_token: adminToken, staff_pin: pin, lang,
    owner_user_id: owner?.userId || null, owner_email: owner?.email || null,
  };
  const [{ id }] = await sql`INSERT INTO merchants ${sql(row)} RETURNING id`;
  if (input.default_slots !== false) await replaceSlots(id, defaults.slots);
  return getMerchantById(id);
}

export async function updateMerchant(id, input) {
  const m = await getMerchantById(id);
  const stamps = Number(input.stamps_required ?? m.stamps_required);
  if (!Number.isInteger(stamps) || stamps < 2 || stamps > 30) throw new Error('Stamps required must be 2–30');
  try { new Intl.DateTimeFormat('en', { timeZone: input.timezone ?? m.timezone }); }
  catch { throw new Error('Unknown timezone'); }
  const lang = input.lang ?? m.lang;
  if (!LANGS.includes(lang)) throw new Error(`Language must be one of ${LANGS.join(', ')}`);
  const pin = String(input.staff_pin ?? m.staff_pin);
  if (!/^\d{4,8}$/.test(pin)) throw new Error('Cashier PIN must be 4–8 digits');
  await sql`UPDATE merchants SET
      name = ${String(input.name ?? m.name).trim().slice(0, 60) || m.name},
      lat = ${input.lat === undefined ? m.lat : numOrNull(input.lat)},
      lng = ${input.lng === undefined ? m.lng : numOrNull(input.lng)},
      timezone = ${input.timezone ?? m.timezone},
      default_message = ${String(input.default_message ?? m.default_message).slice(0, 120)},
      stamps_required = ${stamps},
      reward_text = ${String(input.reward_text ?? m.reward_text).slice(0, 40)},
      color = ${normColor(input.color ?? m.color)},
      staff_pin = ${pin}, lang = ${lang}
    WHERE id = ${id}`;
}

export async function replaceSlots(merchantId, slots) {
  if (!Array.isArray(slots) || slots.length > 6) throw new Error('Up to 6 time slots');
  for (const s of slots) {
    if (!isValidTime(s.start_time) || !isValidTime(s.end_time)) throw new Error('Slot times must be HH:MM');
    if (!String(s.message || '').trim()) throw new Error('Every slot needs a message');
    if (String(s.message).length > 120) throw new Error('Slot messages must be 120 characters or less');
  }
  await sql.begin(async (tx) => {
    await tx`DELETE FROM slots WHERE merchant_id = ${merchantId}`;
    for (const s of slots) {
      await tx`INSERT INTO slots (merchant_id, label, start_time, end_time, message)
        VALUES (${merchantId}, ${String(s.label || '').slice(0, 40)}, ${s.start_time}, ${s.end_time}, ${String(s.message).trim()})`;
    }
  });
}

export async function createCard(merchantId) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const serial = crypto.randomUUID();
    try {
      const [card] = await sql`INSERT INTO cards (serial, short_code, auth_token, merchant_id, updated_at)
        VALUES (${serial}, ${shortCode()}, ${token(20)}, ${merchantId}, ${now()}) RETURNING *`;
      await logEvent(merchantId, 'join', card.id);
      return card;
    } catch (e) {
      if (e.code !== '23505') throw e; // unique violation on short_code: try another code
    }
  }
  throw new Error('Could not create a card, please try again');
}

/**
 * Add one stamp. When the card is full it resets to 0 and a reward becomes available.
 * Runs in one statement so two quick scans can't lose a stamp.
 * Returns { card, rewardUnlocked, message } where message is the Wallet notification text.
 */
export async function addStamp(card, merchant) {
  const need = merchant.stamps_required;
  const [updated] = await sql`UPDATE cards SET
      stamps = CASE WHEN stamps + 1 >= ${need} THEN 0 ELSE stamps + 1 END,
      rewards_available = rewards_available + CASE WHEN stamps + 1 >= ${need} THEN 1 ELSE 0 END,
      last_visit_at = now(),
      updated_at = GREATEST(updated_at + 1, ${now()})
    WHERE id = ${card.id}
    RETURNING *, (rewards_available > ${card.rewards_available} AND stamps = 0) AS reward_unlocked`;
  await logEvent(merchant.id, 'stamp', card.id);
  const rewardUnlocked = Boolean(updated.reward_unlocked);
  delete updated.reward_unlocked;
  const message = rewardUnlocked ? t(merchant).ready(merchant.reward_text) : statusLine(updated, merchant);
  return { card: updated, rewardUnlocked, message };
}

export async function redeemReward(card, merchant) {
  const [updated] = await sql`UPDATE cards SET rewards_available = rewards_available - 1,
      rewards_redeemed = rewards_redeemed + 1, updated_at = GREATEST(updated_at + 1, ${now()})
    WHERE id = ${card.id} AND rewards_available >= 1 RETURNING *`;
  if (!updated) throw new Error('No reward available on this card');
  await logEvent(merchant.id, 'redeem', card.id);
  return updated;
}

/** Mark every card of a merchant as changed (slot change, settings change, broadcast). */
export async function touchAllCards(merchantId, tx = sql) {
  await tx`UPDATE cards SET updated_at = GREATEST(updated_at + 1, ${now()}) WHERE merchant_id = ${merchantId}`;
}

export const setActiveSlot = (merchantId, slotId) =>
  sql`UPDATE merchants SET active_slot_id = ${slotId} WHERE id = ${merchantId}`;

export async function setBroadcast(merchantId, text) {
  const msg = String(text || '').trim().slice(0, 140);
  await sql`UPDATE merchants SET broadcast = ${msg} WHERE id = ${merchantId}`;
  await touchAllCards(merchantId);
  await logEvent(merchantId, 'broadcast', null, msg);
}

export async function stats(merchantId) {
  const [r] = await sql`SELECT
    (SELECT COUNT(*) FROM cards WHERE merchant_id = ${merchantId})::int AS cards,
    (SELECT COUNT(DISTINCT r.device_id) FROM registrations r JOIN cards c ON c.serial = r.serial
       WHERE c.merchant_id = ${merchantId})::int AS "walletDevices",
    (SELECT COUNT(*) FROM events WHERE merchant_id = ${merchantId} AND type = 'stamp'
       AND at >= now() - interval '7 days')::int AS "stamps7d",
    (SELECT COUNT(*) FROM events WHERE merchant_id = ${merchantId} AND type = 'redeem')::int AS redeemed,
    (SELECT COUNT(*) FROM (SELECT card_id FROM events WHERE merchant_id = ${merchantId} AND type = 'stamp'
       GROUP BY card_id HAVING COUNT(*) >= 2) x)::int AS returning`;
  return r;
}

// ---- Cashier PIN lockout (shared across serverless instances) ----------
export async function pinLocked(slug) {
  const r = one(await sql`SELECT until FROM pin_failures WHERE slug = ${slug}`);
  return Boolean(r?.until && r.until > new Date());
}
export async function pinFailed(slug) {
  await sql`INSERT INTO pin_failures (slug, n) VALUES (${slug}, 1)
    ON CONFLICT (slug) DO UPDATE SET
      n = CASE WHEN pin_failures.until IS NOT NULL AND pin_failures.until <= now() THEN 1 ELSE pin_failures.n + 1 END,
      until = CASE WHEN (CASE WHEN pin_failures.until IS NOT NULL AND pin_failures.until <= now() THEN 1 ELSE pin_failures.n + 1 END) >= 8
                   THEN now() + interval '10 minutes' ELSE NULL END`;
}
export const pinOk = (slug) => sql`DELETE FROM pin_failures WHERE slug = ${slug}`;

// ---- Apple Wallet device registrations ---------------------------------
export async function registerDevice(deviceId, pushToken, serial) {
  const [r] = await sql`INSERT INTO registrations (device_id, push_token, serial) VALUES (${deviceId}, ${pushToken}, ${serial})
    ON CONFLICT (device_id, serial) DO UPDATE SET push_token = excluded.push_token
    RETURNING (xmax = 0) AS inserted`;
  return r.inserted;
}
export const unregisterDevice = (deviceId, serial) =>
  sql`DELETE FROM registrations WHERE device_id = ${deviceId} AND serial = ${serial}`;
export const updatedSerials = (deviceId, since) =>
  sql`SELECT c.serial, c.updated_at FROM registrations r JOIN cards c ON c.serial = r.serial
      WHERE r.device_id = ${deviceId} AND c.updated_at > ${since}`;
export async function pushTokensFor(serials) {
  if (serials.length === 0) return [];
  return (await sql`SELECT DISTINCT push_token FROM registrations WHERE serial IN ${sql(serials)}`).map((r) => r.push_token);
}
export const dropPushToken = (pushToken) => sql`DELETE FROM registrations WHERE push_token = ${pushToken}`;

// ---- Billing (Freemius) -------------------------------------------------
// A shop may take cards and stamps only if billing is off, it is marked free, or it has a
// subscription whose license is neither cancelled nor expired. There is no free trial.
const ACTIVE_SUB = sql`type = 'subscription' AND NOT is_canceled AND (expiration IS NULL OR expiration > now())`;

export const activeSubscription = async (merchantId) => one(await sql`
  SELECT * FROM subscriptions WHERE merchant_id = ${merchantId} AND ${ACTIVE_SUB}
  ORDER BY expiration DESC NULLS FIRST LIMIT 1`);

/** Billing state for one shop: { enabled, access, status: off|free|active|unpaid, ... } */
export async function billingState(merchant, { enabled }) {
  if (!enabled) return { enabled: false, access: true, status: 'off' };
  if (merchant.plan_status === 'free') return { enabled, access: true, status: 'free' };
  const sub = await activeSubscription(merchant.id);
  if (sub) {
    return { enabled, access: true, status: 'active', renews: sub.renewal_date, ends: sub.renewal_date ? null : sub.expiration };
  }
  // ended: the shop paid before and its subscription has since stopped
  const [past] = await sql`SELECT 1 FROM subscriptions WHERE merchant_id = ${merchant.id} LIMIT 1`;
  return { enabled, access: false, status: 'unpaid', ended: Boolean(past) };
}

export const markCheckoutStarted = (merchantId) =>
  sql`UPDATE merchants SET billing_pending_at = now() WHERE id = ${merchantId}`;

/** Save (or refresh) a Freemius purchase. Keeps the shop it was already linked to. */
export async function upsertSubscription(p, merchantId = null) {
  const row = {
    fs_license_id: String(p.licenseId), merchant_id: merchantId, fs_user_id: String(p.userId),
    fs_plan_id: String(p.planId), fs_pricing_id: String(p.pricingId),
    fs_subscription_id: p.subscriptionId ? String(p.subscriptionId) : null,
    email: String(p.email || '').toLowerCase(), type: p.subscriptionId ? 'subscription' : 'oneoff',
    expiration: p.expiration || null, renewal_date: p.renewalDate || null, is_canceled: Boolean(p.canceled),
  };
  const [saved] = await sql`
    INSERT INTO subscriptions ${sql(row)}
    ON CONFLICT (fs_license_id) DO UPDATE SET
      merchant_id = COALESCE(subscriptions.merchant_id, EXCLUDED.merchant_id),
      fs_user_id = EXCLUDED.fs_user_id, fs_plan_id = EXCLUDED.fs_plan_id, fs_pricing_id = EXCLUDED.fs_pricing_id,
      fs_subscription_id = COALESCE(EXCLUDED.fs_subscription_id, subscriptions.fs_subscription_id),
      email = EXCLUDED.email, type = EXCLUDED.type, expiration = EXCLUDED.expiration,
      renewal_date = EXCLUDED.renewal_date, is_canceled = EXCLUDED.is_canceled, updated_at = now()
    RETURNING *`;
  return saved;
}

/**
 * Link an unlinked license to the shop whose checkout was opened most recently (within a day)
 * by this owner, found by Clerk user id or, from a webhook, by the owner's email.
 * Shops that already have an active subscription are skipped.
 */
export async function linkSubscription(licenseId, { ownerUserId = null, email = null }) {
  const [row] = await sql`
    WITH target AS (
      SELECT m.id FROM merchants m
      WHERE m.billing_pending_at > now() - interval '1 day'
        AND (${ownerUserId}::text IS NOT NULL AND m.owner_user_id = ${ownerUserId}
             OR ${email}::text IS NOT NULL AND lower(m.owner_email) = lower(${email}))
        AND NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.merchant_id = m.id AND ${ACTIVE_SUB})
      ORDER BY m.billing_pending_at DESC LIMIT 1
    )
    UPDATE subscriptions SET merchant_id = (SELECT id FROM target), updated_at = now()
    WHERE fs_license_id = ${String(licenseId)} AND merchant_id IS NULL AND EXISTS (SELECT 1 FROM target)
    RETURNING merchant_id`;
  if (row) await sql`UPDATE merchants SET billing_pending_at = NULL WHERE id = ${row.merchant_id}`;
  return row?.merchant_id ?? null;
}

export const getSubscription = async (licenseId) =>
  one(await sql`SELECT * FROM subscriptions WHERE fs_license_id = ${String(licenseId)}`);
export const deleteSubscription = (licenseId) =>
  sql`DELETE FROM subscriptions WHERE fs_license_id = ${String(licenseId)}`;

const numOrNull = (v) => (v === '' || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));
const normColor = (c) => (/^#[0-9a-fA-F]{6}$/.test(String(c || '')) ? c : '#3b2416');
