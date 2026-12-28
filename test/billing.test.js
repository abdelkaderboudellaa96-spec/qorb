// Freemius billing, with no network: Clerk tokens are signed with our own key, and the Freemius
// API (fast-api.freemius.com) is answered by an in-memory stand-in behind globalThis.fetch.
// Webhook and return-URL signatures are made with the product secret key, exactly as Freemius does.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, createSign, createHmac } from 'node:crypto';
import { freshDatabase, caller } from './helpers.js';

const BASE = 'https://qorb.test';
const SECRET = 'sk_' + 'q'.repeat(40);
const PRODUCT = '1234';
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const b64 = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
function sessionToken(sub, extra = {}) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'RS256', typ: 'JWT', kid: 'ins_test', cat: 'cl_B7d4PD111AAA' });
  const body = b64({ sub, azp: BASE, iss: 'https://test.clerk.accounts.dev', iat: now, nbf: now - 5, exp: now + 60, sid: 'sess_1', ...extra });
  const sig = createSign('RSA-SHA256').update(`${head}.${body}`).sign(privateKey).toString('base64url');
  return `${head}.${body}.${sig}`;
}
const as = (sub, email) => ({ authorization: `Bearer ${sessionToken(sub, email ? { email } : {})}` });

// ---- Freemius API stand-in ----
const fsDate = (d) => d.toISOString().slice(0, 19).replace('T', ' ');
const inDays = (n) => new Date(Date.now() + n * 86400000);
const fsData = { licenses: {}, subscriptions: {}, users: { 77: { id: 77, email: 'owner@example.com', first: 'Amina', last: 'K' } } };
const fsCalls = [];
function addLicense(id, { sub = id + 100, canceled = false, expiration = inDays(30) } = {}) {
  fsData.licenses[id] = { id, user_id: 77, plan_id: 9, pricing_id: 11, quota: 1, is_cancelled: canceled, expiration: fsDate(expiration), created: fsDate(new Date()) };
  if (sub) fsData.subscriptions[id] = { id: sub, license_id: id, billing_cycle: 1, initial_amount: 59, renewal_amount: 59, currency: 'usd', next_payment: fsDate(expiration), gateway: 'stripe' };
}
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const req = input instanceof Request ? input : new Request(input, init);
  const url = new URL(req.url);
  if (url.host !== 'fast-api.freemius.com') return realFetch(input, init);
  fsCalls.push(`${req.method} ${url.pathname}`);
  assert.equal(req.headers.get('authorization'), 'Bearer fs-api-key');
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  let m;
  if ((m = url.pathname.match(/^\/v1\/products\/1234\/licenses\/(\d+)\.json$/))) return fsData.licenses[m[1]] ? json(fsData.licenses[m[1]]) : json({ error: {} }, 404);
  if ((m = url.pathname.match(/^\/v1\/products\/1234\/licenses\/(\d+)\/subscription\.json$/))) return fsData.subscriptions[m[1]] ? json(fsData.subscriptions[m[1]]) : json({ error: {} }, 404);
  if ((m = url.pathname.match(/^\/v1\/products\/1234\/users\/(\d+)\.json$/))) return json(fsData.users[m[1]]);
  if ((m = url.pathname.match(/^\/v1\/products\/1234\/licenses\/(\d+)\/checkout\/link\.json$/))) return json({ settings: { authorization: 'upgrade-auth-token' } });
  if ((m = url.pathname.match(/^\/v1\/products\/1234\/subscriptions\/(\d+)\.json$/)) && req.method === 'DELETE') {
    const entry = Object.values(fsData.subscriptions).find((s) => String(s.id) === m[1]);
    entry.next_payment = null; entry.canceled_at = fsDate(new Date());
    return json(entry);
  }
  return json({ error: 'not stubbed' }, 500);
};

let server, sql, db, call, base;
before(async () => {
  db = await freshDatabase();
  Object.assign(process.env, {
    DATABASE_URL: db.url, BASE_URL: BASE,
    CLERK_PUBLISHABLE_KEY: `pk_test_${Buffer.from('test.clerk.accounts.dev$').toString('base64')}`,
    CLERK_JWT_KEY: publicKey.export({ type: 'spki', format: 'pem' }),
    FREEMIUS_PRODUCT_ID: PRODUCT, FREEMIUS_API_KEY: 'fs-api-key', FREEMIUS_SECRET_KEY: SECRET,
    FREEMIUS_PUBLIC_KEY: 'pk_public', FREEMIUS_PLAN_ID: '9', FREEMIUS_SANDBOX: 'true',
  });
  const dbm = await import('../src/db.js');
  sql = dbm.sql;
  await dbm.migrate();
  const { app } = await import('../src/server.js');
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
  call = caller(base);
});
after(async () => {
  server?.close();
  globalThis.fetch = realFetch;
  await sql?.end(); await db?.drop();
});

