# Qorb · قُرب

Loyalty cards that live in the customer's **Apple Wallet / Google Wallet** — no app to install.
Each shop sets **time slots** (morning / afternoon / night), and the card shows a different
message on the lock screen when the customer is near the shop at that time of day.

## Run it

Needs Node.js 22.5 or newer.

```powershell
npm install
npm run seed     # creates a demo café and prints its links
npm start        # http://localhost:3000
npm test
```

With no configuration it runs in **web-card mode**: customers get a card page with a QR code
that updates live when the cashier stamps it. Apple/Google Wallet buttons appear once you
add their credentials (below).

## Pages

| URL | Who | What |
|---|---|---|
| `/` | Prospect | Sales landing page (link this from cold emails). Price is set in `public/landing.html`. |
| `/privacy` | Everyone | What Qorb stores, who handles it, and how to have it deleted. Update it when stored data changes. |
| `/start` | Shop owner | Create a shop (US timezones first; language follows the timezone) |
| `/admin/<secret>` | Shop owner | Settings, address lookup, logo, time-slot messages, broadcast, stats. **The link is the password.** |
| `/poster/<slug>` | Shop owner | Printable counter poster with the join QR |
| `/join/<slug>` | Customer | Get a card (English, French or Arabic, following the shop) |
| `/c/<serial>` | Customer | The card + "Add to Wallet" buttons |
| `/staff/<slug>` | Cashier | PIN login, scan QR or type code, +1 stamp, give reward |

## How it works

```
Cashier scans QR ──► POST /api/staff/:slug/stamp ──► card.updated_at++ ──┬─► APNs empty push ─► iPhone asks
                                                                         │   /apple/v1/... for the new pass
                                                                         │   → notification from changeMessage
                                                                         ├─► Google Wallet REST PATCH + message
                                                                         └─► Server-Sent Events → web card

Scheduler (every minute) ─► which slot is active in the shop's timezone? ─► changed? ─► bump all cards
                            → Wallet downloads the pass with the new locations[].relevantText
```

- `src/slots.js`: time-slot logic, including slots that cross midnight (21:00 → 02:00).
- `src/apple.js`: builds the signed `.pkpass` (store card, QR, location + `relevantText`).
- `src/server.js` (`/apple/v1/...`): Apple's pass web service (register, list updated, fetch, unregister, log).
- `src/notify.js`: APNs over HTTP/2 with the pass certificate, Google updates, and live web updates.
- `src/google.js`: "Save to Google Wallet" JWT links and REST updates, using `node:crypto` only.
- `src/i18n.js`: card/notification text in Arabic, French and English (set per shop).
- Database: SQLite through Node's built-in `node:sqlite` (`data/qorb.db`).

## Deploying (HTTPS)

Apple Wallet only updates passes from an `https://` address, so Qorb has to run online.
A `Dockerfile` and a Render blueprint (`render.yaml`) are included:

1. Push this folder to a private GitHub repository.
2. On [Render](https://render.com): **New → Blueprint**, then pick the repository. This uses the Starter plan (about $7/month) because the database needs a persistent disk.
3. Fill in `BASE_URL` (your Render URL, or a custom domain like `https://app.yourdomain.com`) and the Apple/Google IDs.
4. Add the certificate files under **Secret Files** with the names `signerCert.pem`, `signerKey.pem`, `wwdr.pem` and `google-service-account.json`.
5. Open `https://<your address>/healthz`. It should say which wallets are on.

Any host that runs Docker with a persistent volume at `/data` works the same way (Fly.io, Railway, a VPS).

## Turning on Apple Wallet

1. Apple Developer account → Certificates, IDs & Profiles → **Identifiers → Pass Type IDs** → create `pass.com.yourco.qorb`.
2. Create a **Pass Type ID certificate** for it, download the `.cer`, import it into Keychain (Mac), export as `.p12`.
3. Convert to PEM:
   ```bash
   openssl pkcs12 -in pass.p12 -clcerts -nokeys -out certs/signerCert.pem -legacy
   openssl pkcs12 -in pass.p12 -nocerts -out certs/signerKey.pem -legacy
   ```
4. Download Apple's **WWDR G4** certificate and convert it: `openssl x509 -inform der -in AppleWWDRCAG4.cer -out certs/wwdr.pem`.
5. Copy `.env.example` to `.env` and fill in the `APPLE_*` values.
6. Deploy behind **HTTPS** and set `BASE_URL` to that address. Without HTTPS, passes still install but never update.

## Turning on Google Wallet

1. Google Pay & Wallet Console → get an **Issuer ID**.
2. Google Cloud → enable the **Google Wallet API** → create a service account → download its JSON key.
3. In the Wallet Console, give that service account access to your issuer.
4. Set `GOOGLE_ISSUER_ID` and `GOOGLE_SERVICE_ACCOUNT_FILE` in `.env`.

New Google classes start as `UNDER_REVIEW` (demo mode) until Google approves your issuer for production.

## Things to know before you sell it

- **iOS location behavior varies by version.** Test the lock-screen proximity message on the iOS versions your customers use. Apple has changed how and when location-relevant passes appear.
- **Google Wallet** decides when to show nearby notifications and does not use custom text per slot the way Apple does. The current slot message is shown on the card instead. Google also limits how many notifying messages you can send per day.
- **Broadcasts** notify every card holder. Encourage shops to use them rarely, or customers will delete the card.
- **Security for an MVP:** the dashboard is protected by a secret link and the cashier by a PIN (locked for 10 minutes after 8 wrong tries). Add real accounts before scaling.
- `npm audit` reports a `joi` advisory inside `passkit-generator`. It only validates pass data built by this server; watch for a library update.

## Next steps (not built yet)

- Owner accounts with a real login, multiple branches, subscription billing (e.g. Stripe)
- Logo resizing (today the uploaded PNG is used as-is; Wallet scales it)
- Weather-based messages, birthday rewards, referral cards
