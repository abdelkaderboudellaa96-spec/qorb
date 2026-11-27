// Text that appears on the Wallet pass and in notifications, per shop language.
const T = {
  ar: {
    left: (n) => (n === 1 ? 'باقي ختم واحد!' : n === 2 ? 'باقي ختمين' : `باقي ${n} أختام`),
    ready: (r) => `🎉 مكافأتك جاهزة: ${r}`,
    enjoy: (r) => `بالهناء: ${r}`,
    stamps: 'الأختام', rewards: 'المكافآت', reward: 'المكافأة', next: 'التالي',
    news: 'جديدنا', code: 'رمز البطاقة', welcome: 'أهلاً بك!', card: 'بطاقة الولاء',
  },
  fr: {
    left: (n) => (n === 1 ? 'Plus qu’un tampon !' : `Encore ${n} tampons`),
    ready: (r) => `🎉 Votre récompense est prête : ${r}`,
    enjoy: (r) => `Bonne dégustation : ${r}`,
    stamps: 'TAMPONS', rewards: 'RÉCOMPENSES', reward: 'RÉCOMPENSE', next: 'PROCHAIN',
    news: 'Nouveautés', code: 'Code carte', welcome: 'Bienvenue !', card: 'Carte de fidélité',
  },
  en: {
    left: (n) => (n === 1 ? 'One more stamp!' : `${n} stamps to go`),
    ready: (r) => `🎉 Your reward is ready: ${r}`,
    enjoy: (r) => `Enjoy your ${r}!`,
    stamps: 'STAMPS', rewards: 'REWARDS', reward: 'REWARD', next: 'NEXT',
    news: 'News', code: 'Card code', welcome: 'Welcome!', card: 'Loyalty card',
  },
};
export const LANGS = Object.keys(T);

/** Starter time slots for a new shop, in its language. */
export const DEFAULT_SLOTS = {
  en: {
    default: (name) => `${name} is just around the corner ☕`,
    slots: [
      { label: 'Morning', start_time: '07:00', end_time: '11:00', message: 'Morning! Your coffee can be ready in 2 minutes ☕' },
      { label: 'Afternoon', start_time: '13:00', end_time: '17:00', message: 'Afternoon slump? Iced latte is on us… almost 🧊' },
      { label: 'Evening', start_time: '18:00', end_time: '21:00', message: 'Winding down? Decaf and a pastry are waiting 🥐' },
    ],
  },
  fr: {
    default: (name) => `${name} est juste à côté ☕`,
    slots: [
      { label: 'Matin', start_time: '07:00', end_time: '11:00', message: 'Bonjour ! Votre café est prêt en 2 minutes ☕' },
      { label: 'Après-midi', start_time: '13:00', end_time: '17:00', message: 'Il fait chaud ? Nos boissons glacées vous attendent 🧊' },
      { label: 'Soir', start_time: '18:00', end_time: '21:00', message: 'Une pause en fin de journée ? On vous attend 🥐' },
    ],
  },
  ar: {
    default: (name) => `${name} على بعد خطوات ☕`,
    slots: [
      { label: 'الصباح', start_time: '07:00', end_time: '11:00', message: 'صباحك قهوة، كوبك جاهز في دقيقتين ☕' },
      { label: 'الحر', start_time: '13:00', end_time: '17:00', message: 'الجو حر؟ عندنا بارد يرد الروح 🧊' },
      { label: 'السهرة', start_time: '21:00', end_time: '02:00', message: 'سهرتكم عندنا؟ فنجانين لاثنين 🌙' },
    ],
  },
};

/** US / Canada / UK / Australia shops default to English, Europe to French, the rest to Arabic. */
export function guessLang(timezone = '') {
  if (/^(America|US|Canada|Pacific|Australia)\//.test(timezone) || timezone === 'Europe/London') return 'en';
  if (/^Europe\//.test(timezone)) return 'fr';
  return 'ar';
}
export const t = (merchant) => T[merchant.lang] || T.ar;

/** The status line shown on the card; Wallet notifies with it whenever it changes. */
export function statusLine(card, merchant) {
  const s = t(merchant);
  return card.rewards_available > 0 ? s.ready(merchant.reward_text) : s.left(merchant.stamps_required - card.stamps);
}
