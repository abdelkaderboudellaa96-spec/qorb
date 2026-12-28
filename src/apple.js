// Apple Wallet (.pkpass) generation.
import { PKPass } from 'passkit-generator';
import { config } from './config.js';
import { iconPng } from './png.js';
import { currentMessage } from './slots.js';
import { t, statusLine } from './i18n.js';

const iconCache = new Map();
function images(color) {
  if (!iconCache.has(color)) {
    iconCache.set(color, {
      'icon.png': iconPng(29, color), 'icon@2x.png': iconPng(58, color), 'icon@3x.png': iconPng(87, color),
      'logo.png': iconPng(50, color), 'logo@2x.png': iconPng(100, color),
    });
  }
  return iconCache.get(color);
}

const lighten = (hex) => {
  // mix the brand color with white for readable labels
  const n = parseInt(hex.slice(1), 16);
  const mix = (c) => Math.round(c + (255 - c) * 0.55);
  return `rgb(${mix(n >> 16)}, ${mix((n >> 8) & 255)}, ${mix(n & 255)})`;
};
const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`; };

/**
 * Build the pass.json-equivalent fields; exported so the web card can show the same content.
 * `slots` is the merchant's time slots (callers load them once per request).
 */
export function passContent(card, merchant, slots, date = new Date()) {
  const { message } = currentMessage(merchant, slots, date);
  return {
    proximityMessage: message,
    stampsLabel: `${card.stamps} / ${merchant.stamps_required}`,
    statusLine: statusLine(card, merchant),
  };
}

/** `logo` is the shop's PNG (Buffer) or null. Returns the signed .pkpass as a Buffer. */
export function buildPkpass(card, merchant, slots, logo = null) {
  if (!config.appleEnabled) throw new Error('Apple Wallet is not configured (see README)');
  const c = passContent(card, merchant, slots);
  const props = {
    formatVersion: 1,
    serialNumber: card.serial,
    passTypeIdentifier: config.apple.passTypeId,
    teamIdentifier: config.apple.teamId,
    organizationName: merchant.name,
    description: `${merchant.name} · ${t(merchant).card}`,
    logoText: merchant.name,
    backgroundColor: rgb(merchant.color),
    foregroundColor: 'rgb(255, 255, 255)',
    labelColor: lighten(merchant.color),
    sharingProhibited: true,
  };
  if (config.appleUpdatesEnabled) {
    props.webServiceURL = `${config.baseUrl}/apple`;
    props.authenticationToken = card.auth_token;
  }

  const files = { ...images(merchant.color) };
  if (logo) {
    // Wallet scales the logo into its 160x50 pt slot; the same PNG serves 1x and 2x.
    const png = Buffer.from(logo);
    files['logo.png'] = png; files['logo@2x.png'] = png;
  }
  const pass = new PKPass(files, {
    wwdr: config.apple.wwdr, signerCert: config.apple.signerCert,
    signerKey: config.apple.signerKey, signerKeyPassphrase: config.apple.signerKeyPassphrase,
  }, props);
  pass.type = 'storeCard';

  const s = t(merchant);
  pass.headerFields.push({ key: 'rewards', label: s.rewards, value: card.rewards_available });
  pass.primaryFields.push({ key: 'stamps', label: s.stamps, value: c.stampsLabel });
  // changeMessage => Wallet shows a lock-screen notification whenever this value changes (each stamp).
  pass.secondaryFields.push({ key: 'status', label: s.next, value: c.statusLine, changeMessage: '%@' });
  pass.auxiliaryFields.push({ key: 'reward', label: s.reward, value: merchant.reward_text });
  pass.backFields.push(
    { key: 'news', label: s.news, value: merchant.broadcast || s.welcome, changeMessage: '%@' },
    { key: 'code', label: s.code, value: card.short_code },
    { key: 'powered', label: 'Powered by', value: config.brandName },
  );

  pass.setBarcodes({ message: card.short_code, format: 'PKBarcodeFormatQR', messageEncoding: 'iso-8859-1', altText: card.short_code });

  // The "magic": iOS surfaces the pass with this text when the phone is near the shop.
  // The scheduler swaps relevantText when the merchant's time slot changes.
  if (merchant.lat != null && merchant.lng != null) {
    pass.setLocations({ latitude: merchant.lat, longitude: merchant.lng, relevantText: c.proximityMessage });
  }
  return pass.getAsBuffer();
}
