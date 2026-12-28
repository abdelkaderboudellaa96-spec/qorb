// Creates demo shops so you can click around right away: `npm run seed`
// Corner Grind Coffee (Brooklyn, English) is the one to show US prospects.
// With Clerk on, set SEED_OWNER_USER_ID to your Clerk user id (Clerk dashboard > Users) so the
// demo shops show up in your /dashboard.
import { config } from './config.js';
import { sql, migrate } from './db.js';
import { createMerchant, createCard, getMerchantBySlug } from './store.js';

const demos = [
  {
    name: 'Corner Grind Coffee', slug: 'corner-grind', lat: 40.7178, lng: -73.9577,
    timezone: 'America/New_York', lang: 'en', reward_text: 'Free coffee', stamps_required: 8,
    color: '#2d4a3e', staff_pin: '1234',
  },
  {
    name: 'Café El Houma', slug: 'cafe-el-houma', lat: 36.7538, lng: 3.0588,
    timezone: 'Africa/Algiers', lang: 'ar', reward_text: 'قهوة مجانية', stamps_required: 10,
    color: '#3b2416', staff_pin: '1234',
  },
];

await migrate();
const owner = process.env.SEED_OWNER_USER_ID ? { userId: process.env.SEED_OWNER_USER_ID } : null;
for (const d of demos) {
  const m = (await getMerchantBySlug(d.slug)) || (await createMerchant(d, owner));
  const card = await createCard(m.id);
  console.log(`\n${m.name}`);
  console.log(`  Dashboard: ${config.baseUrl}/admin/${config.clerkEnabled ? m.slug : m.admin_token}`);
  console.log(`  Join page: ${config.baseUrl}/join/${m.slug}`);
  console.log(`  Cashier:   ${config.baseUrl}/staff/${m.slug}   (PIN ${m.staff_pin})`);
  console.log(`  Demo card: ${config.baseUrl}/c/${card.serial}   (code ${card.short_code})`);
}
await sql.end();
