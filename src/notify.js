// Fan-out when a card changes: Apple (APNs silent push), Google (REST patch), web card (SSE).
import http2 from 'node:http2';
import { config } from './config.js';
import { db } from './db.js';
import { passContent } from './apple.js';
import * as google from './google.js';

// ---- Apple Push Notification service ------------------------------------
// Wallet passes use certificate auth with the Pass Type ID certificate and topic = passTypeIdentifier.
// The push body is empty: it only tells Wallet "go fetch the latest pass from the web service".
let apns = null;
function apnsSession() {
  if (apns && !apns.closed && !apns.destroyed) return apns;
  apns = http2.connect(`https://${config.apple.apnsHost}`, {
    cert: config.apple.signerCert, key: config.apple.signerKey, passphrase: config.apple.signerKeyPassphrase,
  });
  apns.on('error', (e) => { console.error('[apns]', e.message); apns = null; });
  apns.setTimeout(10 * 60 * 1000, () => apns?.close());
  return apns;
}

function pushOne(pushToken) {
  return new Promise((resolve) => {
    const req = apnsSession().request({
      ':method': 'POST', ':path': `/3/device/${pushToken}`,
      'apns-topic': config.apple.passTypeId, 'apns-push-type': 'background', 'apns-priority': '5',
    });
    let status = 0, body = '';
    req.on('response', (h) => { status = h[':status']; });
    req.on('data', (d) => { body += d; });
    req.on('end', () => resolve({ status, body }));
    req.on('error', (e) => resolve({ status: 0, body: e.message }));
    req.end('{}');
  });
}

async function pushApple(serials) {
  if (!config.appleUpdatesEnabled || serials.length === 0) return;
  const placeholders = serials.map(() => '?').join(',');
  const tokens = db.prepare(`SELECT DISTINCT push_token FROM registrations WHERE serial IN (${placeholders})`)
    .all(...serials).map((r) => r.push_token);
  for (const t of tokens) {
    const r = await pushOne(t);
    if (r.status === 410 || (r.status === 400 && r.body.includes('BadDeviceToken'))) {
      db.prepare('DELETE FROM registrations WHERE push_token = ?').run(t); // device removed the pass
    } else if (r.status !== 200) {
      console.warn('[apns]', r.status, r.body);
    }
  }
}

// ---- Web card live updates (Server-Sent Events) -------------------------
const listeners = new Map(); // serial -> Set<res>
export function subscribe(serial, res) {
  if (!listeners.has(serial)) listeners.set(serial, new Set());
  listeners.get(serial).add(res);
  res.on('close', () => listeners.get(serial)?.delete(res));
}
function pushWeb(serial, payload) {
  for (const res of listeners.get(serial) || []) res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

// ---- Public API ---------------------------------------------------------
/** One card changed (stamp / redeem). `message` is the notification text. */
export async function cardChanged(card, merchant, message) {
  pushWeb(card.serial, { type: 'card', message });
  await Promise.allSettled([
    pushApple([card.serial]),
    google.updateObject(card, merchant, passContent(card, merchant), message),
  ]).then(logFailures);
}

/** Every card of a merchant changed (time slot switched, settings, broadcast). */
export async function merchantChanged(merchant, { broadcast } = {}) {
  const serials = db.prepare('SELECT serial FROM cards WHERE merchant_id = ?').all(merchant.id).map((r) => r.serial);
  for (const s of serials) pushWeb(s, { type: 'merchant', message: broadcast || null });
  const { proximityMessage } = passContent({ stamps: 0, rewards_available: 0 }, merchant);
  const jobs = [pushApple(serials), google.updateClass(merchant, proximityMessage)];
  if (broadcast && config.googleEnabled) {
    // Google: notify each saved object (rate-limited by Google; fine for an MVP-sized list)
    const cards = db.prepare('SELECT * FROM cards WHERE merchant_id = ?').all(merchant.id);
    for (const c of cards) jobs.push(google.updateObject(c, merchant, passContent(c, merchant), broadcast));
  }
  await Promise.allSettled(jobs).then(logFailures);
}

const logFailures = (results) => {
  for (const r of results) if (r.status === 'rejected') console.error('[notify]', r.reason?.message || r.reason);
};
