// Customer-facing page text. The shop's language (merchant.lang) picks the set.
const S = {
  en: {
    loyaltyCard: 'Loyalty card', reward: 'Reward', rewards: 'Rewards',
    joinTitle: 'Get your free card',
    joinBody: 'No app, no sign-up. The card lives in your phone wallet and collects a stamp every visit.',
    joinBtn: 'Get my card',
    cardHelp: 'Bookmark this page or add the card to your wallet. Show the code at the register every visit.',
    nearNow: 'Near the shop right now:',
    addApple: 'Add to Apple Wallet', addGoogle: 'Add to Google Wallet', qrAlt: 'Card code',
    posterScan: 'Scan for your loyalty card',
    posterRule: (n, r) => `Every ${n} visits = ${r}`,
    posterNote: 'No app needed · Works with iPhone and Android',
    print: 'Print',
  },
  fr: {
    loyaltyCard: 'Carte de fidélité', reward: 'Récompense', rewards: 'Récompenses',
    joinTitle: 'Votre carte gratuite',
    joinBody: 'Sans application, sans inscription. La carte se range dans le portefeuille de votre téléphone et reçoit un tampon à chaque visite.',
    joinBtn: 'Je veux ma carte',
    cardHelp: 'Gardez cette page ou ajoutez la carte à votre portefeuille. Montrez le code en caisse à chaque visite.',
    nearNow: 'Près de la boutique en ce moment :',
    addApple: 'Ajouter à Apple Wallet', addGoogle: 'Ajouter à Google Wallet', qrAlt: 'Code de la carte',
    posterScan: 'Scannez pour votre carte de fidélité',
    posterRule: (n, r) => `${n} visites = ${r}`,
    posterNote: 'Sans application · iPhone et Android',
    print: 'Imprimer',
  },
  ar: {
    loyaltyCard: 'بطاقة الولاء', reward: 'المكافأة', rewards: 'مكافآت',
    joinTitle: 'احصل على بطاقتك مجاناً',
    joinBody: 'بدون تطبيق وبدون تسجيل. تُحفظ البطاقة في محفظة هاتفك وتجمع ختماً مع كل زيارة.',
    joinBtn: 'أريد بطاقتي',
    cardHelp: 'احفظ هذه الصفحة أو أضف البطاقة إلى المحفظة. أظهر الرمز للكاشير في كل زيارة.',
    nearNow: 'الآن قرب المحل:',
    addApple: 'إضافة إلى Apple Wallet', addGoogle: 'إضافة إلى Google Wallet', qrAlt: 'رمز البطاقة',
    posterScan: 'امسح واحصل على بطاقة الولاء',
    posterRule: (n, r) => `كل ${n} زيارات = ${r}`,
    posterNote: 'بدون تطبيق · iPhone و Android',
    print: 'طباعة',
  },
};

/** Pick the text set, set <html lang/dir>, and fill every [data-t] element. */
export function applyLang(lang) {
  const s = S[lang] || S.en;
  document.documentElement.lang = S[lang] ? lang : 'en';
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  for (const el of document.querySelectorAll('[data-t]')) {
    const v = s[el.dataset.t];
    if (typeof v === 'string') el.textContent = v;
  }
  return s;
}
