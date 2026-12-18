// Fan-out when a card changes: Apple (APNs silent push), Google (REST patch), web card (Supabase Realtime).
import http2 from 'node:http2';
import { waitUntil } from '@vercel/functions';
import { config } from './config.js';
import { passContent } from './apple.js';
import * as google from './google.js';
import * as store from './store.js';

/**
 * Run work after the response is sent. On Vercel, waitUntil keeps the function alive until the
 * promise settles; elsewhere (local, tests) the promise simply runs on.
 */
export function background(promise) {
  const p = Promise.resolve(promise).catch((e) => console.error('[background]', e?.message || e));
  waitUntil(p);
  return p;
}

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
  apns.setTimeout(60 * 1000, () => apns?.close()); // serverless: don't hold the socket for long
  apns.unref();
  return apns;
}

function pushOne(pushToken) {
  return new Promise((resolve) => {
    const req = apnsSession().request({
      ':method': 'POST', ':path': `/3/device/${pushToken}`,
      'apns-topic': config.apple.passTypeId, 'apns-push-type': 'background', 'apns-priority': '5',
    });
    let status = 0, body = '';
    req.setTimeout(10_000, () => req.close());
    req.on('response', (h) => { status = h[':status']; });
    req.on('data', (d) => { body += d; });
    req.on('end', () => resolve({ status, body }));
    req.on('error', (e) => resolve({ status: 0, body: e.message }));
    req.end('{}');
  });
}

async function pushApple(serials) {
  if (!config.appleUpdatesEnabled || serials.length === 0) return;
  const tokens = await store.pushTokensFor(serials);
  // a few pushes in parallel over one HTTP/2 connection
  for (let i = 0; i < tokens.length; i += 20) {
    await Promise.all(tokens.slice(i, i + 20).map(async (t) => {
      const r = await pushOne(t);
      if (r.status === 410 || (r.status === 400 && r.body.includes('BadDeviceToken'))) {
        await store.dropPushToken(t); // device removed the pass
      } else if (r.status !== 200) {
        console.warn('[apns]', r.status, r.body);
      }
    }));
  }
}

// ---- Web card live updates (Supabase Realtime "broadcast") --------------
// The card page subscribes to the public channel `card:<serial>` (the serial is the card's secret).
// Only a tiny event goes out; the page then reloads the card from the API.
export const channelFor = (serial) => `card:${serial}`;
async function pushWeb(serials, payload) {
  if (!config.realtimeEnabled || serials.length === 0) return;
  for (let i = 0; i < serials.length; i += 100) {
    const messages = serials.slice(i, i + 100).map((s) => ({ topic: channelFor(s), event: 'update', payload }));
    const res = await fetch(`${config.supabase.url}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        apikey: config.supabase.serviceRoleKey,
        authorization: `Bearer ${config.supabase.serviceRoleKey}`,
      },
      body: JSON.stringify({ messages }),
    });
    if (!res.ok) throw new Error(`Supabase Realtime ${res.status}: ${await res.text()}`);
  }
}

// ---- Public API ---------------------------------------------------------
/** One card changed (stamp / redeem). `message` is the notification text. */
export async function cardChanged(card, merchant, message, slots) {
  slots ??= await store.getSlots(merchant.id);
  await Promise.allSettled([
    pushWeb([card.serial], { type: 'card', message }),
    pushApple([card.serial]),
    google.updateObject(card, merchant, passContent(card, merchant, slots), message),
  ]).then(logFailures);
}

/** Every card of a merchant changed (time slot switched, settings, broadcast). */
export async function merchantChanged(merchant, { broadcast, slots } = {}) {
  slots ??= await store.getSlots(merchant.id);
  const serials = await store.serialsOf(merchant.id);
  const { proximityMessage } = passContent({ stamps: 0, rewards_available: 0 }, merchant, slots);
  const jobs = [
    pushWeb(serials, { type: 'merchant', message: broadcast || null }),
    pushApple(serials),
    google.updateClass(merchant, proximityMessage),
  ];
  if (broadcast && config.googleEnabled) {
    // Google: notify each saved object (rate-limited by Google; fine for an MVP-sized list)
    for (const c of await store.cardsOf(merchant.id)) {
      jobs.push(google.updateObject(c, merchant, passContent(c, merchant, slots), broadcast));
    }
  }
  await Promise.allSettled(jobs).then(logFailures);
}

const logFailures = (results) => {
  for (const r of results) if (r.status === 'rejected') console.error('[notify]', r.reason?.message || r.reason);
};