const webhook = (event, secret = SECRET) => {
  const body = JSON.stringify(event);
  return fetch(`${base}/api/billing/webhook`, {
    method: 'POST', body,
    headers: { 'content-type': 'application/json', 'x-signature': createHmac('sha256', secret).update(body).digest('hex') },
  });
};
function returnUrl(licenseId, secret = SECRET) {
  const q = new URLSearchParams({ user_id: '77', plan_id: '9', email: 'owner@example.com', pricing_id: '11', currency: 'usd',
    subscription_id: String(licenseId + 100), billing_cycle: '1', license_id: String(licenseId), expiration: fsDate(inDays(30)), quota: '1', action: 'purchase' });
  const url = `${BASE}/billing/return?${q}`;
  return `${url}&signature=${createHmac('sha256', secret).update(url).digest('hex')}`;
}
const newShop = async (name) =>
  (await call('POST', '/api/merchants', { name, staff_pin: '4321' }, as('user_a', 'owner@example.com'))).body.slug;
const billingOf = async (slug) => (await call('GET', `/api/admin/${slug}`, null, as('user_a'))).body.billing;

test('new shops have no free trial: they must subscribe first', async () => {
  const slug = await newShop('Trial Cafe');
  const b = await billingOf(slug);
  assert.equal(b.status, 'unpaid');
  assert.equal(b.access, false);
  assert.equal(b.ended, false);
  assert.equal((await call('POST', `/api/join/${slug}`)).status, 402);
  assert.equal((await call('GET', '/healthz')).body.billing, true);
});

test('checkout link is a Freemius hosted checkout for the signed-in owner', async () => {
  const slug = await newShop('Checkout Cafe');
  assert.equal((await call('POST', `/api/admin/${slug}/billing/checkout`, {})).status, 401);
  assert.equal((await call('POST', `/api/admin/${slug}/billing/checkout`, {}, as('user_b', 'b@example.com'))).status, 404);
  const r = await call('POST', `/api/admin/${slug}/billing/checkout`, {}, as('user_a', 'owner@example.com'));
  assert.equal(r.status, 200);
  const url = new URL(r.body.url);
  assert.equal(url.origin + url.pathname, `https://checkout.freemius.com/product/${PRODUCT}/`);
  assert.equal(url.searchParams.get('user_email'), 'owner@example.com');
  assert.equal(url.searchParams.get('readonly_user'), '1');
  assert.equal(url.searchParams.get('plan_id'), '9');
  assert.equal(url.searchParams.get('cancel_url'), `${BASE}/admin/${slug}`);
  assert.ok([...url.searchParams.keys()].some((k) => k.startsWith('sandbox')), 'sandbox mode passed through');
  const [{ billing_pending_at }] = await sql`SELECT billing_pending_at FROM merchants WHERE slug = ${slug}`;
  assert.ok(billing_pending_at, 'shop marked as checking out');
});

test('owner returns from checkout: signed URL checked, license linked to the shop', async () => {
  const slug = await newShop('Return Cafe');
  await call('POST', `/api/admin/${slug}/billing/checkout`, {}, as('user_a', 'owner@example.com'));
  addLicense(502);
  // a tampered or unsigned return address is refused
  const bad = await call('POST', '/api/billing/confirm', { url: returnUrl(502, 'sk_' + 'x'.repeat(40)) }, as('user_a'));
  assert.equal(bad.status, 400);
  assert.equal((await call('POST', '/api/billing/confirm', { url: returnUrl(502) })).status, 401);
  const ok = await call('POST', '/api/billing/confirm', { url: returnUrl(502) }, as('user_a'));
  assert.equal(ok.status, 200);
  assert.equal(ok.body.slug, slug);
  const b = await billingOf(slug);
  assert.equal(b.status, 'active');
  assert.ok(b.renews);
  // a second checkout on a paid shop is refused
  assert.equal((await call('POST', `/api/admin/${slug}/billing/checkout`, {}, as('user_a', 'owner@example.com'))).status, 409);
});

