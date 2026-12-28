import express from 'express';
import QRCode from 'qrcode';
import { timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import * as store from './store.js';
import { buildPkpass, passContent } from './apple.js';
import * as google from './google.js';
import { iconPng } from './png.js';
import { t } from './i18n.js';
import { background, cardChanged, merchantChanged, channelFor } from './notify.js';
import { startScheduler, tick } from './scheduler.js';
import { ownerFromRequest, ownerEmail, requireOwner } from './auth.js';
import { sendEmail, welcomeEmail } from './email.js';
import * as billing from './billing.js';

export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Freemius signs the raw request bytes (x-signature header), so this route comes before express.json().
app.post('/api/billing/webhook', express.raw({ type: '*/*', limit: '1mb' }), wrap(async (req, res) => {
  if (!config.billingEnabled) return res.status(503).json({ error: 'Billing is off' });
  const result = await billing.handleWebhook(req.body, req.headers);
  res.status(result.status).json(result);
}));

app.use(express.json({ limit: '50kb' }));
app.use(express.urlencoded({ extended: false }));
const web = fileURLToPath(new URL('../web/', import.meta.url));
app.use('/static', express.static(web, { maxAge: '5m' }));
const page = (name) => (req, res) => res.set('cache-control', 'no-cache').sendFile(name, { root: web });

const publicMerchant = (m) => ({
  slug: m.slug, name: m.name, color: m.color, reward_text: m.reward_text, lang: m.lang,
  stamps_required: m.stamps_required, lat: m.lat, lng: m.lng, has_logo: Boolean(m.has_logo),
});
const cardView = (card, m, slots) => ({
  serial: card.serial, short_code: card.short_code, stamps: card.stamps, version: card.updated_at,
  rewards_available: card.rewards_available, merchant: publicMerchant(m), news: m.broadcast || '',
  ...passContent(card, m, slots),
  wallets: { apple: config.appleEnabled, google: config.googleEnabled },
});

// ---------------------------------------------------------------- pages
app.get('/', page('landing.html'));
app.get('/start', page('index.html'));
app.get('/dashboard', page('dashboard.html'));
app.get('/admin/:ref', page('admin.html'));
app.get('/join/:slug', page('join.html'));
app.get('/c/:serial', page('card.html'));
app.get('/staff/:slug', page('staff.html'));
app.get('/poster/:slug', page('poster.html'));
app.get('/billing/return', page('billing-return.html'));
app.get('/privacy', page('privacy.html'));
app.get('/healthz', (req, res) => res.json({
  ok: true, apple: config.appleEnabled, appleUpdates: config.appleUpdatesEnabled, google: config.googleEnabled,
  clerk: config.clerkEnabled, realtime: config.realtimeEnabled, email: config.emailEnabled, billing: config.billingEnabled,
}));

// What the browser needs to know (all of it is public: publishable/anon keys are meant for browsers).
app.get('/api/config', (req, res) => res.json({
  brand: config.brandName,
  clerkPublishableKey: config.clerkEnabled ? config.clerk.publishableKey : null,
  realtime: config.realtimeEnabled ? { url: config.supabase.url, anonKey: config.supabase.anonKey } : null,
  billing: config.billingEnabled,
}));

app.get('/icon/:slug.png', wrap(async (req, res) => {
  const m = await store.getMerchantBySlug(req.params.slug);
  res.set('cache-control', 'public, max-age=3600').type('png').send(iconPng(256, m?.color || '#3b2416'));
}));
app.get('/logo/:slug', wrap(async (req, res) => {
  const m = await store.getMerchantBySlug(req.params.slug);
  const logo = m?.has_logo ? await store.getLogo(m.id) : null;
  if (!logo) return res.sendStatus(404);
  res.set('cache-control', 'no-cache').type('png').send(Buffer.from(logo));
}));

app.get('/qr.svg', wrap(async (req, res) => {
  const text = String(req.query.t || '').slice(0, 300);
  res.set('cache-control', 'public, max-age=86400').type('svg')
    .send(await QRCode.toString(text, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }));
}));

