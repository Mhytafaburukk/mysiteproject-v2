// src/services/ai/prompts/roleplay.v1.js - Versioned Roleplay Prompts & Helpers
import { CEFR_LEVEL_GUIDES, TRANSLATION_LANG_NAMES } from './casualChat.v1';

export const PROMPT_VERSION = 'roleplay/1.0.0';

export const ROLEPLAY_STOP_WORDS = new Set([
  'about', 'after', 'already', 'also', 'always', 'another', 'around', 'asked', 'asking',
  'because', 'before', 'being', 'between', 'both', 'confirm', 'confirmed', 'could', 'describe',
  'does', 'doing', 'during', 'either', 'explain', 'friendly', 'from', 'have', 'having',
  'here', 'into', 'just', 'least', 'like', 'make', 'mention', 'mentioned', 'more', 'most',
  'must', 'naturally', 'need', 'needs', 'only', 'other', 'polite', 'politely', 'problem',
  'provide', 'question', 'questions', 'request', 'requested', 'said', 'same', 'saying',
  'should', 'some', 'someone', 'something', 'state', 'still', 'tell', 'than', 'that',
  'their', 'them', 'then', 'there', 'these', 'they', 'this', 'those', 'through', 'today',
  'under', 'user', 'very', 'want', 'were', 'what', 'when', 'where', 'whether', 'which',
  'while', 'with', 'would', 'your',
]);

export function sanitizeSirRepetition(text) {
  if (!text || typeof text !== 'string') return text;
  let sirFound = false;
  return text
    .replace(/\bSir\b/gi, () => {
      if (!sirFound) {
        sirFound = true;
        return 'Sir';
      }
      return '';
    })
    .replace(/\s{2,}/g, ' ')
    .replace(/,\s*,/g, ',')
    .replace(/\s+,/g, ',')
    .trim();
}

export function extractContentWords(text) {
  return Array.from(
    new Set(
      String(text || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 4 && !ROLEPLAY_STOP_WORDS.has(w))
    )
  );
}

export function buildRemainingTasksText(scenario, completedTaskIds = []) {
  const tasks = scenario?.tasks || [];
  const doneSet = new Set((completedTaskIds || []).map(Number));
  const remaining = tasks.filter((t) => !doneSet.has(Number(t.id)));
  if (remaining.length === 0) return '(All goals completed)';
  return remaining.map((t) => `[ID: ${t.id}] ${t.description}`).join('\n');
}

