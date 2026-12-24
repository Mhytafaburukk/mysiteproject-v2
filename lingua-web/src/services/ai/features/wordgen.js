// src/services/ai/features/wordgen.js - Cached Word Lookups, Examples, Translations, Quiz, Gap-Fill & Daily Pack
import comprehensiveWordList from "../../../data/words.js";
import WORD_TRANSLATIONS from "../../../data/wordTranslations.js";
import { detectSpeechLanguage } from "../../speech.js";
import { TRANSLATION_LANG_NAMES } from "../prompts/casualChat.v1.js";
import AICache from "../cache.js";
import {
  CustomWordPackSchema,
  DailyPowerPackSchema,
  GapFillArraySchema,
  QuizWordsArraySchema,
  WordExamplesSchema,
  WordLookupSchema,
  executeValidatedJson,
} from "../schemas.js";

export const wordgenFeatures = {
  /**
   * AI mesajını kullanıcının ana diline çevirir (bellekte önbelleklenir, seslendirilmez)
   */
  async translateText({ text, targetLang = 'tr', apiKey = '' }) {
    const cleanText = String(text || '').trim();
    if (!cleanText) {
      return { ok: false, error: 'Çevrilecek metin bulunamadı.' };
    }

    const cacheKey = AICache.buildKey('translate', { text: cleanText, lang: targetLang });
    const cached = await AICache.get(cacheKey);
    if (cached) {
      return { ok: true, translation: cached, cached: true };
    }

    const proxyEnabled = this.getAiProxyConfig().enabled;
    const userKey = proxyEnabled ? '' : ((await this.getGroqApiKey(apiKey)) || '');
    if (!proxyEnabled && !userKey.startsWith('gsk_')) {
      return { ok: false, error: 'NO_API_KEY' };
    }

    const targetLangName = TRANSLATION_LANG_NAMES[targetLang] || 'Turkish';
    const res = await this._callGroqChatRaw({ feature: 'translate',
      apiKey: userKey,
      messages: [
        {
          role: 'system',
          content: `You are an expert bilingual translator. Translate EVERY SINGLE WORD AND SENTENCE naturally into ${targetLangName}. CRITICAL: Never leave featured English vocabulary words untranslated inside the translation — translate them into their real ${targetLangName} meaning/equivalent too (including inside Word/Kelime labels and inside example sentences, e.g. translate "Serendipity" into its real ${targetLangName} meaning like "Hoş tesadüf"). Also translate English labels (Word, Meaning, Example, Tip, Your Turn) into ${targetLangName}. Preserve emojis and line breaks, and return clean plain text WITHOUT any markdown asterisks (** or *).`
        },
        {
          role: 'user',
          content: cleanText
        }
      ],
      timeoutMs: 12000
    });

    if (res.ok && res.content) {
      const cleaned = res.content
        .replace(/^["'«]|["'»]$/g, '')
        .replace(/\*\*/g, '')
        .trim();
      await AICache.set(cacheKey, cleaned);
      return { ok: true, translation: cleaned };
    }

    return { ok: false, error: res.detail || 'Çeviri yapılamadı.' };
  },

  /**
   * Dokunulan tek kelimenin bağlamsal anlamını ana dilde döner ve kalıcı önbellekler (Zod + 1 retry + fallback)
   */
  async lookupWord({ word, contextSentence = '', targetLang = 'tr', learningLang = '', cefrLevel = 'B1', apiKey = '' }) {
    const cleanWord = String(word || '')
      .replace(/^[^A-Za-zÀ-ÖØ-öø-ÿğşıöüçĞŞİÖÜÇа-яА-ЯёЁ'-]+/, '')
      .replace(/[^A-Za-zÀ-ÖØ-öø-ÿğşıöüçĞŞİÖÜÇа-яА-ЯёЁ'-]+$/, '')
      .trim();

    if (!cleanWord) {
      return { ok: false, error: 'Kelime okunamadı.' };
    }

    const effectiveLearnLang = learningLang || (targetLang === 'en' ? 'tr' : 'en');
    const sourceLang = detectSpeechLanguage(contextSentence || cleanWord, effectiveLearnLang);
    const cacheKey = AICache.buildKey('lookup', { word: cleanWord, lang: `${targetLang}_${sourceLang}_${effectiveLearnLang}`, level: cefrLevel });
    const cached = await AICache.get(cacheKey);
    if (cached) {
      return { ...cached, cached: true };
    }

    // 1. Önce yerel kelime havuzunda anında ara (İngilizce -> native veya Türkçe -> İngilizce)
    if (sourceLang === 'en') {
      const idx = comprehensiveWordList.findIndex(
        (item) => item.word && item.word.toLowerCase() === cleanWord.toLowerCase()
      );
      if (idx !== -1) {
        const entry = comprehensiveWordList[idx];
        const localized =
          targetLang === 'tr'
            ? entry.meaning
            : targetLang === 'en'
              ? entry.word
              : (WORD_TRANSLATIONS[idx] && WORD_TRANSLATIONS[idx][targetLang]) || entry.meaning;
        const localRes = {
          ok: true,
          word: cleanWord,
          meaning: localized,
          partOfSpeech: '',
          note: '',
          sourceLang: 'en',
        };
        await AICache.set(cacheKey, localRes);
        return localRes;
      }
    } else if (sourceLang === 'tr' && targetLang === 'en') {
      const idx = comprehensiveWordList.findIndex(
        (item) => item.meaning && item.meaning.toLowerCase() === cleanWord.toLowerCase()
      );
      if (idx !== -1) {
        const entry = comprehensiveWordList[idx];
        const localRes = {
          ok: true,
          word: cleanWord,
          meaning: entry.word,
          partOfSpeech: '',
          note: '',
          sourceLang: 'tr',
        };
        await AICache.set(cacheKey, localRes);
        return localRes;
      }
    }

    // 2. Groq üzerinden bağlamsal kelime anlamı al (Zod doğrulama + 1 retry + güvenli fallback)
    const proxy = this.getAiProxyConfig();
    const userKey = proxy.enabled ? '' : ((await this.getGroqApiKey(apiKey)) || '');
    if (!proxy.enabled && !userKey.startsWith('gsk_')) {
      return { ok: false, error: 'Groq API anahtarı gerekli.' };
    }

    const targetLangName = TRANSLATION_LANG_NAMES[targetLang] || 'Turkish';
    const exampleLangName = effectiveLearnLang === 'tr' ? 'Turkish' : (TRANSLATION_LANG_NAMES[effectiveLearnLang] || 'English');
    const isPhrase = cleanWord.includes(' ');
    const validated = await executeValidatedJson({
      label: 'lookupWord',
      schema: WordLookupSchema,
      fallback: null,
      maxRetries: 1,
      callFn: (attempt, prevErr) =>
        this._callGroqChatRaw({ feature: 'lookup',
          apiKey: userKey,
          jsonMode: true,
          messages: [
            {
              role: 'system',
              content: `You are a concise bilingual dictionary & usage coach. Translate the tapped ${isPhrase ? 'phrase/expression' : 'word'} into ${targetLangName} and provide 2 short natural ${exampleLangName} example sentences showing how it is used in real life (each with a short ${targetLangName} translation). Respond with ONLY valid JSON in this exact format: {"meaning":"concise 1-6 word meaning in ${targetLangName}","partOfSpeech":"noun/verb/adj/phrase/idiom in ${targetLangName}","note":"one short helpful usage note in ${targetLangName}","examples":[{"en":"short natural ${exampleLangName} example 1","tr":"${targetLangName} translation 1"},{"en":"short natural ${exampleLangName} example 2","tr":"${targetLangName} translation 2"}]}${attempt > 0 ? `\nPrevious JSON was invalid (${prevErr}). Output ONLY strict valid JSON.` : ''}`
            },
            {
              role: 'user',
              content: `${isPhrase ? 'Phrase' : 'Word'}: "${cleanWord}"\nContext: "${String(contextSentence || '').slice(0, 260)}"`
            }
          ],
          timeoutMs: 10000
        }),
    });

    if (validated.quotaExceeded) {
      return { ok: false, quotaExceeded: true, error: validated.detail };
    }

    if (validated.ok && validated.data?.meaning) {
      const parsed = validated.data;
      const finalRes = {
        ok: true,
        word: cleanWord,
        meaning: String(parsed.meaning).replace(/\*\*/g, '').trim(),
        partOfSpeech: String(parsed.partOfSpeech || '').trim(),
        note: String(parsed.note || '').replace(/\*\*/g, '').trim(),
        examples: (parsed.examples || [])
          .map((ex) => ({
            en: String(ex?.en || '').replace(/\*\*/g, '').trim(),
            tr: String(ex?.tr || '').replace(/\*\*/g, '').trim(),
          }))
          .filter((ex) => ex.en)
          .slice(0, 2),
        sourceLang,
      };
      await AICache.set(cacheKey, finalRes);
      return finalRes;
    }

    return { ok: false, error: '' }; // [web] the caller shows its own message, not the validation text
  },

  async getWordExamples({ word, meaning = '', targetLang = 'tr', learningLang = '', cefrLevel = 'B1', username = '', apiKey = '' }) {
    const cleanWord = String(word || '').trim();
    if (!cleanWord) return { ok: false, examples: [], error: 'No word provided.' };

    const effectiveLearnLang = learningLang || (targetLang === 'en' ? 'tr' : 'en');
    const learnName = effectiveLearnLang === 'tr' ? 'Turkish' : (TRANSLATION_LANG_NAMES[effectiveLearnLang] || 'English');
    // Persistent cache keyed by kelime + dil + seviye (eliminates repeated AI calls)
    const cacheKey = AICache.buildKey('examples', { word: cleanWord, lang: `${targetLang}_${effectiveLearnLang}`, level: cefrLevel });
    const cached = await AICache.get(cacheKey);
    if (cached && Array.isArray(cached.examples) && cached.examples.length > 0) {
      return { ...cached, cached: true };
    }

    const userKey = (await this.getGroqApiKey(apiKey)) || '';
    const validated = await executeValidatedJson({
      label: 'getWordExamples',
      schema: WordExamplesSchema,
      fallback: null,
      maxRetries: 1,
      callFn: (attempt, prevErr) =>
        this._callGroqChatRaw({ feature: 'examples',
          apiKey: userKey,
          jsonMode: true,
          messages: [
            {
              role: 'system',
              content: `You are a ${learnName} teacher. Write 2 fresh, natural, everyday ${learnName} example sentences suitable for CEFR level ${cefrLevel} using the target word accurately in real-life context (conversation, work, travel, or daily life). Do NOT use generic meta-sentences. Respond ONLY with valid JSON: {"examples": ["Natural ${learnName} sentence 1.", "Natural ${learnName} sentence 2."]}${attempt > 0 ? `\nFix JSON error: ${prevErr}` : ''}`
            },
            {
              role: 'user',
              content: `Target word: "${cleanWord}"${meaning ? ` (meaning: ${meaning})` : ''} | Level: ${cefrLevel}`
            }
          ],
          timeoutMs: 10000
        }),
    });

    if (validated.ok && validated.data?.examples?.length > 0) {
      const examples = validated.data.examples
        .map((item) => (typeof item === 'string' ? item.trim() : String(item?.en || '').trim()))
        .filter(Boolean)
        .slice(0, 2);
      if (examples.length > 0) {
        const out = { ok: true, examples };
        await AICache.set(cacheKey, out);
        return out;
      }
    }

    return { ok: false, examples: [], error: validated.detail || 'Örnek cümleler şu an yüklenemedi.' };
  },

  async generateCustomWordPack({ topic = 'Daily Conversation', cefrLevel = 'B1', nextCefr = 'B2', targetLang = 'tr', apiKey = '' }) {
    const cleanTopic = String(topic || 'Daily Conversation').trim().slice(0, 60);
    const targetLangName = targetLang === 'tr' ? 'Turkish' : (TRANSLATION_LANG_NAMES[targetLang] || 'Turkish');
    const userKey = (await this.getGroqApiKey(apiKey)) || '';
    const validated = await executeValidatedJson({
      label: 'generateCustomWordPack',
      schema: CustomWordPackSchema,
      fallback: null,
      maxRetries: 1,
      callFn: (attempt, prevErr) =>
        this._callGroqChatRaw({ feature: 'wordPack',
          apiKey: userKey,
          jsonMode: true,
          messages: [
            {
              role: 'system',
              content: `You are an English vocabulary coach. Generate 10 practical English words/expressions for the topic "${cleanTopic}" tailored for a ${cefrLevel} learner aiming for ${nextCefr}.
CRITICAL RULE: For each item, "word" MUST be in English, and "meaning" MUST be its concise ${targetLangName} translation (1-4 words in ${targetLangName} ONLY, NEVER English definitions).
Respond ONLY with valid JSON: {"words": [{"word": "english word", "meaning": "${targetLangName} translation"}]}${attempt > 0 ? `\nFix JSON error: ${prevErr}` : ''}`
            },
            {
              role: 'user',
              content: `Topic: ${cleanTopic} | Level: ${cefrLevel} -> ${nextCefr} | Target translation language: ${targetLangName}`
            }
          ],
          timeoutMs: 12000
        }),
    });

    if (validated.ok && validated.data?.words?.length > 0) {
      const words = validated.data.words
        .map((w) => ({
          word: String(w.word || '').trim(),
          meaning: String(w.meaning || '').trim(),
        }))
        .filter((w) => w.word && w.meaning)
        .slice(0, 10);
      if (words.length > 0) return { ok: true, words };
    }
    return { ok: false, words: [], error: validated.detail || 'Kelime paketi oluşturulamadı.' };
  },
  /**
   * Klasik Quiz için kullanıcının dil çiftine göre taze AI kelimeleri ve çeldiriciler üretir
   */
  async generateQuizWords({
    learningLang = 'en',
    nativeLang = 'tr',
    count = 8,
    excludeWords = [],
    apiKey = '',
    cefrLevel = 'B1',
    nextCefr = 'B2',
  }) {
    const proxyEnabled = this.getAiProxyConfig().enabled;
    const userKey = proxyEnabled ? '' : ((await this.getGroqApiKey(apiKey)) || '');
    if (!proxyEnabled && !userKey.startsWith('gsk_')) {
      return { ok: false, items: [] };
    }

    const effectiveLearn =
      learningLang === nativeLang ? (nativeLang === 'en' ? 'tr' : 'en') : learningLang;
    const learnName = TRANSLATION_LANG_NAMES[effectiveLearn] || 'English';
    const nativeName = TRANSLATION_LANG_NAMES[nativeLang] || 'Turkish';
    const avoidStr = (excludeWords || []).slice(0, 40).join(', ');
    const targetBand = `${cefrLevel || 'B1'}–${nextCefr || 'B2'}`;

    const res = await this._callGroqChatRaw({ feature: 'quiz',
      apiKey: userKey,
      messages: [
        {
          role: 'system',
          content: `You are a vocabulary quiz generator for language learners. The learner's current CEFR level is ${cefrLevel} (aiming for ${nextCefr}). Generate ${count} practical, natural ${targetBand} level vocabulary words in ${learnName} (with concise 1-3 word ${nativeName} meanings).
NEVER include any of these words: [${avoidStr}].
Respond with ONLY a valid JSON array (no markdown fences, no commentary) in this exact schema:
[{"word":"target word in ${learnName}","enWord":"English equivalent word","meaning":"concise 1-3 word meaning in ${nativeName}","distractors":["plausible wrong meaning 1 in ${nativeName}","wrong meaning 2 in ${nativeName}","wrong meaning 3 in ${nativeName}"]}]`,
        },
        {
          role: 'user',
          content: `Generate ${count} varied ${targetBand} level vocabulary questions (${learnName} -> ${nativeName}), mixing verbs, adjectives, and nouns appropriate for moving from ${cefrLevel} to ${nextCefr}. Random seed: ${Math.floor(Math.random() * 100000)}`,
        },
      ],
      timeoutMs: 8500,
    });

    if (!res.ok || !res.content) {
      return { ok: false, items: [] };
    }

    try {
      const match = res.content.match(/\[[\s\S]*\]/);
      const parsed = JSON.parse(match ? match[0] : res.content);
      if (!Array.isArray(parsed)) return { ok: false, items: [] };

      const items = [];
      for (const raw of parsed) {
        const w = String(raw?.word || '').trim();
        const ew = String(raw?.enWord || w).trim();
        const m = String(raw?.meaning || '').trim();
        const dists = Array.isArray(raw?.distractors)
          ? raw.distractors
            .map((d) => String(d || '').trim())
            .filter((d) => d && d.toLowerCase() !== m.toLowerCase())
          : [];
        const uniqueDists = Array.from(new Set(dists)).slice(0, 3);
        if (w && m && uniqueDists.length === 3) {
          items.push({
            word: w,
            meaning: m,
            learningWord: w,
            nativeWord: m,
            enWord: ew,
            distractors: uniqueDists,
            sourceLang: effectiveLearn,
            isAiGenerated: true,
          });
        }
      }
      return { ok: items.length > 0, items };
    } catch (_) {
      return { ok: false, items: [] };
    }
  },

  /**
   * AI Boşluk Doldurma için bağlamsal, doğal cümleler üretir
   */
  async generateGapFillQuestions({
    nativeLang = 'tr',
    count = 8,
    excludeWords = [],
    apiKey = '',
    cefrLevel = 'B1',
    nextCefr = 'B2',
  }) {
    const proxyEnabled = this.getAiProxyConfig().enabled;
    const userKey = proxyEnabled ? '' : ((await this.getGroqApiKey(apiKey)) || '');
    if (!proxyEnabled && !userKey.startsWith('gsk_')) {
      return { ok: false, items: [] };
    }

    const nativeName = TRANSLATION_LANG_NAMES[nativeLang] || 'Turkish';
    const avoidStr = (excludeWords || []).slice(0, 40).join(', ');
    const targetBand = `${cefrLevel || 'B1'}–${nextCefr || 'B2'}`;

    const res = await this._callGroqChatRaw({ feature: 'quiz',
      apiKey: userKey,
      messages: [
        {
          role: 'system',
          content: `You create natural real-life English fill-in-the-blank vocabulary exercises tailored for a ${cefrLevel} learner advancing to ${nextCefr}. Generate ${count} diverse ${targetBand} sentences (daily life, travel, work, tech, health, feelings).
Each sentence MUST contain exactly one "_____" blank where only the single word "answer" fits best.
CRITICAL: "answerMeaning" MUST be ONLY the 1-3 word translation of the single word "answer" in ${nativeName} (NEVER put the full sentence translation in "answerMeaning"!).
NEVER reuse these target words: [${avoidStr}].
Respond with ONLY a valid JSON array (no markdown fences) matching this schema:
[{"sentence":"Natural ${targetBand} English sentence with single _____ blank.","answer":"targetWord","answerMeaning":"ONLY the 1-3 word translation of targetWord in ${nativeName}","distractors":["wrong1","wrong2","wrong3"],"translatedSentence":"Full natural sentence translation in ${nativeName}"}]`,
        },
        {
          role: 'user',
          content: `Generate ${count} fresh ${targetBand} English gap-fill exercises with ${nativeName} single-word meanings and full sentence translations. Seed: ${Math.floor(Math.random() * 100000)}`,
        },
      ],
      timeoutMs: 9500,
    });

    if (!res.ok || !res.content) {
      return { ok: false, items: [] };
    }

    try {
      const match = res.content.match(/\[[\s\S]*\]/);
      const parsed = JSON.parse(match ? match[0] : res.content);
      if (!Array.isArray(parsed)) return { ok: false, items: [] };

      const items = [];
      for (const raw of parsed) {
        const sentence = String(raw?.sentence || '').trim();
        const answer = String(raw?.answer || '').trim();
        const answerMeaning = String(raw?.answerMeaning || '').trim();
        const translatedSentence = String(raw?.translatedSentence || '').trim();
        const dists = Array.isArray(raw?.distractors)
          ? raw.distractors
            .map((d) => String(d || '').trim())
            .filter((d) => d && d.toLowerCase() !== answer.toLowerCase())
          : [];
        const uniqueDists = Array.from(new Set(dists)).slice(0, 3);
        if (
          sentence.includes('_____') &&
          answer &&
          translatedSentence &&
          uniqueDists.length === 3
        ) {
          items.push({
            sentence,
            answer,
            answerMeaning,
            distractors: uniqueDists,
            translatedSentence,
            isAiGenerated: true,
          });
        }
      }
      return { ok: items.length > 0, items };
    } catch (_) {
      return { ok: false, items: [] };
    }
  },

  /**
   * Infinite dynamic Daily Power Pack generator (Zod validated + 1 retry + safe fallback).
   */
  async generateDailyPowerPack({ currentCefr = 'B1', nextCefr = 'B2', nativeLang = 'tr', excludeItems = [] } = {}) {
    const targetLangName = nativeLang === 'tr' ? 'Turkish' : (TRANSLATION_LANG_NAMES[nativeLang] || 'Turkish');
    const avoidStr = Array.isArray(excludeItems) && excludeItems.length > 0
      ? `DO NOT reuse any of these previously shown idioms/words: ${JSON.stringify(excludeItems.slice(-20))}.`
      : '';

    const validated = await executeValidatedJson({
      label: 'generateDailyPowerPack',
      schema: DailyPowerPackSchema,
      fallback: null,
      maxRetries: 1,
      callFn: (attempt, prevErr) => {
        const prompt = `You are an inspiring English fluency coach helping a learner move from ${currentCefr} to ${nextCefr}.
Generate ONE fresh, practical, confidence-boosting daily power pack.
${avoidStr}
Random seed: ${Date.now()}_${Math.floor(Math.random() * 99999)}.

Return ONLY valid JSON with these exact keys:
{
  "idiom": "natural everyday idiom or phrasal verb",
  "idiomTr": "concise meaning in ${targetLangName}",
  "idiomEx": "natural real-life English sentence using this idiom",
  "basicWord": "common basic A2/B1 word/phrase",
  "powerWord": "elevated ${nextCefr} power word",
  "powerWordTr": "concise meaning in ${targetLangName}",
  "powerWordEx": "natural English sentence using the powerWord",
  "grammarTitle": "practical ${currentCefr} -> ${nextCefr} grammar upgrade title",
  "grammarTip": "clear 1-2 sentence explanation in ${targetLangName}",
  "grammarEx": "natural English example sentence demonstrating this grammar point"
}${attempt > 0 ? `\nFix JSON error: ${prevErr}` : ''}`;
        return this._callGroqChatRaw({ feature: 'coach',
          messages: [{ role: 'user', content: prompt }],
          jsonMode: true,
          temperature: 0.75,
          timeoutMs: 9000,
        });
      },
    });

    if (validated.ok && validated.data?.idiom && validated.data?.powerWord) {
      return { ok: true, pack: validated.data };
    }
    return { ok: false };
  },
};