// ---------------------------------------------------------------- onboarding
app.post('/api/merchants', wrap(async (req, res) => {
  let owner = null;
  if (config.clerkEnabled) {
    owner = await ownerFromRequest(req);
    if (!owner) return res.status(401).json({ error: 'Please sign in' });
    owner.email = await ownerEmail(owner);
  }
  const m = await store.createMerchant(req.body, owner); // also adds starter time slots in the shop's language
  if (owner?.email) background(sendEmail({ to: owner.email, ...welcomeEmail(m) }));
  const adminUrl = config.clerkEnabled ? `/admin/${m.slug}` : `/admin/${m.admin_token}`;
  res.status(201).json({ admin_url: adminUrl, slug: m.slug, staff_pin: m.staff_pin });
}));

app.get('/api/me/shops', requireOwner, wrap(async (req, res) => {
  const shops = await store.listMerchantsForOwner(req.owner.userId);
  res.json({ shops: shops.map((m) => ({ slug: m.slug, name: m.name, plan_status: m.plan_status })) });
}));

// A shop with no active subscription (never paid, or it ended) keeps its cards, but takes no new
// customers or stamps until the owner subscribes. Earned rewards can still be given.
const paidShop = (getMerchant) => wrap(async (req, res, next) => {
  const m = getMerchant(req);
  if (m && !(await billing.state(m)).access) {
    return res.status(402).json({ error: 'This shop\u2019s Qorb plan has ended. The owner can renew it from the dashboard.' });
  }
  next();
});

// ---------------------------------------------------------------- customer
app.get('/api/join/:slug', wrap(async (req, res) => {
  const m = await store.getMerchantBySlug(req.params.slug);
  if (!m) return res.status(404).json({ error: 'Shop not found' });
  res.json(publicMerchant(m));
}));
app.post('/api/join/:slug', wrap(async (req, res) => {
  const m = await store.getMerchantBySlug(req.params.slug);
  if (!m) return res.status(404).json({ error: 'Shop not found' });
  if (!(await billing.state(m)).access) return res.status(402).json({ error: 'This shop is not taking new cards right now.' });
  const card = await store.createCard(m.id);
  res.status(201).json({ card_url: `/c/${card.serial}` });
}));

async function cardOr404(req, res) {
  const card = await store.getCardBySerial(req.params.serial);
  if (!card) { res.status(404).json({ error: 'Card not found' }); return null; }
  const m = await store.getMerchantById(card.merchant_id);
  return { card, m, slots: await store.getSlots(m.id) };
}
app.get('/api/card/:serial', wrap(async (req, res) => {
  const r = await cardOr404(req, res);
  if (r) res.set('cache-control', 'no-store').json({ ...cardView(r.card, r.m, r.slots), channel: channelFor(r.card.serial) });
}));
app.get('/c/:serial/pass.pkpass', wrap(async (req, res) => {
  const r = await cardOr404(req, res); if (!r) return;
  if (!config.appleEnabled) return res.status(503).send('Apple Wallet is not configured on this server yet.');
  const logo = r.m.has_logo ? await store.getLogo(r.m.id) : null;
  res.set({ 'content-type': 'application/vnd.apple.pkpass', 'content-disposition': `attachment; filename="${r.m.slug}.pkpass"` });
  res.send(buildPkpass(r.card, r.m, r.slots, logo));
}));
app.get('/c/:serial/google', wrap(async (req, res) => {
  const r = await cardOr404(req, res); if (!r) return;
  if (!config.googleEnabled) return res.status(503).send('Google Wallet is not configured on this server yet.');
  res.redirect(google.saveUrl(r.card, r.m, passContent(r.card, r.m, r.slots)));
}));

