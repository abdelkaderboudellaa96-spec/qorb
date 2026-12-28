# Qorb · قُرب

Loyalty cards that live in the customer's **Apple Wallet / Google Wallet** — no app to install.
Each shop sets **time slots** (morning / afternoon / night), and the card shows a different
message on the lock screen when the customer is near the shop at that time of day.

## Stack

| Piece | Service | Free tier covers |
|---|---|---|
| Code | GitHub (private repo) | yes |
| Hosting | Vercel (`api/index.js` runs the Express app as one function) | Hobby plan |
| Database | Supabase Postgres (`db/schema.sql`) | 500 MB |
| Live card updates | Supabase Realtime broadcast, with polling as fallback | yes |
| Every-minute scheduler | Supabase `pg_cron` + `pg_net` calling `/api/cron/tick` | yes |
| Shop-owner sign-in | Clerk | 10,000 monthly users |
| Email | Resend (welcome email with the shop's links and PIN) | 3,000 / month |
| Payments | Freemius hosted checkout, merchant of record (off until keys are set) | a share of each sale |
| Domain | any registrar | about $1 / month |

No AI API is used: no feature needs one yet.

## Run it locally

Needs Node.js 22 and a Postgres database (a free Supabase project works, or a local Postgres).

```bash
npm install
cp .env.example .env      # set DATABASE_URL at least
npm run migrate           # creates the tables
npm run seed              # demo cafés, prints their links
npm run dev               # http://localhost:3000 (the scheduler runs in-process here)
TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5432/postgres npm test
```

The tests create and drop their own `qorb_test_*` databases on `TEST_DATABASE_URL`.

## Pages

| URL | Who | What |
|---|---|---|
| `/` | Prospect | Sales landing page. Price is set in `web/landing.html`. |
| `/start` | Shop owner | Create a shop (signs in with Clerk first when Clerk is on) |
| `/dashboard` | Shop owner | Their shops (Clerk mode) |
| `/admin/<slug>` | Shop owner | Settings, logo, time slots, broadcast, stats, billing. Clerk mode: owner only. Without Clerk the URL holds a secret token instead of the slug. |
| `/poster/<slug>` | Shop owner | Printable counter poster with the join QR |
| `/privacy` | Everyone | What Qorb stores, who handles it, and how to have it deleted. Update it when stored data changes. |
| `/join/<slug>` | Customer | Get a card (English, French or Arabic) |
| `/c/<serial>` | Customer | The card + "Add to Wallet" buttons |
| `/staff/<slug>` | Cashier | PIN login, scan or type code, +1 stamp, give reward |

## How it works

```
Cashier scans QR ─► POST /api/staff/:slug/stamp ─► cards.updated_at++ ─┬─► APNs push ─► iPhone fetches the new pass
                                                                       ├─► Google Wallet REST update
                                                                       └─► Supabase Realtime broadcast ─► web card

pg_cron (every minute) ─► GET /api/cron/tick ─► active slot changed? ─► bump the shop's cards ─► same three paths
```

- `src/store.js`: all database access (postgres.js). Stamps and redemptions are single atomic updates, so two tills can't double-count.
- `src/slots.js`: time-slot logic, including slots that cross midnight.
- `src/apple.js` and the `/apple/v1/...` routes: signed `.pkpass` and Apple's pass web service.
- `src/notify.js`: APNs, Google updates and Realtime broadcasts. On Vercel these run after the response via `waitUntil`.
- `src/auth.js`: Clerk session check. `src/billing.js`: Freemius subscriptions. `src/email.js`: Resend.
- Logos are stored in Postgres (no file storage needed). Certificates come from environment variables.
- Row Level Security is on for every table with no policies, so the public Supabase anon key can't read data; only the server's database connection can.

## Deploying on Vercel + Supabase

1. **Supabase:** new project → SQL Editor → run `db/schema.sql`. Copy the *Transaction pooler* connection string (port 6543) and the API keys.
2. **GitHub:** push this folder to a private repository.
3. **Vercel:** Add New → Project → import the repository. Framework preset: *Other*. Paste the variables from `.env.example`. Deploy.
4. **Domain:** add it in Vercel → Domains, then set `BASE_URL` to `https://yourdomain.com` and redeploy.
5. **Scheduler:** in Supabase SQL Editor, run `supabase/cron.sql` with your domain and `CRON_SECRET` filled in.
6. **Clerk:** create an application, copy the keys. Add your domain under Domains for production. Optional: Sessions → Customize session token → add `{"email": "{{user.primary_email_address}}"}` so the server can skip one API call.
7. **Resend:** verify your domain (DNS records), create an API key, set `EMAIL_FROM` on that domain.
8. Open `https://yourdomain.com/healthz`. It lists which parts are on.

`vercel.json` sends every request to the Express function; `public/` only holds `robots.txt`.

## Getting paid (Freemius)

Shop owners pay a monthly subscription through Freemius, which acts as merchant of record: it charges the café, handles sales tax and VAT and invoices, and pays you out. It accepts sellers based in Algeria. Open the Freemius account in your own name, with your real address; Freemius reviews new sellers, so approval is not guaranteed.

How it works in the app:

- There is no free trial: a new shop must subscribe before it can enrol customers or take stamps.
- The owner dashboard shows the plan state and a **Subscribe** button. It opens Freemius's hosted checkout with the owner's email filled in.
- After paying, Freemius sends the buyer to `https://yourdomain.com/billing/return`. That page checks Freemius's signature and links the subscription to the shop. The webhook does the same if the buyer never comes back.
- Freemius webhooks (`https://yourdomain.com/api/billing/webhook`, signature checked) keep renewals, cancellations, plan changes and expiry in the `subscriptions` table.
- Active subscribers get **Update card** and **Stop renewal** buttons.
- A shop without an active subscription (never paid, or its subscription ended) keeps any existing cards and rewards, but new customers can't join, the till can't stamp and broadcasts are off, until the owner subscribes.
- A shop whose `plan_status` is set to `free` in the database never has to pay (for test shops and partners).
- With no `FREEMIUS_*` keys set, billing is off and every shop has full access.

Freemius dashboard setup:

1. Create a **SaaS** product. Under **Plans**, add a plan with a monthly price of $59. Its ID is `FREEMIUS_PLAN_ID`.
2. **Settings → API & Keys → Usage examples**: copy the `.env` block (`FREEMIUS_PRODUCT_ID`, `FREEMIUS_API_KEY`, `FREEMIUS_SECRET_KEY`, `FREEMIUS_PUBLIC_KEY`).
3. **Plans → Customization**: turn on *Redirect Checkout to a custom URL* and enter `https://yourdomain.com/billing/return`. That page must not redirect on the server, or the signature check fails.
4. **Webhooks → Listeners → Add Webhook**: URL `https://yourdomain.com/api/billing/webhook`, with the `license.*` events (or all events).
5. **Plans → your plan → Trial**: set a 30-day trial and turn on *Require Credit Card or PayPal*. The landing page promises the first 30 days free, so this must be on before launch.
6. **Settings → Restrict Single Subscription Per User** is on by default. Turn it off if one owner may run several shops, since each shop has its own subscription.
7. Test with `FREEMIUS_SANDBOX=true` and card 4242 4242 4242 4242, then set it to `false`.

## Turning on Apple Wallet

1. Apple Developer account → Certificates, IDs & Profiles → **Identifiers → Pass Type IDs** → create `pass.com.yourco.qorb`.
2. Create a **Pass Type ID certificate** for it, download the `.cer`, import it into Keychain (Mac), export as `.p12`.
3. Convert to PEM:
   ```bash
   openssl pkcs12 -in pass.p12 -clcerts -nokeys -out signerCert.pem -legacy
   openssl pkcs12 -in pass.p12 -nocerts -out signerKey.pem -legacy
   ```
4. Download Apple's **WWDR G4** certificate and convert it: `openssl x509 -inform der -in AppleWWDRCAG4.cer -out wwdr.pem`.
5. Paste the three PEM files into `APPLE_SIGNER_CERT`, `APPLE_SIGNER_KEY`, `APPLE_WWDR_CERT` (or `base64 -w0 file.pem` each), plus `APPLE_PASS_TYPE_ID` and `APPLE_TEAM_ID`.
6. Passes only update from an `https://` `BASE_URL`, which Vercel gives you.

## Turning on Google Wallet

1. Google Pay & Wallet Console → get an **Issuer ID**.
2. Google Cloud → enable the **Google Wallet API** → create a service account → download its JSON key.
3. In the Wallet Console, give that service account access to your issuer.
4. Set `GOOGLE_ISSUER_ID` and paste the JSON key into `GOOGLE_SERVICE_ACCOUNT_JSON`.

New Google classes start as `UNDER_REVIEW` (demo mode) until Google approves your issuer for production.

## Things to know before you sell it

- **iOS location behavior varies by version.** Test the lock-screen proximity message on the iOS versions your customers use. Apple has changed how and when location-relevant passes appear.
- **Google Wallet** decides when to show nearby notifications and does not use custom text per slot the way Apple does. The current slot message is shown on the card instead. Google also limits how many notifying messages you can send per day.
- **Broadcasts** notify every card holder. Encourage shops to use them rarely, or customers will delete the card.
- **Security:** with Clerk on, each dashboard belongs to the owner who created it. The cashier uses a PIN (locked for 10 minutes after 8 wrong tries, stored in the database so it holds across serverless instances).

## Next steps (not built yet)

- Multiple branches per shop and staff accounts
- Logo resizing (today the uploaded PNG is used as-is; Wallet scales it)
- Weather-based messages, birthday rewards, referral cards

## Outreach

`outreach/` holds the Sellbird campaign files for emailing coffee shops. See `outreach/README.md`. They are not part of the app and are not deployed.
