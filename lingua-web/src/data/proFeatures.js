// What Pro really opens on the web. Only add something here once it works. daily: limits stated by the server.
export function proFeatures(L, daily) {
  const none = null;
  const yes = L('Var', 'Yes');
  return [
    [L('Konuşma ve yazma', 'Speaking and writing'), [
      [L('Hazır yapay zekâ', 'Built-in AI'), L('Kendi API anahtarın olmadan senaryo, eğitmen ve mülakat pratiği.', 'Scenarios, tutor and interviews without your own API key.'), L('Toplam 4 mesaj', '4 messages in total'), daily ? L(`Günde ${daily.chat} istek, ${daily.whisper} ses kaydı`, `${daily.chat} requests and ${daily.whisper} recordings a day`) : L('Yüksek günlük sınır', 'High daily limit')],
      [L('Metin çevirisi', 'Text translation'), L('Senaryo, eğitmen, mülakat ve sohbetlerde mesajın tamamını çevir.', 'Translate whole messages in scenarios, tutor, interviews and chats.'), none, yes],
      [L('Kendi senaryon', 'Your own scenarios'), L('Kişiyi, yeri ve hedefi sen belirle.', 'You choose the person, the place and the goal.'), L('Hazır senaryolar', 'Ready-made scenarios'), L('Hazır ve kendi senaryoların', 'Ready-made and your own')],
      [L('Sohbette çeviri desteği', 'Translation support in chats'), L('Ana dilinde yaz, doğal İngilizcesini gönder.', 'Write in your language and send natural English.'), none, yes],
    ]],
    [L('Kelimeler', 'Words'), [
      [L('Kelime ve kalıp kaydetme', 'Saving words and phrases'), L('Metindeki bir kalıbı seçip anlamıyla kaydet.', 'Select a phrase in any text and save it with its meaning.'), L('Günde 5 kelime', '5 words a day'), L('Sınırsız', 'Unlimited')],
      [L('Konuya göre kelime paketi', 'Word packs by topic'), L('Yazdığın konu için hazırlanan kelimeler.', 'Words prepared for a topic you type in.'), none, yes],
      [L('Yeni örnek cümleler', 'Fresh example sentences'), L('Kelimeler için seviyene göre örnekler.', 'Examples for your words at your level.'), none, yes],
    ]],
    [L('Gelişim', 'Progress'), [
      [L('Seviye takibi', 'Level tracking'), L('Her çalışmadan sonra güncellenen puan ve seviye.', 'A score and level that update after each session.'), L('1 seviye testi', '1 level test'), L('Sürekli', 'Continuous')],
      [L('Günlük koç', 'Daily coach'), L('Hatalarına göre sorular, cümle yükseltici ve günün kalıpları.', 'Questions from your mistakes, a sentence upgrader and daily expressions.'), none, yes],
      [L('Ayrıntılı raporlar', 'Detailed reports'), L('Puanlar, tüm düzeltmeler ve konuşma dökümü.', 'Scores, every correction and the transcript.'), L('Özet', 'Summary'), L('Tümü', 'Everything')],
    ]],
    [L('Görünüm', 'Appearance'), [
      [L('Hareketli temalar', 'Animated themes'), 'Aurora Prism, Velvet Neon, Cyber Supernova', L('3 temel tema', '3 basic themes'), L('6 tema', '6 themes')],
    ]],
  ];
}
export const LEGAL = { terms: '/app/kullanim-sartlari.html', privacy: '/app/gizlilik.html', refund: '/app/iade.html' };