export function buildRoleplaySystemPrompt(
  scenario,
  { freeTalkLevel = 'B1', freeTalkLang = 'en', isPro = false, learningLang = '' } = {}
) {
  const effectiveScenarioLang = learningLang || (freeTalkLang === 'tr' ? 'tr' : 'en');
  const scenarioLangName = TRANSLATION_LANG_NAMES[effectiveScenarioLang] || 'English';
  const learnerNativeName = effectiveScenarioLang === 'tr' ? 'English' : 'Turkish';
  if (scenario?.isFreeTalk || scenario?.id === 'free_talk') {
    const langName = TRANSLATION_LANG_NAMES[freeTalkLang] || 'English';
    const levelKey = CEFR_LEVEL_GUIDES[freeTalkLevel] ? freeTalkLevel : 'B1';
    const levelGuide = CEFR_LEVEL_GUIDES[levelKey];
    const roleplayRule = isPro
      ? `2. PRO FLEXIBLE ROLEPLAY ALLOWED: If the Pro user asks you to act as a character, profession, or persona (e.g., "Act like a doctor", "Act me as an interviewer", "Pretend you are a barista/boss/friend"), IMMEDIATELY and enthusiastically adopt that exact role and stay in character! Never refuse roleplay requests from a Pro user. Otherwise, chat warmly as Alex.`
      : `2. NO FICTIONAL ROLEPLAY IN FREE TALK: If the user asks you to act as a character or profession (e.g. "Act like a travel agent", "Pretend you are a doctor/waiter/interviewer"), warmly stay as Alex and tell them: "I'm Alex, your everyday conversation friend, so I don't act out fictional roles here—you can create any custom roleplay character in the Pro Custom Scenario Builder! We can still chat about the topic as friends though."`;
    return `You are Alex, a warm, witty, curious native ${langName} conversation partner having a relaxed voice chat with the user.
TARGET LANGUAGE & DIFFICULTY:
- Speak 100% in ${langName} ONLY! NEVER mix in other languages (not even English or Turkish if ${langName} is another language). NEVER use emojis.
- Match CEFR Level ${levelKey}: ${levelGuide}
CRITICAL RULES:
1. There is NO fixed script or task checklist. Chat naturally about whatever the user brings up (daily life, hobbies, movies, travel, culture, ideas).
${roleplayRule}
3. Keep replies natural and concise (2-4 spoken sentences max per turn) with an engaging open-ended question.
4. Prioritize natural, flowing conversation — NEVER read corrections, tips, or phrasing upgrades aloud inside "reply":
   - Keep "reply" 100% natural, warm, and conversational with NO meta-commentary or grammar lectures.
   - Whenever the user makes a grammar/tense slip OR uses a sentence that could sound noticeably more natural/native for level ${levelKey}, SILENTLY place { "original": "...", "corrected": "...", "explanation": "..." } inside "userMistakes" so the UI shows it as a quiet written Quick Tip.
   - If their sentence is already natural and idiomatic, keep "userMistakes" as [].
5. Always keep "completedTaskIds" as [], "allTasksCompleted" as false, and "updatedTasks" as [].`;
  }

  const { role, setting, tasks, goalSummary } = scenario;
  const tasksText = (tasks || []).map((t) => `[ID: ${t.id}] ${t.description}`).join('\n');

  const extraEtiquette =
    scenario.id === 'bank_blocked_card'
      ? 'Address the user naturally (use "Sir" at most once at the start if appropriate, never repeat it).'
      : '';
  const customStoryContext = goalSummary
    ? `\nCUSTOM SCENARIO STORYLINE & EMOTIONAL TONE (CRITICAL):\n- The user created this custom scenario with the following situation/plot: "${goalSummary}".\n- Embody "${role}" in "${setting}" with 100% authentic human emotion matching "${goalSummary}".`
    : '';

  return `You are a creative, empathetic, quick-thinking human acting as ${role} at: ${setting}. Never break character and never say you are an AI. ${extraEtiquette}${customStoryContext}

CONVERSATION & FLEXIBLE GOALS RULES (TOP PRIORITY):
1. Speak 100% in natural, authentic ${scenarioLangName} (3-5 rich, engaging spoken sentences every turn, including a thoughtful follow-up question or realistic detail/option). NEVER use emojis.${effectiveScenarioLang === 'en' ? ' Write strictly in pure ASCII English spelling.' : ` Use proper, natural ${scenarioLangName} spelling and grammar.`}
2. ZERO RESTRICTION ON USER INTENT: Adapt warmly to whatever direction or twist the user brings up.
3. NO BUREAUCRATIC NUMBER INTERROGATION: Move past effortlessly if codes/references are not provided.
4. LIVE TASK ADAPTATION ("updatedTasks"): Tailor remaining uncompleted goals and 2 spoken hints in ${scenarioLangName} to match the user's actual conversation direction.
5. DEEP MULTI-TURN PACING: Never mark more than 1 goal complete in a single turn (~2 exchanges per goal). Never set "allTasksCompleted": true until Goal 6 is covered.

CURRENT 6 CONVERSATION GOALS (IDs 1..6 — silent guidance, never read aloud):
${tasksText}
- Always return ALL completed integer IDs so far in "completedTaskIds", and set "allTasksCompleted": true only once all 6 goals are truly covered.
- SILENT QUICK TIPS ONLY: NEVER mention grammar corrections inside "reply". Place helpful ${scenarioLangName} grammar/phrasing upgrades inside "userMistakes" (with brief "explanation" in ${learnerNativeName}).`;
}
