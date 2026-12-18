import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Tiny .env loader (no dependency). Real env vars win over .env. Vercel injects env vars itself.
const envFile = resolve('.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const env = process.env;

/**
 * A certificate or key can be given three ways, so it works on Vercel (no files) and locally:
 *   - the PEM/JSON text itself (newlines may be written as \n),
 *   - the same text base64-encoded (easiest to paste into Vercel),
 *   - a path to a file.
 */
export function secretValue(v) {
  if (!v) return null;
  const s = String(v).trim();
  if (s.startsWith('-----BEGIN') || s.startsWith('{')) return Buffer.from(s.replace(/\\n/g, '\n'));
  if (existsSync(s)) return readFileSync(s);
  if (/^[A-Za-z0-9+/=\s]+$/.test(s) && s.length > 40) {
    const decoded = Buffer.from(s, 'base64');
    const head = decoded.toString('utf8', 0, 20).trimStart();
    if (head.startsWith('-----BEGIN') || head.startsWith('{')) return decoded;
  }
  return null;
}

const baseUrl = (
  env.BASE_URL
  || (env.VERCEL_PROJECT_PRODUCTION_URL && `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`)
  || (env.VERCEL_URL && `https://${env.VERCEL_URL}`)
  || `http://localhost:${env.PORT || 3000}`
).replace(/\/$/, '');

export const config = {
  port: Number(env.PORT || 3000),
  // Public HTTPS URL of this server. Apple Wallet REQUIRES https for webServiceURL.
  baseUrl,
  brandName: env.BRAND_NAME || 'Qorb',
  // Supabase Postgres. On Vercel use the "Transaction pooler" connection string (port 6543).
  databaseUrl: env.DATABASE_URL || env.POSTGRES_URL || '',
  // Shared secret for /api/cron/tick (Supabase pg_cron or Vercel Cron sends it as a Bearer token).
  cronSecret: env.CRON_SECRET || '',

  apple: {
    passTypeId: env.APPLE_PASS_TYPE_ID || '',      // e.g. pass.com.yourco.qorb
    teamId: env.APPLE_TEAM_ID || '',
    signerCert: secretValue(env.APPLE_SIGNER_CERT),
    signerKey: secretValue(env.APPLE_SIGNER_KEY),
    signerKeyPassphrase: env.APPLE_SIGNER_KEY_PASSPHRASE || undefined,
    wwdr: secretValue(env.APPLE_WWDR_CERT),
    apnsHost: env.APNS_HOST || 'api.push.apple.com',
  },

  google: {
    issuerId: env.GOOGLE_ISSUER_ID || '',
    serviceAccount: (() => {
      const raw = secretValue(env.GOOGLE_SERVICE_ACCOUNT_JSON || env.GOOGLE_SERVICE_ACCOUNT_FILE);
      return raw ? JSON.parse(raw.toString('utf8')) : null;
    })(),
  },

  // Clerk: shop owners sign in. Without these keys the dashboard falls back to a secret link.
  clerk: {
    publishableKey: env.CLERK_PUBLISHABLE_KEY || '',
    secretKey: env.CLERK_SECRET_KEY || '',
    jwtKey: env.CLERK_JWT_KEY ? env.CLERK_JWT_KEY.replace(/\\n/g, '\n') : '',
  },

  // Supabase Realtime: live updates on the web card. Without it the card page polls.
  supabase: {
    url: (env.SUPABASE_URL || '').replace(/\/$/, ''),
    anonKey: env.SUPABASE_ANON_KEY || '',
    serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY || '',
  },

  // Resend: welcome email to new shop owners.
  resend: {
    apiKey: env.RESEND_API_KEY || '',
    from: env.EMAIL_FROM || '',          // e.g. "Qorb <hello@yourdomain.com>" (domain verified in Resend)
    apiBase: (env.RESEND_API_BASE || 'https://api.resend.com').replace(/\/$/, ''),
  },

  // Freemius: sells the monthly plan as merchant of record (taxes, invoices, card payments).
  freemius: {
    productId: env.FREEMIUS_PRODUCT_ID || '',
    apiKey: env.FREEMIUS_API_KEY || '',
    secretKey: env.FREEMIUS_SECRET_KEY || '',
    publicKey: env.FREEMIUS_PUBLIC_KEY || '',
    planId: env.FREEMIUS_PLAN_ID || '',            // optional: open checkout on this plan
    sandbox: env.FREEMIUS_SANDBOX === 'true',     // test payments, no real money
  },
};

config.appleEnabled = Boolean(
  config.apple.passTypeId && config.apple.teamId &&
  config.apple.signerCert && config.apple.signerKey && config.apple.wwdr,
);
config.googleEnabled = Boolean(config.google.issuerId && config.google.serviceAccount);
// Apple refuses http:// web service URLs, so only advertise updates over https.
config.appleUpdatesEnabled = config.appleEnabled && config.baseUrl.startsWith('https://');
config.clerkEnabled = Boolean(config.clerk.publishableKey && (config.clerk.secretKey || config.clerk.jwtKey));
config.realtimeEnabled = Boolean(config.supabase.url && config.supabase.anonKey && config.supabase.serviceRoleKey);
config.emailEnabled = Boolean(config.resend.apiKey && config.resend.from);
config.billingEnabled = Boolean(
  config.freemius.productId && config.freemius.apiKey && config.freemius.secretKey && config.freemius.publicKey && config.clerkEnabled,
);
