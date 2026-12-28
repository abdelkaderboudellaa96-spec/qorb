// End-to-end on a real Postgres: create shop -> join -> stamp -> reward -> Apple web service ->
// .pkpass contents -> scheduler -> live updates -> cron endpoint. (Freemius billing: test/billing.test.js)
// Uses a throwaway self-signed certificate so pass signing runs for real (Apple would reject it,
// but the pass structure, signature step and web-service flow are all exercised).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { freshDatabase, recorder, selfSigned, unzip, caller, waitFor } from './helpers.js';

const dir = mkdtempSync(join(tmpdir(), 'qorb-test-'));
let server, app, tick, sql, db, realtime, call, base;

before(async () => {
  db = await freshDatabase();
  realtime = await recorder();
  const { cert, key } = selfSigned();
  writeFileSync(join(dir, 'cert.pem'), cert);
  Object.assign(process.env, {
    DATABASE_URL: db.url, BASE_URL: 'https://qorb.test', CRON_SECRET: 'cron-test-secret',
    APPLE_PASS_TYPE_ID: 'pass.test.qorb', APPLE_TEAM_ID: 'TEAM123456',
    // one as a file path, one as raw PEM text, one base64: all three forms must work
    APPLE_SIGNER_CERT: join(dir, 'cert.pem'), APPLE_SIGNER_KEY: key, APPLE_WWDR_CERT: Buffer.from(cert).toString('base64'),
    APNS_HOST: '127.0.0.1:1', // never reach Apple from tests
    SUPABASE_URL: realtime.url, SUPABASE_ANON_KEY: 'anon-test', SUPABASE_SERVICE_ROLE_KEY: 'service-test',
  });
  const dbm = await import('../src/db.js');
  sql = dbm.sql;
  await dbm.migrate();
  await dbm.migrate(); // twice: the schema must be re-runnable
  ({ app } = await import('../src/server.js'));
  ({ tick } = await import('../src/scheduler.js'));
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
  call = caller(base);
});
after(async () => {
  server?.close();
  realtime?.close();
  await sql?.end();
  await db?.drop();
  rmSync(dir, { recursive: true, force: true });
});

test('landing page links to the privacy page', async () => {
  assert.match(await (await fetch(`${base}/`)).text(), /href="\/privacy"/);
  const res = await fetch(`${base}/privacy`);
  assert.equal(res.status, 200);
  assert.match(await res.text(), /<h1>Privacy<\/h1>/);
});

test('full loyalty flow', async () => {
  const created = await call('POST', '/api/merchants', { name: 'Café El Houma', stamps_required: 3, staff_pin: '4321' });
  assert.equal(created.status, 201);
  const { admin_url, slug } = created.body;
  const token = admin_url.split('/').pop();

  // configure location + a slot that covers "now" in UTC
  const save = await call('PUT', `/api/admin/${token}`, {
    merchant: { lat: 36.7538, lng: 3.0588, timezone: 'UTC', default_message: 'Default hello' },
    slots: [{ label: 'All day', start_time: '00:00', end_time: '00:00', message: 'Slot hello' }],
  });
  assert.equal(save.status, 200, JSON.stringify(save.body));

  const joined = await call('POST', `/api/join/${slug}`);
  const serial = joined.body.card_url.split('/').pop();
  const card = (await call('GET', `/api/card/${serial}`)).body;
  assert.equal(card.proximityMessage, 'Slot hello');
  assert.equal(card.channel, `card:${serial}`);

  // wrong PIN is rejected
  assert.equal((await call('POST', `/api/staff/${slug}/stamp`, { pin: '0000', code: card.short_code })).status, 401);

  // 3 stamps -> reward
  let r;
  for (let i = 0; i < 3; i++) r = (await call('POST', `/api/staff/${slug}/stamp`, { pin: '4321', code: card.short_code.toLowerCase() })).body;
  assert.equal(r.rewardUnlocked, true);
  assert.equal(r.stamps, 0);
  assert.equal(r.rewards_available, 1);
  assert.match(r.message, /reward|récompense|مكافأتك/i);

  const red = await call('POST', `/api/staff/${slug}/redeem`, { pin: '4321', code: card.short_code });
  assert.equal(red.body.rewards_available, 0);
  assert.equal((await call('POST', `/api/staff/${slug}/redeem`, { pin: '4321', code: card.short_code })).status, 400);

  const stats = (await call('GET', `/api/admin/${token}`)).body.stats;
  assert.deepEqual([stats.cards, stats.stamps7d, stats.redeemed, stats.returning], [1, 3, 1, 1]);
});

