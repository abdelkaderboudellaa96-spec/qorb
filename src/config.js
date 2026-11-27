import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Tiny .env loader (no dependency). Real env vars win over .env.
const envFile = resolve('.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const env = process.env;
const fileOrNull = (p) => (p && existsSync(p) ? readFileSync(p) : null);

export const config = {
  port: Number(env.PORT || 3000),
  // Public HTTPS URL of this server. Apple Wallet REQUIRES https for webServiceURL.
  // Render sets RENDER_EXTERNAL_URL automatically; BASE_URL wins (e.g. a custom domain).
  baseUrl: (env.BASE_URL || env.RENDER_EXTERNAL_URL || `http://localhost:${env.PORT || 3000}`).replace(/\/$/, ''),
  dbPath: env.DB_PATH || './data/qorb.db',
  brandName: env.BRAND_NAME || 'Qorb',

  apple: {
    passTypeId: env.APPLE_PASS_TYPE_ID || '',      // e.g. pass.com.yourco.qorb
    teamId: env.APPLE_TEAM_ID || '',
    // PEM files exported from your Pass Type ID certificate (see README)
    signerCert: fileOrNull(env.APPLE_SIGNER_CERT),
    signerKey: fileOrNull(env.APPLE_SIGNER_KEY),
    signerKeyPassphrase: env.APPLE_SIGNER_KEY_PASSPHRASE || undefined,
    wwdr: fileOrNull(env.APPLE_WWDR_CERT),
    apnsHost: env.APNS_HOST || 'api.push.apple.com',
  },

  google: {
    issuerId: env.GOOGLE_ISSUER_ID || '',
    // Service-account JSON key file path
    serviceAccount: (() => {
      const raw = fileOrNull(env.GOOGLE_SERVICE_ACCOUNT_FILE);
      return raw ? JSON.parse(raw.toString('utf8')) : null;
    })(),
  },
};

config.appleEnabled = Boolean(
  config.apple.passTypeId && config.apple.teamId &&
  config.apple.signerCert && config.apple.signerKey && config.apple.wwdr,
);
config.googleEnabled = Boolean(config.google.issuerId && config.google.serviceAccount);
// Apple refuses http:// web service URLs, so only advertise updates over https.
config.appleUpdatesEnabled = config.appleEnabled && config.baseUrl.startsWith('https://');