// ---------------------------------------------------------------- merchant admin
// With Clerk on, :ref is the shop slug and the signed-in owner must own it.
// With Clerk off (local/dev), :ref is the shop's secret dashboard token.
const adminAuth = wrap(async (req, res, next) => {
  let m;
  if (config.clerkEnabled) {
    const owner = await ownerFromRequest(req);
    if (!owner) return res.status(401).json({ error: 'Please sign in' });
    m = await store.getMerchantForOwner(req.params.ref, owner.userId);
    req.owner = owner;
  } else {
    m = await store.getMerchantByAdmin(req.params.ref);
  }
  if (!m) return res.status(404).json({ error: 'Unknown dashboard link' });
  req.merchant = m; next();
});
app.get('/api/admin/:ref', adminAuth, wrap(async (req, res) => {
  const m = req.merchant;
  const slots = await store.getSlots(m.id);
  res.json({
    merchant: { ...publicMerchant(m), timezone: m.timezone, default_message: m.default_message, staff_pin: m.staff_pin, broadcast: m.broadcast },
    slots,
    stats: await store.stats(m.id),
    now: passContent({ stamps: 0, rewards_available: 0 }, m, slots).proximityMessage,
    links: { join: `${config.baseUrl}/join/${m.slug}`, staff: `${config.baseUrl}/staff/${m.slug}`, poster: `/poster/${m.slug}` },
    wallets: { apple: config.appleEnabled, appleUpdates: config.appleUpdatesEnabled, google: config.googleEnabled },
    billing: await billing.state(m),
    auth: config.clerkEnabled ? 'clerk' : 'link',
  });
}));
app.put('/api/admin/:ref', adminAuth, wrap(async (req, res) => {
  await store.updateMerchant(req.merchant.id, req.body.merchant || {});
  if (req.body.slots) await store.replaceSlots(req.merchant.id, req.body.slots);
  await store.touchAllCards(req.merchant.id);
  await store.setActiveSlot(req.merchant.id, null);
  await tick(new Date(), req.merchant.id); // recompute this shop's active slot now and push to wallets
  res.json({ ok: true });
}));
app.put('/api/admin/:ref/logo', adminAuth,
  express.raw({ type: ['image/png', 'application/octet-stream'], limit: '320kb' }),
  wrap(async (req, res) => {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) return res.status(400).json({ error: 'Upload a PNG file' });
    const size = await store.setLogo(req.merchant.id, req.body);
    await store.touchAllCards(req.merchant.id);
    background(merchantChanged(await store.getMerchantById(req.merchant.id))); // Wallet re-downloads passes with the logo
    res.json({ ok: true, size });
  }));
app.delete('/api/admin/:ref/logo', adminAuth, wrap(async (req, res) => {
  await store.setLogo(req.merchant.id, null);
  await store.touchAllCards(req.merchant.id);
  background(merchantChanged(await store.getMerchantById(req.merchant.id)));
  res.json({ ok: true });
}));
app.post('/api/admin/:ref/broadcast', adminAuth, paidShop((req) => req.merchant), wrap(async (req, res) => {
  const text = String(req.body.text || '').trim();
  if (!text) return res.status(400).json({ error: 'Message is empty' });
  await store.setBroadcast(req.merchant.id, text);
  background(merchantChanged(await store.getMerchantById(req.merchant.id), { broadcast: text }));
  res.json({ ok: true });
}));
const billingOn = (req, res, next) =>
  (config.billingEnabled ? next() : res.status(503).json({ error: 'Billing is not set up yet' }));
