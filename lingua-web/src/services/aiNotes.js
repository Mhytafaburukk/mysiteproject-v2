// The two short messages that every conversation screen shares.
const pick = (lang, tr, en) => (lang === 'tr' ? tr : en);

export const retryLabel = (lang) => pick(lang, 'Tekrar dene', 'Try again');
export const aiFailedText = (lang) => pick(lang, 'Yanıt alınamadı. Mesaj hakkın düşmedi.', 'No answer came back. This did not use up a message.');
export const supportText = (lang) => pick(lang,
  'Bunu tek başına taşımak zorunda değilsin. Tehlikedeysen genel acil numarayı hemen ara: Türkiye’de 112 (ambulans, polis, itfaiye), başka bir ülkedeysen oranın acil numarası. Güvendiğin birine de şimdi yaz ya da onu ara; yanında olsun.',
  'You do not have to carry this alone. If you are in danger, call the general emergency number now: 112 in Türkiye (ambulance, police, fire service), the local one in any other country. Call or text someone you trust as well, and ask them to be with you.');
// Run by ThroughLine; the International Association for Suicide Prevention links to it. Checked on 24 December 2026.
export const supportLink = (lang) => ({
  url: lang === 'tr' ? 'https://findahelpline.com/tr-TR' : 'https://findahelpline.com',
  before: pick(lang, 'Başka bir ülkedeysen oradaki destek hatları:', 'Support lines in other countries:'),
  label: 'findahelpline.com',
});
// A hard talk that ran out of free messages.
export const farewellText = (lang) => pick(lang,
  'Ücretsiz mesajların burada bitti. Anlattığın için teşekkür ederim; istersen sevdiğin birine de anlat.',
  'Your free messages end here. Thank you for telling me all this. If you like, tell somebody close to you about it, too.');
export const farewellMore = (lang) => pick(lang, 'Devam etme yolları', 'Ways to go on');
export const laterText = (lang, n) => pick(lang, `Yazdıkların için ${n} küçük dil önerim var. İstersen bak, istemezsen de olur.`, `I have ${n} small language ${n === 1 ? 'tip' : 'tips'} for what you wrote. Only if you like.`);
export const laterLabel = (lang) => pick(lang, 'Göster', 'Show');
