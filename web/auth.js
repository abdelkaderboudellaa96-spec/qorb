// Shop-owner sign-in in the browser (Clerk). Only loaded on owner pages.
// When the server has no Clerk keys, everything here is a no-op and the secret-link dashboard is used.
let cfgPromise;
export const getConfig = () => (cfgPromise ??= fetch('/api/config').then((r) => r.json()));

let clerk = null;
const loadScript = (src, attrs = {}) => new Promise((resolve, reject) => {
  const s = document.createElement('script');
  s.src = src; s.async = true; s.crossOrigin = 'anonymous';
  for (const [k, v] of Object.entries(attrs)) s.setAttribute(k, v);
  s.onload = resolve; s.onerror = () => reject(new Error('Could not load sign-in. Check your connection.'));
  document.head.append(s);
});

/** Loads Clerk if the server uses it. Returns the Clerk instance, or null in secret-link mode. */
export async function initClerk() {
  if (clerk) return clerk;
  const { clerkPublishableKey: key } = await getConfig();
  if (!key) return null;
  // The publishable key encodes the Clerk "frontend API" host that serves clerk-js.
  const host = atob(key.split('_')[2]).replace(/\$$/, '');
  await loadScript(`https://${host}/npm/@clerk/clerk-js@6/dist/clerk.browser.js`, { 'data-clerk-publishable-key': key });
  await window.Clerk.load();
  clerk = window.Clerk;
  return clerk;
}

/** Sends the visitor to sign in (and back here afterwards) if they aren't signed in. */
export async function requireOwner() {
  const c = await initClerk();
  if (c && !c.user) {
    await c.redirectToSignIn({ signInForceRedirectUrl: location.href, signUpForceRedirectUrl: location.href });
    return new Promise(() => {}); // page is navigating away
  }
  return c;
}

/** Authorization header for API calls, when signed in. */
export async function authHeader() {
  if (!clerk?.session) return {};
  const token = await clerk.session.getToken();
  return token ? { authorization: `Bearer ${token}` } : {};
}

/** Small "My shops · account" bar for owner pages. */
export function mountAccountBar(c, el) {
  if (!c || !el) return;
  el.hidden = false;
  c.mountUserButton(el.querySelector('[data-user]'), { afterSignOutUrl: '/' });
}
