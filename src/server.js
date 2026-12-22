import express from 'express';
import QRCode from 'qrcode';
import { timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { db } from './db.js';
import * as store from './store.js';
import { buildPkpass, passContent } from './apple.js';
import * as google from './google.js';
import { iconPng } from './png.js';
import { t } from './i18n.js';
import { cardChanged, merchantChanged, subscribe } from './notify.js';
import { startScheduler, tick } from './scheduler.js';

export const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '50kb' }));
app.use(express.urlencoded({ extended: false }));
const pub = fileURLToPath(new URL('../public/', import.meta.url));
app.use('/static', express.static(pub));
const page = (name) => (req, res) => res.sendFile(name, { root: pub });

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const publicMerchant = (m) => ({
  slug: m.slug, name: m.name, color: m.color, reward_text: m.reward_text, lang: m.lang,
  stamps_required: m.stamps_required, lat: m.lat, lng: m.lng, has_logo: Boolean(m.logo),
});
const cardView = (card, m) => ({
  serial: card.serial, short_code: card.short_code, stamps: card.stamps,
  rewards_available: card.rewards_available, merchant: publicMerchant(m), ...passContent(card, m),
  wallets: { apple: config.appleEnabled, google: config.googleEnabled },
});

// ---------------------------------------------------------------- pages
app.get('/', page('landing.html'));
app.get('/privacy', page('privacy.html'));
app.get('/start', page('index.html'));
app.get('/admin/:token', page('admin.html'));
app.get('/join/:slug', page('join.html'));
app.get('/c/:serial', page('card.html'));
app.get('/staff/:slug', page('staff.html'));
app.get('/poster/:slug', page('poster.html'));
app.get('/healthz', (req, res) => res.json({ ok: true, apple: config.appleEnabled, appleUpdates: config.appleUpdatesEnabled, google: config.googleEnabled }));

app.get('/icon/:slug.png', (req, res) => {
  const m = store.getMerchantBySlug(req.params.slug);
  res.type('png').send(iconPng(256, m?.color || '#3b2416'));
});
app.get('/logo/:slug', (req, res) => {
  const m = store.getMerchantBySlug(req.params.slug);
  if (!m?.logo) return res.sendStatus(404);
  res.set('cache-control', 'no-cache').type('png').send(Buffer.from(m.logo));
});

app.get('/qr.svg', wrap(async (req, res) => {
  const text = String(req.query.t || '').slice(0, 300);
  res.type('svg').send(await QRCode.toString(text, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }));
}));

// ---------------------------------------------------------------- onboarding
app.post('/api/merchants', (req, res) => {
  const m = store.createMerchant(req.body); // also adds starter time slots in the shop's language
  res.status(201).json({ admin_url: `/admin/${m.admin_token}`, slug: m.slug, staff_pin: m.staff_pin });
});

// ---------------------------------------------------------------- customer
app.get('/api/join/:slug', (req, res) => {
  const m = store.getMerchantBySlug(req.params.slug);
  if (!m) return res.status(404).json({ error: 'Shop not found' });
  res.json(publicMerchant(m));
});
app.post('/api/join/:slug', (req, res) => {
  const m = store.getMerchantBySlug(req.params.slug);
  if (!m) return res.status(404).json({ error: 'Shop not found' });
  const card = store.createCard(m.id);
  res.status(201).json({ card_url: `/c/${card.serial}` });
});