test('stamps from two tills at the same moment are both counted', async () => {
  const { slug } = (await call('POST', '/api/merchants', { name: 'Busy Bar', stamps_required: 10, staff_pin: '2222' })).body;
  const serial = (await call('POST', `/api/join/${slug}`)).body.card_url.split('/').pop();
  const code = (await call('GET', `/api/card/${serial}`)).body.short_code;
  await Promise.all(Array.from({ length: 6 }, () => call('POST', `/api/staff/${slug}/stamp`, { pin: '2222', code })));
  assert.equal((await call('GET', `/api/card/${serial}`)).body.stamps, 6);
});

test('cashier PIN locks after 8 wrong tries (kept in the database)', async () => {
  const { slug } = (await call('POST', '/api/merchants', { name: 'Lock Shop', staff_pin: '5555' })).body;
  for (let i = 0; i < 8; i++) assert.equal((await call('POST', `/api/staff/${slug}/login`, { pin: '0000' })).status, 401);
  assert.equal((await call('POST', `/api/staff/${slug}/login`, { pin: '5555' })).status, 429);
  const [row] = await sql`SELECT n, until > now() AS locked FROM pin_failures WHERE slug = ${slug}`;
  assert.equal(row.locked, true);
  // after the lock runs out, the right PIN works again and clears the counter
  await sql`UPDATE pin_failures SET until = now() - interval '1 second' WHERE slug = ${slug}`;
  assert.equal((await call('POST', `/api/staff/${slug}/login`, { pin: '5555' })).status, 200);
  assert.equal((await sql`SELECT 1 FROM pin_failures WHERE slug = ${slug}`).length, 0);
});

test('Apple Wallet web service + pass contents', async () => {
  const { slug, admin_url } = (await call('POST', '/api/merchants', { name: 'Kahwa', staff_pin: '1111' })).body;
  const token = admin_url.split('/').pop();
  await call('PUT', `/api/admin/${token}`, { merchant: { lat: 24.7136, lng: 46.6753, timezone: 'UTC', lang: 'en' },
    slots: [{ start_time: '00:00', end_time: '00:00', message: 'Morning coffee is 2 minutes away' }] });
  const serial = (await call('POST', `/api/join/${slug}`)).body.card_url.split('/').pop();

  // download the pass like the "Add to Apple Wallet" button does
  const dl = await call('GET', `/c/${serial}/pass.pkpass`);
  assert.equal(dl.status, 200);
  assert.equal(dl.headers.get('content-type'), 'application/vnd.apple.pkpass');
  const pass = JSON.parse(unzip(dl.body, 'pass.json'));
  assert.equal(pass.serialNumber, serial);
  assert.equal(pass.webServiceURL, 'https://qorb.test/apple');
  assert.equal(pass.locations[0].relevantText, 'Morning coffee is 2 minutes away');
  assert.equal(pass.storeCard.secondaryFields[0].changeMessage, '%@');
  assert.ok(unzip(dl.body, 'signature'), 'pass is signed');
  assert.ok(unzip(dl.body, 'manifest.json'), 'pass has a manifest');

  const auth = { authorization: `ApplePass ${pass.authenticationToken}` };
  const reg = `/apple/v1/devices/dev1/registrations/pass.test.qorb/${serial}`;
  assert.equal((await call('POST', reg, { pushToken: 'abc' }, { authorization: 'ApplePass nope' })).status, 401);
  assert.equal((await call('POST', reg, { pushToken: 'abc' }, auth)).status, 201);
  assert.equal((await call('POST', reg, { pushToken: 'abc' }, auth)).status, 200);

  const list1 = await call('GET', '/apple/v1/devices/dev1/registrations/pass.test.qorb');
  assert.deepEqual(list1.body.serialNumbers, [serial]);
  const tag = list1.body.lastUpdated;
  assert.equal((await call('GET', `/apple/v1/devices/dev1/registrations/pass.test.qorb?passesUpdatedSince=${tag}`)).status, 204);

  // a stamp makes the pass show up as updated again, with the new notification text
  const code = (await call('GET', `/api/card/${serial}`)).body.short_code;
  await call('POST', `/api/staff/${slug}/stamp`, { pin: '1111', code });
  const list2 = await call('GET', `/apple/v1/devices/dev1/registrations/pass.test.qorb?passesUpdatedSince=${tag}`);
  assert.deepEqual(list2.body.serialNumbers, [serial]);
  const fresh = await call('GET', `/apple/v1/passes/pass.test.qorb/${serial}`, null, auth);
  const p2 = JSON.parse(unzip(fresh.body, 'pass.json'));
  assert.equal(p2.storeCard.primaryFields[0].value, '1 / 10');
  assert.equal(p2.storeCard.secondaryFields[0].value, '9 stamps to go');
  const lastMod = fresh.headers.get('last-modified');
  assert.equal((await call('GET', `/apple/v1/passes/pass.test.qorb/${serial}`, null, { ...auth, 'if-modified-since': lastMod })).status, 304);

  assert.equal((await call('DELETE', reg, null, auth)).status, 200);
  assert.equal((await call('GET', '/apple/v1/devices/dev1/registrations/pass.test.qorb')).status, 204);
});

