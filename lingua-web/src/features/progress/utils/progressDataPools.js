// src/features/progress/utils/progressDataPools.js - CEFR Daily Power Pack Static Pools
export function getDailyPowerPacksByCefr(isTr = true) {
  return {
    A1: [
      {
        idiom: 'have a good time',
        idiomTr: isTr ? 'iyi vakit geçirmek' : 'enjoy oneself',
        idiomEx: 'We always have a good time when we practice together.',
        basicWord: 'very nice',
        powerWord: 'lovely',
        powerWordTr: isTr ? 'çok hoş / sevimli' : 'very pleasant',
        powerWordEx: 'It was a lovely afternoon in the park.',
        grammarTitle: 'Past Simple: Regular & Irregular (A1 → A2)',
        grammarTip: isTr
          ? 'Dün olan olayları anlatırken fiilin 2. halini kullan: "go → went", "see → saw".'
          : 'Use the past form of verbs when talking about yesterday: "go → went".',
        grammarEx: 'Yesterday I went to the market and bought fresh fruit.',
      },
      {
        idiom: 'give me a hand',
        idiomTr: isTr ? 'bana yardım etmek' : 'help me',
        idiomEx: 'Could you give me a hand with these heavy bags?',
        basicWord: 'big',
        powerWord: 'huge',
        powerWordTr: isTr ? 'devasa / çok büyük' : 'very large',
        powerWordEx: 'They live in a huge house near the sea.',
        grammarTitle: 'Can / Could for Polite Requests (A1 → A2)',
        grammarTip: isTr
          ? 'Rica ederken "Could you..." kalıbı "Can you..." kalıbından daha naziktir.'
          : '"Could you..." sounds more polite than "Can you..." when asking for help.',
        grammarEx: 'Could you speak a little more slowly, please?',
      },
    ],
    A2: [
      {
        idiom: 'look forward to',
        idiomTr: isTr ? 'dört gözle beklemek' : 'be excited about something coming',
        idiomEx: 'I am really looking forward to meeting you next week.',
        basicWord: 'very happy',
        powerWord: 'delighted',
        powerWordTr: isTr ? 'çok memnun / sevinçli' : 'extremely pleased',
        powerWordEx: 'She was delighted with her exam results.',
        grammarTitle: 'Present Perfect: for / since (A2 → B1)',
        grammarTip: isTr
          ? 'Süre belirtirken "for" (for two years), başlangıç noktası belirtirken "since" (since 2023) kullan.'
          : 'Use "for" with a duration (for two years) and "since" with a starting point (since 2023).',
        grammarEx: 'I have lived in this city for three years.',
      },
      {
        idiom: 'get used to',
        idiomTr: isTr ? 'alışmak' : 'become comfortable with',
        idiomEx: 'You will soon get used to speaking English every day.',
        basicWord: 'very tired',
        powerWord: 'exhausted',
        powerWordTr: isTr ? 'bitkin / çok yorgun' : 'completely drained',
        powerWordEx: 'After the long flight, everyone felt exhausted.',
        grammarTitle: 'Comparing Things: much + comparative (A2 → B1)',
        grammarTip: isTr
          ? 'Karşılaştırmayı güçlendirmek için sıfattan önce "much" veya "a lot" ekleyebilirsin.'
          : 'Add "much" or "a lot" before a comparative to make the difference stronger.',
        grammarEx: 'Speaking daily is much easier than memorizing lists.',
      },
    ],
    B1: [
      {
        idiom: 'on the same page',
        idiomTr: isTr ? 'aynı fikirde / aynı noktada olmak' : 'in agreement / aligned',
        idiomEx: 'Before we start the project, let’s make sure we’re all on the same page.',
        basicWord: 'very important',
        powerWord: 'crucial',
        powerWordTr: isTr ? 'çok kritik / belirleyici' : 'extremely important',
        powerWordEx: 'Consistent daily practice is crucial for reaching B2 fluency.',
        grammarTitle: 'Although / Even though (B1 → B2)',
        grammarTip: isTr
          ? 'İki zıt fikri "but" yerine cümle başında "Even though" ile bağlayarak daha akıcı bir cümle kurabilirsin.'
          : 'Connect contrasting ideas by starting with "Even though" instead of repeating "but".',
        grammarEx: 'Even though I was tired, I finished my English practice.',
      },
      {
        idiom: 'in the long run',
        idiomTr: isTr ? 'uzun vadede' : 'over a long period',
        idiomEx: 'Learning new phrases every day really pays off in the long run.',
        basicWord: 'really good',
        powerWord: 'outstanding',
        powerWordTr: isTr ? 'olağanüstü / çok başarılı' : 'exceptionally good',
        powerWordEx: 'Her presentation was outstanding and impressed everyone.',
        grammarTitle: isTr ? 'Second Conditional (Hayali Durumlar)' : 'Second Conditional (Hypothetical)',
        grammarTip: isTr
          ? '"If + Past Simple, ... would + fiil" ile varsayım ve hayal cümlelerini doğal kurabilirsin.'
          : 'Use "If + past simple, ... would + verb" for imaginary or unlikely present situations.',
        grammarEx: 'If I had more free time, I would practice English for an hour every day.',
      },
    ],
    B2: [
      {
        idiom: 'weigh the pros and cons',
        idiomTr: isTr ? 'artı ve eksileri tartmak' : 'evaluate advantages and disadvantages',
        idiomEx: 'We need to weigh the pros and cons before signing the contract.',
        basicWord: 'very clear',
        powerWord: 'unambiguous',
        powerWordTr: isTr ? 'net / şüpheye yer bırakmayan' : 'completely clear and precise',
        powerWordEx: 'Her explanation was concise and unambiguous.',
        grammarTitle: 'Participle Clauses (B2 → C1)',
        grammarTip: isTr
          ? 'İki cümleyi "Having + V3" ile birleştirerek akademik ve akıcı C1 üslubu yakalayabilirsin.'
          : 'Combine two actions smoothly using "Having + past participle" for C1 fluency.',
        grammarEx: 'Having reviewed the data, the team proposed a new strategy.',
      },
      {
        idiom: 'bridge the gap',
        idiomTr: isTr ? 'aradaki farkı kapatmak' : 'connect two differences',
        idiomEx: 'Regular feedback helps bridge the gap between theory and practice.',
        basicWord: 'make worse',
        powerWord: 'exacerbate',
        powerWordTr: isTr ? 'daha da kötüleştirmek' : 'make a problem worse',
        powerWordEx: 'Ignoring small errors can exacerbate communication issues.',
        grammarTitle: 'Negative Inversion: Not only... (B2 → C1)',
        grammarTip: isTr
          ? 'Vurgu için cümleye "Not only did..." ile başlayıp yardımcı fiili öznenin önüne alabilirsin.'
          : 'Start with "Not only + auxiliary + subject" for strong formal emphasis.',
        grammarEx: 'Not only did she solve the issue, but she also prevented future delays.',
      },
    ],
    C1: [
      {
        idiom: 'read between the lines',
        idiomTr: isTr ? 'satır aralarını okumak / imayı anlamak' : 'understand the hidden meaning',
        idiomEx: 'In negotiations, it helps to read between the lines of what is left unsaid.',
        basicWord: 'big problem',
        powerWord: 'predicament',
        powerWordTr: isTr ? 'çıkması güç durum / açmaz' : 'a difficult, complex situation',
        powerWordEx: 'The unexpected delay placed the whole department in a predicament.',
        grammarTitle: 'Cleft Sentences & Subtle Emphasis (C1 → C2)',
        grammarTip: isTr
          ? '"What struck me most was..." yapısı ile konuşmanda odak noktasını ustaca öne çıkarabilirsin.'
          : 'Use "What + clause + be..." cleft structures to highlight key points naturally.',
        grammarEx: 'What makes a speaker truly persuasive is clarity under pressure.',
      },
      {
        idiom: 'a double-edged sword',
        idiomTr: isTr ? 'iki ucu keskin kılıç' : 'something with both benefits and risks',
        idiomEx: 'Rapid automation can be a double-edged sword for traditional industries.',
        basicWord: 'everywhere',
        powerWord: 'ubiquitous',
        powerWordTr: isTr ? 'her yerde bulunan / yaygın' : 'present everywhere at once',
        powerWordEx: 'Smartphones have become ubiquitous in modern workplaces.',
        grammarTitle: 'Formal Subjunctive & Conditional Inversion (C1 → C2)',
        grammarTip: isTr
          ? '"Had we known..." veya "Were they to..." gibi devrik şart yapıları üst düzey akıcılık kazandırır.'
          : 'Inverted conditionals like "Had we known..." or "Were they to..." elevate formal register.',
        grammarEx: 'Had we anticipated the surge in demand, we would have scaled earlier.',
      },
    ],
  };
}