app.post('/api/admin/:ref/billing/checkout', adminAuth, billingOn, wrap(async (req, res) => {
  if (await store.activeSubscription(req.merchant.id)) return res.status(409).json({ error: 'This shop already has a subscription' });
  const email = await ownerEmail(req.owner);
  if (!email) return res.status(400).json({ error: 'Add an email address to your account first' });
  res.json({ url: await billing.checkoutUrl(req.merchant, { ...req.owner, email }) });
}));
app.post('/api/admin/:ref/billing/card', adminAuth, billingOn, wrap(async (req, res) => {
  const sub = await store.activeSubscription(req.merchant.id);
  if (!sub) return res.status(404).json({ error: 'No subscription on this shop' });
  res.json({ url: await billing.updateCardUrl(req.merchant, sub) });
}));
app.post('/api/admin/:ref/billing/cancel', adminAuth, billingOn, wrap(async (req, res) => {
  const sub = await store.activeSubscription(req.merchant.id);
  if (!sub) return res.status(404).json({ error: 'No subscription on this shop' });
  await billing.cancel(sub);
  res.json({ ok: true, billing: await billing.state(req.merchant) });
}));
// Freemius sends the owner back here after paying (signed URL). The page posts the URL to this route.
app.post('/api/billing/confirm', requireOwner, billingOn, wrap(async (req, res) => {
  const slug = await billing.confirmReturn(String(req.body.url || ''), req.owner);
  res.json({ slug });
}));

// ---------------------------------------------------------------- staff (cashier)
const staffAuth = wrap(async (req, res, next) => {
  const m = await store.getMerchantBySlug(req.params.slug);
  if (!m) return res.status(404).json({ error: 'Shop not found' });
  if (await store.pinLocked(m.slug)) return res.status(429).json({ error: 'Too many wrong PINs. Try again in a few minutes.' });
  const a = Buffer.from(String(req.body.pin || '')), b = Buffer.from(m.staff_pin);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    await store.pinFailed(m.slug);
    return res.status(401).json({ error: 'Wrong PIN' });
  }
  await store.pinOk(m.slug);
  req.merchant = m; next();
});
async function staffCard(req, res) {
  const card = await store.getCardByCode(req.merchant.id, req.body.code || '');
  if (!card) { res.status(404).json({ error: 'No card with that code at this shop' }); return null; }
  return card;
}
app.post('/api/staff/:slug/login', staffAuth, (req, res) => res.json({ name: req.merchant.name }));
app.post('/api/staff/:slug/lookup', staffAuth, wrap(async (req, res) => {
  const card = await staffCard(req, res); if (!card) return;
  res.json(cardView(card, req.merchant, await store.getSlots(req.merchant.id)));
}));
app.post('/api/staff/:slug/stamp', staffAuth, paidShop((req) => req.merchant), wrap(async (req, res) => {
  const card = await staffCard(req, res); if (!card) return;
  const r = await store.addStamp(card, req.merchant);
  const slots = await store.getSlots(req.merchant.id);
  background(cardChanged(r.card, req.merchant, r.message, slots)); // don't make the cashier wait on APNs/Google
  res.json({ ...cardView(r.card, req.merchant, slots), rewardUnlocked: r.rewardUnlocked, message: r.message });
}));
app.post('/api/staff/:slug/redeem', staffAuth, wrap(async (req, res) => {
  const card = await staffCard(req, res); if (!card) return;
  const updated = await store.redeemReward(card, req.merchant);
  const slots = await store.getSlots(req.merchant.id);
  background(cardChanged(updated, req.merchant, t(req.merchant).enjoy(req.merchant.reward_text), slots));
  res.json(cardView(updated, req.merchant, slots));
}));

// ---------------------------------------------------------------- scheduler (cron)
// Supabase pg_cron (or Vercel Cron on a Pro plan) calls this every minute with the shared secret.
const cronAuth = (req, res, next) => {
  if (!config.cronSecret) return res.status(503).json({ error: 'CRON_SECRET is not set' });
  const a = Buffer.from(String(req.get('authorization') || '')), b = Buffer.from(`Bearer ${config.cronSecret}`);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return res.status(401).json({ error: 'Unauthorized' });
  next();
};
const runTick = wrap(async (req, res) => res.json({ ok: true, changed: (await tick()).length }));
app.get('/api/cron/tick', cronAuth, runTick);
app.post('/api/cron/tick', cronAuth, runTick);