test('scheduler switches slot message and bumps cards', async () => {
  const { slug, admin_url } = (await call('POST', '/api/merchants', { name: 'Timed' })).body;
  const token = admin_url.split('/').pop();
  await call('PUT', `/api/admin/${token}`, { merchant: { timezone: 'UTC', default_message: 'Default' },
    slots: [{ start_time: '07:00', end_time: '11:00', message: 'Morning' }, { start_time: '21:00', end_time: '02:00', message: 'Night' }] });
  const serial = (await call('POST', `/api/join/${slug}`)).body.card_url.split('/').pop();
  const tagOf = async () => (await sql`SELECT updated_at FROM cards WHERE serial = ${serial}`)[0].updated_at;

  await tick(new Date('2026-11-27T08:00:00Z'));
  const t1 = await tagOf();
  assert.equal(typeof t1, 'number');
  await tick(new Date('2026-11-27T08:30:00Z')); // same slot: no change
  assert.equal(await tagOf(), t1);
  await tick(new Date('2026-11-27T23:30:00Z')); // night slot
  assert.ok((await tagOf()) > t1);
  const [m] = await sql`SELECT * FROM merchants WHERE slug = ${slug}`;
  const [night] = await sql`SELECT id FROM slots WHERE merchant_id = ${m.id} AND message = 'Night'`;
  assert.equal(m.active_slot_id, night.id);
});

test('web card gets live updates through Supabase Realtime broadcast', async () => {
  const { slug, admin_url } = (await call('POST', '/api/merchants', { name: 'Live Cafe', staff_pin: '3333' })).body;
  const serial = (await call('POST', `/api/join/${slug}`)).body.card_url.split('/').pop();
  const code = (await call('GET', `/api/card/${serial}`)).body.short_code;
  const topic = `card:${serial}`;
  const sent = () => realtime.requests.flatMap((r) => r.body.messages).filter((m) => m.topic === topic);

  await call('POST', `/api/staff/${slug}/stamp`, { pin: '3333', code });
  assert.ok(await waitFor(() => sent().length === 1), 'stamp broadcast sent');
  const req = realtime.requests.find((r) => r.body.messages.some((m) => m.topic === topic));
  assert.equal(req.url, '/realtime/v1/api/broadcast');
  assert.equal(req.headers.apikey, 'service-test');
  assert.deepEqual(sent()[0], { topic, event: 'update', payload: { type: 'card', message: '9 stamps to go' } });

  const token = admin_url.split('/').pop();
  assert.equal((await call('POST', `/api/admin/${token}/broadcast`, { text: 'New pistachio latte' })).status, 200);
  assert.ok(await waitFor(() => sent().some((m) => m.payload.message === 'New pistachio latte')), 'broadcast reaches the card');
  assert.equal((await call('GET', `/api/card/${serial}`)).body.news, 'New pistachio latte');

  // the browser gets only public keys
  const cfg = (await call('GET', '/api/config')).body;
  assert.deepEqual(cfg.realtime, { url: realtime.url, anonKey: 'anon-test' });
  assert.ok(!JSON.stringify(cfg).includes('service-test'));
});

