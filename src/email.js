// Transactional email through Resend's HTTP API (no SDK needed).
import { config } from './config.js';
import { esc } from './html.js';

export async function sendEmail({ to, subject, html, text }) {
  if (!config.emailEnabled || !to) return false;
  const res = await fetch(`${config.resend.apiBase}/emails`, {
    method: 'POST',
    headers: { authorization: `Bearer ${config.resend.apiKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: config.resend.from, to: [to], subject, html, text }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
  return true;
}

/** Sent once when an owner creates a shop: the three links they need and the cashier PIN. */
export function welcomeEmail(merchant) {
  const b = config.baseUrl;
  const links = {
    dashboard: `${b}/admin/${merchant.slug}`,
    poster: `${b}/poster/${merchant.slug}`,
    cashier: `${b}/staff/${merchant.slug}`,
  };
  const subject = `${merchant.name} is live on ${config.brandName}`;
  const text = [
    `Your loyalty card for ${merchant.name} is ready.`,
    '',
    `1. Print the counter poster: ${links.poster}`,
    `2. Open the cashier scanner on the counter tablet or phone: ${links.cashier}`,
    `   Cashier PIN: ${merchant.staff_pin}`,
    `3. Set your address, logo and time-of-day messages: ${links.dashboard}`,
    '',
    `Reply to this email if anything is unclear.`,
  ].join('\n');
  const html = `<div style="font-family:system-ui,sans-serif;font-size:16px;line-height:1.5;color:#1b130e">
<p>Your loyalty card for <b>${esc(merchant.name)}</b> is ready.</p>
<ol>
<li><a href="${esc(links.poster)}">Print the counter poster</a> so customers can scan and join.</li>
<li>Open the <a href="${esc(links.cashier)}">cashier scanner</a> on the counter tablet or phone. Cashier PIN: <b>${esc(merchant.staff_pin)}</b></li>
<li>Add your address, logo and time-of-day messages in your <a href="${esc(links.dashboard)}">dashboard</a>.</li>
</ol>
<p>Reply to this email if anything is unclear.</p></div>`;
  return { subject, html, text };
}
