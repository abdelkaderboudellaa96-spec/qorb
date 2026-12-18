// Shop-owner accounts (Clerk) + welcome email (Resend), with no network:
// we sign session tokens with our own key and give Clerk's verifier the public half (CLERK_JWT_KEY),
// and a local recorder stands in for Resend's API.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, createSign } from 'node:crypto';
import { freshDatabase, recorder, caller, waitFor } from './helpers.js';

const BASE = 'https://qorb.test';
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const b64 = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
function sessionToken(sub, extra = {}) {
  const now = Math.floor(Date.now() / 1000);
  // same header shape as a real Clerk session token (cat = session-token category)
  const head = b64({ alg: 'RS256', typ: 'JWT', kid: 'ins_test', cat: 'cl_B7d4PD111AAA' });
  const body = b64({ sub, azp: BASE, iss: 'https://test.clerk.accounts.dev', iat: now, nbf: now - 5, exp: now + 60, sid: 'sess_1', ...extra });
  const sig = createSign('RSA-SHA256').update(`${head}.${body}`).sign(privateKey).toString('base64url');
  return `${head}.${body}.${sig}`;
}
const as = (sub, extra) => ({ authorization: `Bearer ${sessionToken(sub, extra)}` });

let server, sql, db, resend, call;
before(async () => {
  db = await freshDatabase();
  resend = await recorder();
  Object.assign(process.env, {
    DATABASE_URL: db.url, BASE_URL: BASE,
    CLERK_PUBLISHABLE_KEY: `pk_test_${Buffer.from('test.clerk.accounts.dev$').toString('base64')}`,
    CLERK_JWT_KEY: publicKey.export({ type: 'spki', format: 'pem' }),
    RESEND_API_KEY: 're_test', EMAIL_FROM: 'Qorb <hello@qorb.test>', RESEND_API_BASE: resend.url,
  });
  const dbm = await import('../src/db.js');
  sql = dbm.sql;
  await dbm.migrate();
  const { app } = await import('../src/server.js');
  await new Promise((r) => { server = app.listen(0, r); });
  call = caller(`http://127.0.0.1:${server.address().port}`);
});
after(async () => {
  server?.close(); resend?.close();
  await sql?.end(); await db?.drop();
});

test('owners sign in with Clerk, only see their own shops, and get a welcome email', async () => {
  const cfg = (await call('GET', '/api/config')).body;
  assert.match(cfg.clerkPublishableKey, /^pk_test_/);

  // creating a shop needs a signed-in owner
  assert.equal((await call('POST', '/api/merchants', { name: 'Owner Cafe' })).status, 401);
  assert.equal((await call('POST', '/api/merchants', { name: 'Owner Cafe' }, { authorization: 'Bearer junk' })).status, 401);
  // a token minted for another site (azp) is refused
  assert.equal((await call('POST', '/api/merchants', { name: 'Owner Cafe' }, as('user_a', { azp: 'https://evil.test' }))).status, 401);
  // an expired token is refused
  assert.equal((await call('POST', '/api/merchants', { name: 'Owner Cafe' }, as('user_a', { exp: Math.floor(Date.now() / 1000) - 120 }))).status, 401);

  const created = await call('POST', '/api/merchants', { name: 'Owner Cafe', staff_pin: '9876' }, as('user_a', { email: 'owner@example.com' }));
  assert.equal(created.status, 201);
  assert.equal(created.body.admin_url, `/admin/${created.body.slug}`); // no secret link any more
  const slug = created.body.slug;

  // welcome email went to the verified address, with the cashier PIN and links
  assert.ok(await waitFor(() => resend.requests.length === 1), 'welcome email sent');
  const mail = resend.requests[0];
  assert.equal(mail.url, '/emails');
  assert.equal(mail.headers.authorization, 'Bearer re_test');
  assert.deepEqual(mail.body.to, ['owner@example.com']);
  assert.match(mail.body.text, /9876/);
  assert.match(mail.body.text, new RegExp(`${BASE}/staff/${slug}`));

  // the owner can open and save the dashboard
  const dash = await call('GET', `/api/admin/${slug}`, null, as('user_a'));
  assert.equal(dash.status, 200);
  assert.equal(dash.body.auth, 'clerk');
  assert.equal((await call('PUT', `/api/admin/${slug}`, { merchant: { reward_text: 'Free latte' } }, as('user_a'))).status, 200);

  // nobody else can, and the old secret token no longer opens it
  assert.equal((await call('GET', `/api/admin/${slug}`)).status, 401);
  assert.equal((await call('GET', `/api/admin/${slug}`, null, as('user_b'))).status, 404);
  const [{ admin_token }] = await sql`SELECT admin_token FROM merchants WHERE slug = ${slug}`;
  assert.equal((await call('GET', `/api/admin/${admin_token}`, null, as('user_a'))).status, 404);

  // "my shops"
  assert.deepEqual((await call('GET', '/api/me/shops', null, as('user_a'))).body.shops.map((s) => s.slug), [slug]);
  assert.deepEqual((await call('GET', '/api/me/shops', null, as('user_b'))).body.shops, []);
  assert.equal((await call('GET', '/api/me/shops')).status, 401);

  // the cashier still uses only the PIN, and customers need no account
  assert.equal((await call('POST', `/api/staff/${slug}/login`, { pin: '9876' })).status, 200);
  assert.equal((await call('POST', `/api/join/${slug}`)).status, 201);

  // billing stays off until the Freemius keys are set
  assert.equal((await call('POST', `/api/admin/${slug}/billing/checkout`, {}, as('user_a'))).status, 503);
});