test('cron endpoint needs the secret and runs the scheduler', async () => {
  assert.equal((await call('GET', '/api/cron/tick')).status, 401);
  assert.equal((await call('GET', '/api/cron/tick', null, { authorization: 'Bearer wrong' })).status, 401);
  const ok = await call('GET', '/api/cron/tick', null, { authorization: 'Bearer cron-test-secret' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.ok, true);
});

test('US shop defaults to English text and Eastern time', async () => {
  const { slug, admin_url } = (await call('POST', '/api/merchants', { name: 'Corner Grind', timezone: 'America/New_York' })).body;
  const d = (await call('GET', `/api/admin/${admin_url.split('/').pop()}`)).body;
  assert.equal(d.merchant.lang, 'en');
  assert.equal(d.merchant.timezone, 'America/New_York');
  assert.equal(d.auth, 'link');
  assert.match(d.slots[0].message, /Morning/);
  const serial = (await call('POST', `/api/join/${slug}`)).body.card_url.split('/').pop();
  assert.equal((await call('GET', `/api/card/${serial}`)).body.statusLine, '10 stamps to go');
  // no timezone given at all: still a US shop
  const d2 = (await call('POST', '/api/merchants', { name: 'Default Shop' })).body;
  assert.equal((await call('GET', `/api/admin/${d2.admin_url.split('/').pop()}`)).body.merchant.lang, 'en');
  // same name twice gets a different slug
  const d3 = (await call('POST', '/api/merchants', { name: 'Default Shop' })).body;
  assert.notEqual(d3.slug, d2.slug);
});

test('logo upload: validated, stored in Postgres, served, and put into the Apple pass', async () => {
  const { iconPng } = await import('../src/png.js');
  const { slug, admin_url } = (await call('POST', '/api/merchants', { name: 'Logo Shop' })).body;
  const token = admin_url.split('/').pop();
  const put = (body, type = 'image/png') => fetch(`${base}/api/admin/${token}/logo`, { method: 'PUT', headers: { 'content-type': type }, body });

  assert.equal((await put(Buffer.from('not a png'))).status, 400);
  assert.equal((await put(iconPng(20))).status, 400, 'too small');
  const logo = iconPng(120, '#ff0000');
  assert.equal((await put(logo)).status, 200);

  const served = await fetch(`${base}/logo/${slug}`);
  assert.equal(served.status, 200);
  assert.ok(Buffer.from(await served.arrayBuffer()).equals(logo));
  assert.equal((await call('GET', `/api/join/${slug}`)).body.has_logo, true);

  const serial = (await call('POST', `/api/join/${slug}`)).body.card_url.split('/').pop();
  const pkpass = (await call('GET', `/c/${serial}/pass.pkpass`)).body;
  assert.ok(unzip(pkpass, 'logo.png').equals(logo), 'pass uses the shop logo');

  assert.equal((await call('DELETE', `/api/admin/${token}/logo`)).status, 200);
  assert.equal((await fetch(`${base}/logo/${slug}`)).status, 404);
});

test('billing off: no Freemius keys means every shop has full access', async () => {
  const { slug, admin_url } = (await call('POST', '/api/merchants', { name: 'No Billing Cafe' })).body;
  await sql`UPDATE merchants SET created_at = now() - interval '400 days' WHERE slug = ${slug}`;
  const token = admin_url.split('/').pop();
  assert.deepEqual((await call('GET', `/api/admin/${token}`)).body.billing, { enabled: false, access: true, status: 'off' });
  assert.equal((await call('POST', `/api/join/${slug}`)).status, 201);
  assert.equal((await fetch(`${base}/api/billing/webhook`, { method: 'POST', body: '{}' })).status, 503);
});

test('pages are served and the browser cannot read tables directly', async () => {
  const home = await fetch(`${base}/`);
  assert.equal(home.status, 200);
  assert.match(await home.text(), /\$59<span[^>]*>\/month/);
  for (const p of ['/start', '/dashboard', '/admin/x', '/join/x', '/c/x', '/staff/x', '/poster/x', '/static/app.js', '/static/live.js', '/billing/return']) {
    assert.equal((await fetch(base + p)).status, 200, p);
  }
  const rls = await sql`SELECT relname FROM pg_class WHERE relname IN ('merchants','slots','cards','registrations','events','pin_failures','subscriptions') AND relrowsecurity`;
  assert.equal(rls.length, 7, 'row level security is on for every table');
});
