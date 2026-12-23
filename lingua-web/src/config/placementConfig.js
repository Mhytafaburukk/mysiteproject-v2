// src/config/placementConfig.js - Adaptive Placement Exam Weights, Thresholds & Turkish Labels

export const PLACEMENT_SECTION_WEIGHTS = {
  grammarVocab: 0.30,
  reading: 0.15,
  listening: 0.20,
  writing: 0.20,
  speaking: 0.15,
};

export const ADAPTIVE_CONFIG = {
  startLevel: 'B1',
  levels: ['A2', 'B1', 'B2', 'C1'],
  minQuestionsPerDecidedLevel: 3,
  minAdaptiveQuestions: 10,
  maxAdaptiveQuestions: 16,
  recentWindowSize: 6,
  earlyStopConfidenceThreshold: 76,
  fastGuessMs: 1800,
  fastGuessPenaltyWeight: 0.45,
  dontKnowOptionValue: '__DONT_KNOW__',
  minCategoryAttemptsForWeakList: 2,
  levelUpPassThreshold: 60,
};

export const CEFR_THRESHOLDS = [
  { cefr: 'C1', minScore: 82, title: 'C1 • İleri Düzey Akıcılık', nextCefr: 'C2' },
  { cefr: 'B2', minScore: 66, title: 'B2 • Üst Orta Düzey', nextCefr: 'C1' },
  { cefr: 'B1', minScore: 48, title: 'B1 • Orta Düzey İletişim', nextCefr: 'B2' },
  { cefr: 'A2', minScore: 30, title: 'A2 • Temel İletişim', nextCefr: 'B1' },
  { cefr: 'A1', minScore: 0, title: 'A1 • Başlangıç Seviyesi', nextCefr: 'A2' },
];

export const SECTION_LABELS_TR = {
  grammarVocab: 'Gramer & Kelime',
  reading: 'Okuma',
  listening: 'Dinleme',
  writing: 'Yazma',
  speaking: 'Konuşma',
};

export const CATEGORY_LABELS_TR = {
  // Grammar
  'present_perfect': 'Present Perfect (Yakın Geçmiş)',
  'past_simple': 'Past Simple (Geçmiş Zaman)',
  'future_forms': 'Gelecek Zaman Yapıları',
  'conditionals': 'Koşul Cümleleri (Conditionals)',
  'articles': 'Artikel Kullanımı (a / an / the)',
  'prepositions': 'Edatlar (Prepositions)',
  'modals': 'Kipler (Modals)',
  'passive_voice': 'Edilgen Yapı (Passive Voice)',
  'relative_clauses': 'İlgi Cümlecikleri (Relative Clauses)',
  'reported_speech': 'Dolaylı Anlatım (Reported Speech)',
  'word_order': 'Cümle Dizilimi (Word Order)',
  'subject_verb_agreement': 'Özne-Yüklem Uyumu',
  // Vocabulary
  'phrasal_verbs': 'Deyimsel Fiiller (Phrasal Verbs)',
  'collocations': 'Kelime Eşdizimleri (Collocations)',
  'idioms': 'Günlük Deyimler (Idioms)',
  'word_forms': 'Kelime Türetme (Word Forms)',
  'synonyms_antonyms': 'Eş & Zıt Anlamlılar',
  'topic_vocabulary': 'Günlük Konu Kelimeleri',
  // Reading
  'main_idea': 'Ana Fikir Kavrama',
  'detail': 'Detay Yakalama',
  'inference': 'Çıkarım Yapma',
  // Listening
  'gist': 'Genel Konuyu Anlama',
  'numbers_dates': 'Sayılar & Tarihler',
  // Writing
  'grammar_accuracy': 'Yazılı Gramer Doğruluğu',
  'vocabulary_range': 'Kelime Çeşitliliği',
  'coherence': 'Paragraf Tutarlılığı',
  'task_completion': 'Görev Tamamlama',
  // Speaking
  'fluency': 'Konuşma Akıcılığı',
  'pronunciation': 'Telaffuz Netliği',
  'intonation': 'Vurgu & Tonlama',
};

export function getCategoryLabelTr(cat = '') {
  const key = String(cat || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  return CATEGORY_LABELS_TR[key] || String(cat || 'Genel').replace(/_/g, ' ');
}
