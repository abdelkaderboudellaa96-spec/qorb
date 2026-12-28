// Shop-owner sign-in with Clerk. The browser sends the Clerk session token as a Bearer token;
// we verify it here (networkless when CLERK_JWT_KEY is set, otherwise Clerk's JWKS is fetched once).
import { verifyToken, createClerkClient } from '@clerk/backend';
import { config } from './config.js';

let clerkClient = null;
const client = () => (clerkClient ??= createClerkClient({ secretKey: config.clerk.secretKey }));

/** Returns { userId, email } or null. */
export async function ownerFromRequest(req) {
  if (!config.clerkEnabled) return null;
  const bearer = String(req.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!bearer) return null;
  try {
    const claims = await verifyToken(bearer, {
      jwtKey: config.clerk.jwtKey || undefined,
      secretKey: config.clerk.secretKey || undefined,
      authorizedParties: [config.baseUrl],
    });
    return { userId: claims.sub, email: typeof claims.email === 'string' ? claims.email : null };
  } catch {
    return null;
  }
}

/** The owner's verified email: from the session token if the Clerk template adds it, else from Clerk's API. */
export async function ownerEmail(owner) {
  if (owner?.email) return owner.email;
  if (!owner?.userId || !config.clerk.secretKey) return null;
  try {
    const u = await client().users.getUser(owner.userId);
    return u.emailAddresses.find((e) => e.id === u.primaryEmailAddressId)?.emailAddress || null;
  } catch (e) {
    console.warn('[clerk] could not read the owner email:', e.message);
    return null;
  }
}

/** Express middleware: require a signed-in owner (Clerk mode). */
export async function requireOwner(req, res, next) {
  const owner = await ownerFromRequest(req);
  if (!owner) return res.status(401).json({ error: 'Please sign in' });
  req.owner = owner; next();
}