const cardOr404 = (req, res) => {
  const card = store.getCardBySerial(req.params.serial);
  if (!card) { res.status(404).json({ error: 'Card not found' }); return null; }
  return { card, m: store.getMerchantById(card.merchant_id) };
};
app.get('/api/card/:serial', (req, res) => {
  const r = cardOr404(req, res); if (r) res.json(cardView(r.card, r.m));
});
app.get('/api/card/:serial/events', (req, res) => {
  if (!store.getCardBySerial(req.params.serial)) return res.status(404).end();
  res.set({ 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
  res.flushHeaders();
  res.write(': connected\n\n');
  const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
  res.on('close', () => clearInterval(ping));
  subscribe(req.params.serial, res);
});
app.get('/c/:serial/pass.pkpass', (req, res) => {
  const r = cardOr404(req, res); if (!r) return;
  if (!config.appleEnabled) return res.status(503).send('Apple Wallet is not configured on this server yet.');
  res.set({ 'content-type': 'application/vnd.apple.pkpass', 'content-disposition': `attachment; filename="${r.m.slug}.pkpass"` });
  res.send(buildPkpass(r.card, r.m));
});
app.get('/c/:serial/google', (req, res) => {
  const r = cardOr404(req, res); if (!r) return;
  if (!config.googleEnabled) return res.status(503).send('Google Wallet is not configured on this server yet.');
  res.redirect(google.saveUrl(r.card, r.m, passContent(r.card, r.m)));
});

// ---------------------------------------------------------------- merchant admin
const adminAuth = (req, res, next) => {
  const m = store.getMerchantByAdmin(req.params.token);
  if (!m) return res.status(404).json({ error: 'Unknown dashboard link' });
  req.merchant = m; next();
};
app.get('/api/admin/:token', adminAuth, (req, res) => {
  const m = req.merchant;
  res.json({
    merchant: { ...publicMerchant(m), timezone: m.timezone, default_message: m.default_message, staff_pin: m.staff_pin, broadcast: m.broadcast },
    slots: store.getSlots(m.id),
    stats: store.stats(m.id),
    now: passContent({ stamps: 0, rewards_available: 0 }, m).proximityMessage,
    links: { join: `${config.baseUrl}/join/${m.slug}`, staff: `${config.baseUrl}/staff/${m.slug}`, poster: `/poster/${m.slug}` },
    wallets: { apple: config.appleEnabled, appleUpdates: config.appleUpdatesEnabled, google: config.googleEnabled },
  });
});
app.put('/api/admin/:token', adminAuth, wrap(async (req, res) => {
  store.updateMerchant(req.merchant.id, req.body.merchant || {});
  if (req.body.slots) store.replaceSlots(req.merchant.id, req.body.slots);
  store.touchAllCards(req.merchant.id);
  db.prepare('UPDATE merchants SET active_slot_id = NULL WHERE id = ?').run(req.merchant.id);
  await tick(); // recompute active slot now and push to wallets
  res.json({ ok: true });
}));
app.put('/api/admin/:token/logo', adminAuth,
  express.raw({ type: ['image/png', 'application/octet-stream'], limit: '320kb' }),
  wrap(async (req, res) => {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) return res.status(400).json({ error: 'Upload a PNG file' });
    const size = store.setLogo(req.merchant.id, req.body);
    store.touchAllCards(req.merchant.id);
    await merchantChanged(store.getMerchantById(req.merchant.id)); // Wallet re-downloads passes with the logo
    res.json({ ok: true, size });
  }));
app.delete('/api/admin/:token/logo', adminAuth, wrap(async (req, res) => {
  store.setLogo(req.merchant.id, null);
  store.touchAllCards(req.merchant.id);
  await merchantChanged(store.getMerchantById(req.merchant.id));
  res.json({ ok: true });
}));
app.post('/api/admin/:token/broadcast', adminAuth, wrap(async (req, res) => {
  const text = String(req.body.text || '').trim();
  if (!text) return res.status(400).json({ error: 'Message is empty' });
  store.setBroadcast(req.merchant.id, text);
  await merchantChanged(store.getMerchantById(req.merchant.id), { broadcast: text });
  res.json({ ok: true });
}));

// ---------------------------------------------------------------- staff (cashier)
const failures = new Map(); // slug -> { n, until }
const staffAuth = (req, res, next) => {
  const m = store.getMerchantBySlug(req.params.slug);
  if (!m) return res.status(404).json({ error: 'Shop not found' });
  const f = failures.get(m.slug);
  if (f && f.until > Date.now()) return res.status(429).json({ error: 'Too many wrong PINs. Try again in a few minutes.' });
  const a = Buffer.from(String(req.body.pin || '')), b = Buffer.from(m.staff_pin);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    const n = (f?.n || 0) + 1;
    failures.set(m.slug, { n, until: n >= 8 ? Date.now() + 10 * 60_000 : 0 });
    return res.status(401).json({ error: 'Wrong PIN' });
  }
  failures.delete(m.slug);
  req.merchant = m; next();
};
const staffCard = (req, res) => {
  const card = store.getCardByCode(req.merchant.id, req.body.code || '');
  if (!card) { res.status(404).json({ error: 'No card with that code at this shop' }); return null; }
  return card;
};
app.post('/api/staff/:slug/login', staffAuth, (req, res) => res.json({ name: req.merchant.name }));
app.post('/api/staff/:slug/lookup', staffAuth, (req, res) => {
  const card = staffCard(req, res); if (card) res.json(cardView(card, req.merchant));
});
app.post('/api/staff/:slug/stamp', staffAuth, wrap(async (req, res) => {
  const card = staffCard(req, res); if (!card) return;
  const r = store.addStamp(card, req.merchant);
  cardChanged(r.card, req.merchant, r.message); // don't make the cashier wait on APNs/Google
  res.json({ ...cardView(r.card, req.merchant), rewardUnlocked: r.rewardUnlocked, message: r.message });
}));
app.post('/api/staff/:slug/redeem', staffAuth, wrap(async (req, res) => {
  const card = staffCard(req, res); if (!card) return;
  const updated = store.redeemReward(card, req.merchant);
  cardChanged(updated, req.merchant, t(req.merchant).enjoy(req.merchant.reward_text));
  res.json(cardView(updated, req.merchant));
}));