test('webhooks: signature checked, license synced, linked by email if the owner closed the tab', async () => {
  const slug = await newShop('Webhook Cafe');
  await call('POST', `/api/admin/${slug}/billing/checkout`, {}, as('user_a', 'owner@example.com'));
  addLicense(503);
  const created = { id: 'ev1', type: 'license.created', objects: { license: fsData.licenses[503] }, data: { license_id: '503' } };
  assert.equal((await webhook(created, 'sk_' + 'w'.repeat(40))).status, 401);
  assert.equal((await webhook(created)).status, 200);
  let [row] = await sql`SELECT s.*, m.slug FROM subscriptions s JOIN merchants m ON m.id = s.merchant_id WHERE fs_license_id = '503'`;
  assert.equal(row.slug, slug);
  assert.equal(row.fs_subscription_id, '603');
  assert.equal(row.email, 'owner@example.com');
  assert.equal((await billingOf(slug)).status, 'active');

  // refund/cancel from the Freemius dashboard: license cancelled → locked again
  fsData.licenses[503].is_cancelled = true;
  assert.equal((await webhook({ id: 'ev2', type: 'license.cancelled', objects: { license: fsData.licenses[503] }, data: { license_id: '503' } })).status, 200);
  const after = await billingOf(slug);
  assert.equal(after.status, 'unpaid');
  assert.equal(after.ended, true);

  // deleted licenses are removed
  assert.equal((await webhook({ id: 'ev3', type: 'license.deleted', objects: { license: false }, data: { license_id: '503' } })).status, 200);
  assert.equal((await sql`SELECT 1 FROM subscriptions WHERE fs_license_id = '503'`).length, 0);
});

test('an unpaid shop takes no new cards or stamps until it subscribes', async () => {
  const slug = await newShop('Late Cafe');
  // a card issued while the shop was marked free (or before billing was switched on)
  await sql`UPDATE merchants SET plan_status = 'free' WHERE slug = ${slug}`;
  const card = (await call('POST', `/api/join/${slug}`)).body.card_url.split('/').pop();
  const [{ short_code: code }] = await sql`SELECT short_code FROM cards WHERE serial = ${card}`;
  await sql`UPDATE merchants SET plan_status = 'paid' WHERE slug = ${slug}`;

  assert.equal((await billingOf(slug)).status, 'unpaid');
  assert.equal((await call('POST', `/api/join/${slug}`)).status, 402);
  assert.equal((await call('POST', `/api/staff/${slug}/stamp`, { pin: '4321', code })).status, 402);
  assert.equal((await call('POST', `/api/admin/${slug}/broadcast`, { text: 'hi' }, as('user_a'))).status, 402);
  // the owner can still open the dashboard, and customers can still open their card
  assert.equal((await call('GET', `/api/card/${card}`)).status, 200);

  // shops marked free are never asked to pay
  await sql`UPDATE merchants SET plan_status = 'free' WHERE slug = ${slug}`;
  assert.equal((await billingOf(slug)).status, 'free');
  assert.equal((await call('POST', `/api/staff/${slug}/stamp`, { pin: '4321', code })).status, 200);
  await sql`UPDATE merchants SET plan_status = 'paid' WHERE slug = ${slug}`;

  // paying unlocks it again
  await call('POST', `/api/admin/${slug}/billing/checkout`, {}, as('user_a', 'owner@example.com'));
  addLicense(504);
  await call('POST', '/api/billing/confirm', { url: returnUrl(504) }, as('user_a'));
  assert.equal((await billingOf(slug)).status, 'active');
  assert.equal((await call('POST', `/api/join/${slug}`)).status, 201);
});

test('owner can update the card and stop the renewal', async () => {
  const slug = await newShop('Manage Cafe');
  await call('POST', `/api/admin/${slug}/billing/checkout`, {}, as('user_a', 'owner@example.com'));
  addLicense(505);
  await call('POST', '/api/billing/confirm', { url: returnUrl(505) }, as('user_a'));

  const card = await call('POST', `/api/admin/${slug}/billing/card`, {}, as('user_a'));
  assert.equal(card.status, 200);
  const u = new URL(card.body.url);
  assert.equal(u.searchParams.get('license_id'), '505');
  assert.equal(u.searchParams.get('authorization'), 'upgrade-auth-token');

  const stop = await call('POST', `/api/admin/${slug}/billing/cancel`, {}, as('user_a'));
  assert.equal(stop.status, 200);
  assert.ok(fsCalls.includes('DELETE /v1/products/1234/subscriptions/605.json'));
  assert.equal(stop.body.billing.status, 'active');   // paid month still runs
  assert.equal(stop.body.billing.renews, null);
  assert.ok(stop.body.billing.ends);
  // other owners can't touch it
  assert.equal((await call('POST', `/api/admin/${slug}/billing/cancel`, {}, as('user_b'))).status, 404);
});
