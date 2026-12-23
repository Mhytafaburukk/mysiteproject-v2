// src/features/videocall/utils/voiceConstants.js - Voice Call CEFR Constants, Greetings & Helper Phrases
export const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'];

export const CEFR_SPEECH_RATES = {
  A1: 0.86,
  A2: 0.91,
  B1: 0.95,
  B2: 0.98,
  C1: 1.0,
};

export const FREE_TALK_GREETINGS = {
  en: "Hey! Great to hear from you. Pick any topic you feel like—how's your day going so far?",
  de: 'Hallo! Schön von dir zu hören. Worüber möchtest du heute sprechen? Wie läuft dein Tag bisher?',
  es: '¡Hola! Qué alegría hablar contigo. Elige el tema que quieras—¿cómo va tu día hasta ahora?',
  fr: 'Salut ! Ravi de te parler. Choisis le sujet que tu veux — comment se passe ta journée jusqu’ici ?',
  it: 'Ciao! Che piacere sentirti. Scegli l’argomento che preferisci—come sta andando la tua giornata?',
  ru: 'Привет! Рад тебя слышать. Выбирай любую тему — как проходит твой день сегодня?',
  tr: 'Selam! Seni duyduğuma çok sevindim. İstediğin konudan başlayabiliriz—bugünün nasıl geçiyor?',
};

export const FREE_TALK_HELPERS = {
  en: {
    A1: ['How is your day?', 'I like music and movies.', 'Can you speak slowly?', 'What do you like doing?'],
    A2: ['How was your weekend?', 'I recently watched a great film.', 'What does that mean?', 'Could you repeat that please?'],
    B1: ["What have you been up to lately?", "If I'm honest, I loved that idea.", 'How do native speakers say this?', 'Let me explain what I mean.'],
    B2: ["That brings up an interesting point.", "Have you ever experienced something similar?", "How would you phrase that more naturally?", "Let's look at it from another angle."],
    C1: ["I'm curious about your take on that.", "To play devil's advocate for a moment...", "That's a nuanced topic worth unpacking.", "How would you idiomatically express that?"],
  },
  de: ['Wie geht es dir heute?', 'Kannst du das langsamer sagen?', 'Ich interessiere mich für Reisen.', 'Was denkst du darüber?'],
  es: ['¿Cómo va tu día?', '¿Puedes hablar más despacio?', 'Me encanta viajar y aprender idiomas.', '¿Qué opinas tú de eso?'],
  fr: ['Comment se passe ta journée ?', 'Tu peux parler plus lentement ?', 'J’adore voyager et découvrir des cultures.', 'Qu’est-ce que tu en penses ?'],
  it: ['Come va la tua giornata?', 'Puoi parlare più lentamente?', 'Mi piace molto viaggiare e leggere.', 'Tu cosa ne pensi?'],
  ru: ['Как проходит твой день?', 'Можешь говорить чуть медленнее?', 'Мне нравится путешествовать и смотреть фильмы.', 'Что ты об этом думаешь?'],
  tr: ['Bugünün nasıl geçiyor?', 'Biraz daha yavaş konuşabilir misin?', 'Seyahat etmeyi ve yeni yerler görmeyi seviyorum.', 'Sen bu konuda ne düşünüyorsun?'],
};

export const UNIVERSAL_HELPER_PHRASES = [
  'Could you say that again slowly?',
  'Actually, I wanted to mention something else.',
  'What options do you suggest?',
];
