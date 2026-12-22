// End-to-end: create shop -> join -> stamp -> reward -> Apple web service -> .pkpass contents.
// Uses a throwaway self-signed certificate so pass signing runs for real (Apple would reject it, but
// the pass structure, signature step and web-service flow are all exercised).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import forge from 'node-forge';

const dir = mkdtempSync(join(tmpdir(), 'qorb-test-'));
let server, base, app, tick;

function selfSigned() {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey; cert.serialNumber = '01';
  cert.validity.notBefore = new Date(); cert.validity.notAfter = new Date(Date.now() + 86400e3);
  const attrs = [{ name: 'commonName', value: 'Qorb Test' }];
  cert.setSubject(attrs); cert.setIssuer(attrs); cert.sign(keys.privateKey, forge.md.sha256.create());
  return { cert: forge.pki.certificateToPem(cert), key: forge.pki.privateKeyToPem(keys.privateKey) };
}

/** Read one file out of a zip buffer (enough of the format for a .pkpass). */
function unzip(buf, name) {
  let i = 0;
  while ((i = buf.indexOf(Buffer.from([0x50, 0x4b, 0x03, 0x04]), i)) !== -1) {
    const method = buf.readUInt16LE(i + 8), size = buf.readUInt32LE(i + 18);
    const nlen = buf.readUInt16LE(i + 26), xlen = buf.readUInt16LE(i + 28);
    const fname = buf.toString('utf8', i + 30, i + 30 + nlen);
    const start = i + 30 + nlen + xlen;
    if (fname === name) {
      const data = buf.subarray(start, start + size);
      return method === 8 ? inflateRawSync(data) : data;
    }
    i = start;
  }
  return null;
}

before(async () => {
  const { cert, key } = selfSigned();
  writeFileSync(join(dir, 'cert.pem'), cert); writeFileSync(join(dir, 'key.pem'), key);
  Object.assign(process.env, {
    DB_PATH: join(dir, 'test.db'), BASE_URL: 'https://qorb.test',
    APPLE_PASS_TYPE_ID: 'pass.test.qorb', APPLE_TEAM_ID: 'TEAM123456',
    APPLE_SIGNER_CERT: join(dir, 'cert.pem'), APPLE_SIGNER_KEY: join(dir, 'key.pem'), APPLE_WWDR_CERT: join(dir, 'cert.pem'),
    APNS_HOST: '127.0.0.1:1', // never reach Apple from tests
  });
  ({ app } = await import('../src/server.js'));
  ({ tick } = await import('../src/scheduler.js'));
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  server?.close();
  (await import('../src/db.js')).db.close(); // Windows can't delete an open DB file
  rmSync(dir, { recursive: true, force: true });
});

test('landing page links to the privacy page', async () => {
  assert.match(await (await fetch(`${base}/`)).text(), /href="\/privacy"/);
  const res = await fetch(`${base}/privacy`);
  assert.equal(res.status, 200);
  assert.match(await res.text(), /<h1>Privacy<\/h1>/);
});

const call = async (method, path, body, headers = {}) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
  const ct = res.headers.get('content-type') || '';
  return { status: res.status, headers: res.headers, body: ct.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()) };
};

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

  // wrong PIN is rejected
  assert.equal((await call('POST', `/api/staff/${slug}/stamp`, { pin: '0000', code: card.short_code })).status, 401);

  // 3 stamps -> reward
  let r;
  for (let i = 0; i < 3; i++) r = (await call('POST', `/api/staff/${slug}/stamp`, { pin: '4321', code: card.short_code.toLowerCase() })).body;
  assert.equal(r.rewardUnlocked, true);
  assert.equal(r.stamps, 0);
  assert.equal(r.rewards_available, 1);

  const red = await call('POST', `/api/staff/${slug}/redeem`, { pin: '4321', code: card.short_code });
  assert.equal(red.body.rewards_available, 0);
  assert.equal((await call('POST', `/api/staff/${slug}/redeem`, { pin: '4321', code: card.short_code })).status, 400);

  const stats = (await call('GET', `/api/admin/${token}`)).body.stats;
  assert.deepEqual([stats.cards, stats.stamps7d, stats.redeemed], [1, 3, 1]);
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

  assert.equal((await call('DELETE', reg, null, auth)).status, 200);
});

test('scheduler switches slot message and bumps cards', async () => {
  const { slug, admin_url } = (await call('POST', '/api/merchants', { name: 'Timed' })).body;
  const token = admin_url.split('/').pop();
  await call('PUT', `/api/admin/${token}`, { merchant: { timezone: 'UTC', default_message: 'Default' },
    slots: [{ start_time: '07:00', end_time: '11:00', message: 'Morning' }, { start_time: '21:00', end_time: '02:00', message: 'Night' }] });
  const serial = (await call('POST', `/api/join/${slug}`)).body.card_url.split('/').pop();
  const { db } = await import('../src/db.js');
  const tagOf = () => db.prepare('SELECT updated_at FROM cards WHERE serial = ?').get(serial).updated_at;

  await tick(new Date('2026-11-27T08:00:00Z'));
  const t1 = tagOf();
  await tick(new Date('2026-11-27T08:30:00Z')); // same slot: no change
  assert.equal(tagOf(), t1);
  await tick(new Date('2026-11-27T23:30:00Z')); // night slot
  assert.ok(tagOf() > t1);
  const m = db.prepare('SELECT * FROM merchants WHERE slug = ?').get(slug);
  const night = db.prepare("SELECT id FROM slots WHERE merchant_id = ? AND message = 'Night'").get(m.id);
  assert.equal(m.active_slot_id, night.id);
});

test('US shop defaults to English text and Eastern time', async () => {
  const { slug, admin_url } = (await call('POST', '/api/merchants', { name: 'Corner Grind', timezone: 'America/New_York' })).body;
  const d = (await call('GET', `/api/admin/${admin_url.split('/').pop()}`)).body;
  assert.equal(d.merchant.lang, 'en');
  assert.equal(d.merchant.timezone, 'America/New_York');
  assert.match(d.slots[0].message, /Morning/);
  const serial = (await call('POST', `/api/join/${slug}`)).body.card_url.split('/').pop();
  assert.equal((await call('GET', `/api/card/${serial}`)).body.statusLine, '10 stamps to go');
  // no timezone given at all: still a US shop
  const d2 = (await call('POST', '/api/merchants', { name: 'Default Shop' })).body;
  assert.equal((await call('GET', `/api/admin/${d2.admin_url.split('/').pop()}`)).body.merchant.lang, 'en');
});

test('logo upload: validated, served, and put into the Apple pass', async () => {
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

test('landing and setup pages are served', async () => {
  const home = await fetch(`${base}/`);
  assert.equal(home.status, 200);
  assert.match(await home.text(), /Start a free 30-day pilot/);
  assert.equal((await fetch(`${base}/start`)).status, 200);
});
