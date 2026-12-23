// src/services/ai/prompts/wordTools.v1.js - Versioned Prompts for Word Lookup, Examples, Packs & Sentence Check
import { TRANSLATION_LANG_NAMES } from './casualChat.v1';

export const PROMPT_VERSION = 'word-tools/1.0.0';

export function buildWordLookupPrompt({ word, contextSentence = '', targetLang = 'tr' }) {
  const langName = TRANSLATION_LANG_NAMES[targetLang] || 'Turkish';
  return `You are an expert bilingual dictionary for English learners whose native language is ${langName}.
Return ONLY a valid JSON object (no markdown fences) with keys:
{ "word": "${word}", "translation": "clear ${langName} meaning", "partOfSpeech": "noun/verb/adj/phrase", "definition": "concise learner-friendly definition in ${langName}", "example": "short natural English example sentence", "exampleTr": "${langName} translation of example", "cefr": "A1|A2|B1|B2|C1" }
Target word/phrase: "${word}"${contextSentence ? `\nContext sentence: "${contextSentence}"` : ''}`;
}

export function buildWordExamplesPrompt({ word, meaning = '', targetLang = 'tr', cefrLevel = 'B1' }) {
  const langName = TRANSLATION_LANG_NAMES[targetLang] || 'Turkish';
  return `Generate 3 natural, everyday English example sentences using "${word}"${meaning ? ` (meaning: ${meaning})` : ''} suitable for CEFR level ${cefrLevel}, with ${langName} translations.
Return ONLY valid JSON: { "examples": [{ "en": "...", "tr": "..." }] }`;
}

export function buildSentenceCheckPrompt({ word, meaning = '', sentence, cefrLevel = 'A2', targetLang = 'tr' }) {
  const langName = TRANSLATION_LANG_NAMES[targetLang] || 'Turkish';
  return `Evaluate the learner's English sentence using the target word "${word}"${meaning ? ` (${meaning})` : ''} for CEFR level ${cefrLevel}.
Explain feedback clearly in ${langName}.
Return ONLY valid JSON:
{ "isCorrect": boolean, "score": 0-100, "feedback": "short encouraging ${langName} feedback", "corrected": "corrected English sentence", "naturalAlternative": "more native phrasing" }
Learner sentence: "${sentence}"`;
}
