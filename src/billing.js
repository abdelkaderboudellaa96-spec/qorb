// Monthly subscription through Freemius (merchant of record: it charges the card, handles sales tax/VAT
// and invoices, and pays Qorb out). Off until the FREEMIUS_* keys are set and Clerk is on.
//
// Flow for one shop:
//   1. Owner presses Subscribe on /admin/<slug> → we note which shop is checking out and send the
//      owner to Freemius's hosted checkout with their email filled in.
//   2. Freemius sends the owner back to /billing/return (set in the Freemius dashboard) with a
//      signed URL. The page posts it to /api/billing/confirm; we check the signature, load the
//      license from the Freemius API and link it to that shop.
//   3. Freemius webhooks (license.*) keep the license in sync: renewals, cancellations, expiry.
//      If the owner closed the tab before step 2, the webhook links the license by the owner's email.
import { Freemius } from '@freemius/sdk';
import { config } from './config.js';
import * as store from './store.js';

let client = null;
const fs = () => (client ??= new Freemius({
  productId: Number(config.freemius.productId),
  apiKey: config.freemius.apiKey,
  secretKey: config.freemius.secretKey,
  publicKey: config.freemius.publicKey,
}));

export const state = (merchant) =>
  store.billingState(merchant, { enabled: config.billingEnabled });

/** Hosted checkout link for a new subscription on this shop. */
export async function checkoutUrl(merchant, owner) {
  const checkout = await fs().checkout.create({
    user: { email: owner.email, name: owner.name || '' },
    isSandbox: config.freemius.sandbox,
    planId: config.freemius.planId || undefined,
    title: `Qorb · ${merchant.name}`,
  });
  checkout.setCancelButton(`${config.baseUrl}/admin/${merchant.slug}`);
  await store.markCheckoutStarted(merchant.id);
  return checkout.getLink();
}

/** Hosted checkout link that only updates the card on the shop's current subscription. */
export async function updateCardUrl(merchant, sub) {
  const checkout = await fs().checkout.create({ isSandbox: config.freemius.sandbox, licenseId: sub.fs_license_id });
  checkout.setCancelButton(`${config.baseUrl}/admin/${merchant.slug}`);
  return checkout.getLink();
}

/** Stop renewing. The shop keeps access until the end of the period already paid. */
export async function cancel(sub) {
  if (!sub.fs_subscription_id) throw new Error('This plan has no renewal to cancel');
  const done = await fs().api.subscription.cancel(sub.fs_subscription_id, 'Cancelled from the Qorb dashboard');
  if (!done) throw new Error('Freemius did not accept the cancellation. Please try again.');
  return refresh(sub.fs_license_id);
}

/** Reload a license from the Freemius API and store it. Returns the stored row, or null. */
export async function refresh(licenseId, merchantId = null) {
  const purchase = await fs().purchase.retrievePurchase(licenseId);
  if (!purchase) return null;
  return store.upsertSubscription(purchase, merchantId);
}

/**
 * The owner came back from checkout. `url` is the full address the browser landed on.
 * Returns the shop's slug, or throws if the signature is wrong.
 */
export async function confirmReturn(url, owner) {
  // The signature covers the public address, so check it against BASE_URL's host.
  const info = await fs().checkout.processRedirect(url, config.baseUrl);
  if (!info) throw Object.assign(new Error('This payment link could not be verified'), { status: 400 });
  const saved = await refresh(info.license_id);
  if (!saved) throw Object.assign(new Error('Freemius has no record of this purchase yet'), { status: 404 });
  let merchantId = saved.merchant_id;
  if (!merchantId) merchantId = await store.linkSubscription(saved.fs_license_id, { ownerUserId: owner.userId });
  const shop = merchantId ? await store.getMerchantById(merchantId) : null;
  if (!shop || shop.owner_user_id !== owner.userId) return null;
  return shop.slug;
}

const LICENSE_EVENTS = [
  'license.created', 'license.extended', 'license.shortened', 'license.updated',
  'license.cancelled', 'license.expired', 'license.plan.changed',
];

let listener = null;
function webhookListener() {
  if (listener) return listener;
  listener = fs().webhook.createListener({ onError: (e) => console.error('[freemius webhook]', e) });
  listener.on(LICENSE_EVENTS, async (event) => {
    const licenseId = event.objects?.license?.id ?? event.data?.license_id;
    if (!licenseId) return;
    const saved = await refresh(licenseId);
    if (saved && !saved.merchant_id) await store.linkSubscription(saved.fs_license_id, { email: saved.email });
  });
  listener.on('license.deleted', async (event) => {
    if (event.data?.license_id) await store.deleteSubscription(event.data.license_id);
  });
  return listener;
}

/** Verify the x-signature header against the raw body and apply the event. */
export function handleWebhook(rawBody, headers) {
  return webhookListener().process({ rawBody, headers });
}