// ---------------------------------------------------------------- Apple Wallet web service
// Spec: https://developer.apple.com/documentation/walletpasses/adding-a-web-service-to-update-passes
const apple = express.Router();
const applePassAuth = wrap(async (req, res, next) => {
  if (req.params.passTypeId !== config.apple.passTypeId) return res.sendStatus(404);
  const card = await store.getCardBySerial(req.params.serial);
  const given = String(req.get('authorization') || '').replace(/^ApplePass\s+/i, '');
  if (!card || given !== card.auth_token) return res.sendStatus(401);
  req.card = card; next();
});
apple.post('/v1/devices/:deviceId/registrations/:passTypeId/:serial', applePassAuth, wrap(async (req, res) => {
  const pushToken = String(req.body?.pushToken || '');
  if (!pushToken) return res.sendStatus(400);
  const inserted = await store.registerDevice(req.params.deviceId, pushToken, req.card.serial);
  res.sendStatus(inserted ? 201 : 200);
}));
apple.delete('/v1/devices/:deviceId/registrations/:passTypeId/:serial', applePassAuth, wrap(async (req, res) => {
  await store.unregisterDevice(req.params.deviceId, req.card.serial);
  res.sendStatus(200);
}));
apple.get('/v1/devices/:deviceId/registrations/:passTypeId', wrap(async (req, res) => {
  if (req.params.passTypeId !== config.apple.passTypeId) return res.sendStatus(404);
  const since = Number(req.query.passesUpdatedSince || 0) || 0;
  const rows = await store.updatedSerials(req.params.deviceId, since);
  if (rows.length === 0) return res.sendStatus(204);
  res.json({ serialNumbers: rows.map((r) => r.serial), lastUpdated: String(Math.max(...rows.map((r) => r.updated_at))) });
}));
apple.get('/v1/passes/:passTypeId/:serial', applePassAuth, wrap(async (req, res) => {
  const lastMod = new Date(req.card.updated_at * 1000);
  const ims = req.get('if-modified-since');
  if (ims && Math.floor(new Date(ims).getTime() / 1000) >= req.card.updated_at) return res.sendStatus(304);
  const m = await store.getMerchantById(req.card.merchant_id);
  const [slots, logo] = await Promise.all([store.getSlots(m.id), m.has_logo ? store.getLogo(m.id) : null]);
  res.set({ 'content-type': 'application/vnd.apple.pkpass', 'last-modified': lastMod.toUTCString() });
  res.send(buildPkpass(req.card, m, slots, logo));
}));
apple.post('/v1/log', (req, res) => { console.warn('[wallet log]', req.body?.logs); res.sendStatus(200); });
app.use('/apple', apple);

// ---------------------------------------------------------------- errors
app.use((err, req, res, _next) => {
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'File is too large' });
  if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
  const known = /required|must|Must|Unknown|No reward|Up to|Bad time|needs|No subscription|Could not create/.test(err.message);
  if (!known) console.error(err);
  res.status(known ? 400 : 500).json({ error: known ? err.message : 'Something went wrong' });
});

// Local / long-running server: `npm start`. On Vercel, api/index.js exports `app` instead.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  app.listen(config.port, () => {
    console.log(`${config.brandName} running at ${config.baseUrl}`);
    console.log(`Apple Wallet: ${config.appleEnabled ? (config.appleUpdatesEnabled ? 'on (with live updates)' : 'on (no live updates: BASE_URL must be https)') : 'off (web card only)'}`);
    console.log(`Google Wallet: ${config.googleEnabled ? 'on' : 'off'} · Sign-in: ${config.clerkEnabled ? 'Clerk' : 'secret dashboard link'}`);
    startScheduler();
  });
}
