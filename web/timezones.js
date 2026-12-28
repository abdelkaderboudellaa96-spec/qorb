// Timezones offered in the forms, US first (the launch market).
export const TIMEZONES = [
  ['America/New_York', 'US Eastern (New York, New Jersey, Boston, Miami)'],
  ['America/Chicago', 'US Central (Chicago, Houston, Dallas)'],
  ['America/Denver', 'US Mountain (Denver)'],
  ['America/Phoenix', 'US Arizona (Phoenix)'],
  ['America/Los_Angeles', 'US Pacific (Los Angeles, San Francisco, Seattle)'],
  ['America/Toronto', 'Canada Eastern (Toronto, Montréal)'],
  ['Europe/London', 'United Kingdom (London)'],
  ['Europe/Paris', 'France (Paris)'],
  ['Europe/Brussels', 'Belgium (Brussels)'],
  ['Africa/Algiers', 'Algeria'],
  ['Africa/Casablanca', 'Morocco'],
  ['Africa/Tunis', 'Tunisia'],
  ['Africa/Cairo', 'Egypt'],
  ['Asia/Riyadh', 'Saudi Arabia'],
  ['Asia/Dubai', 'United Arab Emirates'],
  ['Asia/Kuwait', 'Kuwait'],
  ['Asia/Qatar', 'Qatar'],
];

/** Fill a <select>; keeps an unlisted current value selectable. */
export function fillTimezones(select, current) {
  const list = TIMEZONES.some(([z]) => z === current) || !current ? TIMEZONES : [[current, current], ...TIMEZONES];
  select.innerHTML = list.map(([z, label]) => `<option value="${z}">${label}</option>`).join('');
  if (current) select.value = current;
}

/** Same rule as the server: US/UK English, Europe French, else Arabic. */
export function guessLang(tz) {
  if (/^(America|Canada|Pacific|Australia)\//.test(tz) || tz === 'Europe/London') return 'en';
  if (/^Europe\//.test(tz)) return 'fr';
  return 'ar';
}
