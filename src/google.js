// Google Wallet loyalty cards: "Save to Google Wallet" JWT links + REST updates.
// No SDK needed: RS256 JWTs are signed with node:crypto using the service-account key.
import { createSign } from 'node:crypto';
import { config } from './config.js';
import { t } from './i18n.js';

const b64url = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');

function signJwt(payload) {
  const sa = config.google.serviceAccount;
  const head = b64url({ alg: 'RS256', typ: 'JWT' });
  const body = b64url(payload);
  const sig = createSign('RSA-SHA256').update(`${head}.${body}`).sign(sa.private_key).toString('base64url');
  return `${head}.${body}.${sig}`;
}

const safeId = (s) => String(s).replace(/[^\w.-]/g, '_');
const classId = (m) => `${config.google.issuerId}.qorb_${safeId(m.slug)}`;
const objectId = (card) => `${config.google.issuerId}.${safeId(card.serial)}`;

export function loyaltyClass(merchant, proximityMessage) {
  const cls = {
    id: classId(merchant),
    issuerName: merchant.name,
    programName: `${merchant.name} rewards`,
    programLogo: { sourceUri: { uri: merchant.has_logo ? `${config.baseUrl}/logo/${merchant.slug}` : `${config.baseUrl}/icon/${merchant.slug}.png` } },
    hexBackgroundColor: merchant.color,
    reviewStatus: 'UNDER_REVIEW',
    multipleDevicesAndHoldersAllowedStatus: 'ONE_USER_ALL_DEVICES',
  };
  if (merchant.lat != null && merchant.lng != null) {
    // Google decides itself when to show a nearby notification; it does not use custom text the way Apple does.
    cls.merchantLocations = [{ latitude: merchant.lat, longitude: merchant.lng }];
  }
  if (proximityMessage) cls.textModulesData = [{ id: 'now', header: 'Now', body: proximityMessage }];
  return cls;
}

export function loyaltyObject(card, merchant, content) {
  return {
    id: objectId(card),
    classId: classId(merchant),
    state: 'ACTIVE',
    accountId: card.short_code,
    accountName: 'Member',
    loyaltyPoints: { label: t(merchant).stamps, balance: { string: content.stampsLabel } },
    secondaryLoyaltyPoints: { label: t(merchant).rewards, balance: { int: card.rewards_available } },
    barcode: { type: 'QR_CODE', value: card.short_code, alternateText: card.short_code },
    textModulesData: [{ id: 'status', header: t(merchant).next, body: content.statusLine }],
  };
}

export function saveUrl(card, merchant, content) {
  if (!config.googleEnabled) throw new Error('Google Wallet is not configured (see README)');
  const jwt = signJwt({
    iss: config.google.serviceAccount.client_email,
    aud: 'google',
    typ: 'savetowallet',
    origins: [config.baseUrl],
    payload: {
      loyaltyClasses: [loyaltyClass(merchant, content.proximityMessage)],
      loyaltyObjects: [loyaltyObject(card, merchant, content)],
    },
  });
  return `https://pay.google.com/gp/v/save/${jwt}`;
}

// ---- REST updates -------------------------------------------------------
let cachedToken = { value: null, exp: 0 };
async function accessToken() {
  if (cachedToken.value && Date.now() / 1000 < cachedToken.exp - 60) return cachedToken.value;
  const sa = config.google.serviceAccount;
  const iat = Math.floor(Date.now() / 1000);
  const assertion = signJwt({
    iss: sa.client_email, scope: 'https://www.googleapis.com/auth/wallet_object.issuer',
    aud: 'https://oauth2.googleapis.com/token', iat, exp: iat + 3600,
  });
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  if (!res.ok) throw new Error(`Google token error ${res.status}: ${await res.text()}`);
  const j = await res.json();
  cachedToken = { value: j.access_token, exp: iat + j.expires_in };
  return j.access_token;
}

const API = 'https://walletobjects.googleapis.com/walletobjects/v1';
async function call(method, path, body) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { authorization: `Bearer ${await accessToken()}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 404) return null; // object not saved to Google Wallet yet
  if (!res.ok) throw new Error(`Google Wallet ${method} ${path} -> ${res.status}: ${await res.text()}`);
  return res.json();
}

/** Push new stamp count; `notify` adds a message that triggers a phone notification (Google rate-limits these). */
export async function updateObject(card, merchant, content, notify) {
  if (!config.googleEnabled) return;
  const id = encodeURIComponent(objectId(card));
  const patched = await call('PATCH', `/loyaltyObject/${id}`, loyaltyObject(card, merchant, content));
  if (patched && notify) {
    await call('POST', `/loyaltyObject/${id}/addMessage`, {
      message: { header: merchant.name, body: notify, id: `m${Date.now()}`, messageType: 'TEXT_AND_NOTIFY' },
    });
  }
}

export async function updateClass(merchant, proximityMessage) {
  if (!config.googleEnabled) return;
  await call('PATCH', `/loyaltyClass/${encodeURIComponent(classId(merchant))}`, loyaltyClass(merchant, proximityMessage));
}