// ---------------------------------------------------------------- Apple Wallet web service
// Spec: https://developer.apple.com/documentation/walletpasses/adding-a-web-service-to-update-passes
const apple = express.Router();
const applePassAuth = (req, res, next) => {
  if (req.params.passTypeId !== config.apple.passTypeId) return res.sendStatus(404);
  const card = store.getCardBySerial(req.params.serial);
  const given = String(req.get('authorization') || '').replace(/^ApplePass\s+/i, '');
  if (!card || given !== card.auth_token) return res.sendStatus(401);
  req.card = card; next();
};
apple.post('/v1/devices/:deviceId/registrations/:passTypeId/:serial', applePassAuth, (req, res) => {
  const pushToken = String(req.body?.pushToken || '');
  if (!pushToken) return res.sendStatus(400);
  const exists = db.prepare('SELECT 1 FROM registrations WHERE device_id = ? AND serial = ?').get(req.params.deviceId, req.card.serial);
  db.prepare(`INSERT INTO registrations (device_id, push_token, serial) VALUES (?, ?, ?)
              ON CONFLICT(device_id, serial) DO UPDATE SET push_token = excluded.push_token`)
    .run(req.params.deviceId, pushToken, req.card.serial);
  res.sendStatus(exists ? 200 : 201);
});
apple.delete('/v1/devices/:deviceId/registrations/:passTypeId/:serial', applePassAuth, (req, res) => {
  db.prepare('DELETE FROM registrations WHERE device_id = ? AND serial = ?').run(req.params.deviceId, req.card.serial);
  res.sendStatus(200);
});
apple.get('/v1/devices/:deviceId/registrations/:passTypeId', (req, res) => {
  if (req.params.passTypeId !== config.apple.passTypeId) return res.sendStatus(404);
  const since = Number(req.query.passesUpdatedSince || 0);
  const rows = db.prepare(`SELECT c.serial, c.updated_at FROM registrations r JOIN cards c ON c.serial = r.serial
                           WHERE r.device_id = ? AND c.updated_at > ?`).all(req.params.deviceId, since);
  if (rows.length === 0) return res.sendStatus(204);
  res.json({ serialNumbers: rows.map((r) => r.serial), lastUpdated: String(Math.max(...rows.map((r) => r.updated_at))) });
});
apple.get('/v1/passes/:passTypeId/:serial', applePassAuth, (req, res) => {
  const lastMod = new Date(req.card.updated_at * 1000);
  const ims = req.get('if-modified-since');
  if (ims && Math.floor(new Date(ims).getTime() / 1000) >= req.card.updated_at) return res.sendStatus(304);
  res.set({ 'content-type': 'application/vnd.apple.pkpass', 'last-modified': lastMod.toUTCString() });
  res.send(buildPkpass(req.card, store.getMerchantById(req.card.merchant_id)));
});
apple.post('/v1/log', (req, res) => { console.warn('[wallet log]', req.body?.logs); res.sendStatus(200); });
app.use('/apple', apple);

// ---------------------------------------------------------------- errors
app.use((err, req, res, _next) => {
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'File is too large' });
  const known = /required|must|Must|Unknown|No reward|Up to|Bad time|needs/.test(err.message);
  if (!known) console.error(err);
  res.status(known ? 400 : 500).json({ error: known ? err.message : 'Something went wrong' });
});

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  app.listen(config.port, () => {
    console.log(`${config.brandName} running at ${config.baseUrl}`);
    console.log(`Apple Wallet: ${config.appleEnabled ? (config.appleUpdatesEnabled ? 'on (with live updates)' : 'on (no live updates: BASE_URL must be https)') : 'off (web card only)'}`);
    console.log(`Google Wallet: ${config.googleEnabled ? 'on' : 'off'}`);
    startScheduler();
  });
}
