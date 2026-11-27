// Creates demo shops so you can click around right away: `npm run seed`
// Corner Grind Coffee (Brooklyn, English) is the one to show US prospects.
import { config } from './config.js';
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

for (const d of demos) {
  const m = getMerchantBySlug(d.slug) || createMerchant(d);
  const card = createCard(m.id);
  console.log(`\n${m.name}`);
  console.log(`  Dashboard: ${config.baseUrl}/admin/${m.admin_token}`);
  console.log(`  Join page: ${config.baseUrl}/join/${m.slug}`);
  console.log(`  Cashier:   ${config.baseUrl}/staff/${m.slug}   (PIN ${m.staff_pin})`);
  console.log(`  Demo card: ${config.baseUrl}/c/${card.serial}   (code ${card.short_code})`);
}
