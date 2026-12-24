// Conversations with AI partners: mentor, free talk and scenarios.
// [web] Every answer comes from the AI service. Without one the caller gets { error } and shows "try again";
// there are no prepared answers, and nothing is sent to a service other than the Lingua server or the user's own Groq key.
import * as FileSystem from 'expo-file-system/legacy';
import Storage from '../../storage.js';
import { SCENARIOS } from '../../../data/scenarios.js';
import { buildConversationPrompt, buildMessages, openGoals, readAnswer } from '../prompts/conversation.v2.js';
import { crisisIn } from '../safety.js';
import { FriendNotes } from '../../friendNotes.js';
import { extractJsonSubstring } from '../schemas.js';

const isGroqKey = (key) => String(key || '').trim().startsWith('gsk_');

async function personalKeyOf(apiKey) {
  if (isGroqKey(apiKey)) return apiKey.trim();
  const stored = await Storage.getUserGroqApiKey().catch(() => '');
  return isGroqKey(stored) ? stored.trim() : '';
}

/** A failed call as the screens expect it. */
function failure(res) {
  const practiceTrial = res?.practiceTrial ? { practiceTrial: res.practiceTrial } : {};
  if (res?.quotaExceeded) return { error: 'QUOTA_EXCEEDED', quotaExceeded: true, trialExhausted: Boolean(res.trialExhausted), detail: res.detail || '', ...practiceTrial };
  return { error: res?.badKey ? 'BAD_API_KEY' : 'AI_UNAVAILABLE', detail: res?.detail || '' };
}

export const roleplayFeatures = {
  getScenarios() {
    return SCENARIOS;
  },

  getScenarioById(id) {
    return SCENARIOS.find((s) => s.id === id) || SCENARIOS[0];
  },

  /** Opening and goals for a scenario the user describes. Returns { error } when the AI cannot be reached. */
  async buildCustomScenarioBlueprint({ roleInput = '', settingInput = '', goalInput = '', learningLang = 'en', level = 'B1' } = {}) {
    const lang = learningLang === 'tr' ? 'Turkish' : 'English';
    const prompt = `Create a ${lang} conversation practice scenario from the user's idea (it may be written in Turkish or English).
Character: "${roleInput.trim()}"
Place: "${settingInput.trim()}"
What happens: "${goalInput.trim()}"

- "initialReply": 1-3 short sentences this character would really say at that moment, inside the situation. No customer-service greeting unless the character works at a help desk.
- 4 goals the user can reach by talking. Each one is concrete, so that it is clear when it has been done, and has 2 natural example sentences.
- Language level: CEFR ${level}. Write everything in ${lang}.
Answer with valid JSON only:
{"englishRoleTitle": "short name of the role", "englishSetting": "place", "englishPlotSummary": "one sentence", "initialReply": "...", "tasks": [{"id": 1, "description": "...", "hints": ["...", "..."]}]}`;
    const res = await this._callGroqChatRaw({ feature: 'scenarioBuilder', messages: [{ role: 'user', content: prompt }], jsonMode: true, temperature: 0.7, timeoutMs: 40000 });
    if (!res?.ok) return failure(res);
    try {
      const data = JSON.parse(extractJsonSubstring(res.content));
      const tasks = (Array.isArray(data.tasks) ? data.tasks : []).filter((x) => x?.description).slice(0, 6)
        .map((x, i) => ({ id: i + 1, description: String(x.description), hints: (Array.isArray(x.hints) ? x.hints : []).map(String).slice(0, 2) }));
      if (data.initialReply && tasks.length >= 2) return { ...data, tasks };
    } catch { /* not usable, see below */ }
    return failure(null);
  },

  /** Greeting of an empty mentor chat. It is the page's own text and says that this is an AI. */
  generateProactiveOpening({ learningLang = 'en' } = {}) {
    return learningLang === 'tr'
      ? 'Merhaba! Ben yapay zekâ sohbet arkadaşınım. Aklında ne varsa ondan başlayabiliriz. Günün nasıl geçiyor?'
      : "Hi! I'm your AI conversation partner. We can start with whatever is on your mind. How is your day going?";
  },

  /** Returns { reply, userMistakes, needsSupport, completedTaskIds, allTasksCompleted, practiceTrial? } or { error, detail }. */
  async sendMessage({
    mode = 'casual_chat', message = '', history = [], scenario = null, completedTaskIds = [],
    freeTalkLevel = '', freeTalkLang = 'en', learningLang = '', nativeLang = 'tr', cefrLevel = 'B1', isPro = false, apiKey = '', care = false, mood = '',
  }) {
    const freeTalk = Boolean(scenario?.isFreeTalk || scenario?.id === 'free_talk');
    const kind = mode !== 'roleplay' || !scenario ? 'mentor' : freeTalk ? 'freeTalk' : 'scenario';
    const lang = freeTalk ? freeTalkLang : learningLang || (nativeLang === 'en' ? 'tr' : 'en');
    const replies = buildMessages('', history, '').filter((m) => m.role === 'assistant').map((m) => m.content);
    const notes = kind === 'scenario' || care ? null : await FriendNotes.inUse().catch(() => null); // a barista does not know your diary
    const system = buildConversationPrompt({
      kind, scenario, nativeLang, isPro, lang, message, replies, mood, notes,
      level: (kind !== 'mentor' && freeTalkLevel) || cefrLevel,
    });
    const messages = buildMessages(system, history, message);
    const personalKey = await personalKeyOf(apiKey);
    const res = await this._callGroqChatRaw({ feature: 'talk', care, goals: kind === 'scenario' ? openGoals(scenario, completedTaskIds) : [],
      apiKey: personalKey, messages, jsonMode: true, temperature: 0.8, timeoutMs: 40000, practiceTrialAction: isPro || personalKey ? '' : 'consume',
    });
    // Whatever happens to the answer, a cry for help is passed on.
    const support = crisisIn(message) || Boolean(res?.support);
    if (!res?.ok) return { ...failure(res), needsSupport: support };
    const answer = readAnswer(res.content, { kind, lang, replies, scenario, completedTaskIds, userTexts: messages.filter((m) => m.role === 'user').map((m) => m.content) });
    if (!answer) return { ...failure(null), needsSupport: support };
    if (support) Object.assign(answer, { needsSupport: true, userMistakes: [] });
    else if (notes && answer.note && !answer.needsSupport) await FriendNotes.remember(answer.note, messages.filter((m) => m.role === 'user').map((m) => m.content)).catch(() => {});
    delete answer.note;
    return { ...answer, ...(res.farewell !== undefined ? { farewell: res.farewell } : {}), ...(res.practiceTrial ? { practiceTrial: res.practiceTrial } : {}) };
  },

  /** Speech to text, then the same conversation as in writing. */
  async evaluateRoleplayAudio({ audioUri = null, mimeType = 'audio/mp4', spokenDurationMs = 0, ...talk }) {
    if (!audioUri) return { silent: true };
    const { scenario, freeTalkLang, learningLang, nativeLang, isPro } = talk;
    const freeTalk = Boolean(scenario?.isFreeTalk || scenario?.id === 'free_talk');
    const language = (freeTalk && freeTalkLang) || learningLang || (nativeLang === 'en' ? 'tr' : 'en');
    const personalKey = await personalKeyOf(talk.apiKey);
    let heard;
    if (personalKey) {
      try {
        const res = await FileSystem.uploadAsync('https://api.groq.com/openai/v1/audio/transcriptions', audioUri, {
          httpMethod: 'POST', uploadType: FileSystem.FileSystemUploadType.MULTIPART, fieldName: 'file', mimeType,
          parameters: { model: 'whisper-large-v3-turbo', language, response_format: 'json' }, headers: { Authorization: `Bearer ${personalKey}` },
        });
        heard = res.status >= 200 && res.status < 300 ? { ok: true, text: JSON.parse(res.body || '{}').text } : { ok: false, badKey: [401, 403].includes(res.status) };
      } catch { heard = { ok: false }; }
    } else {
      heard = await this._callGroqWhisperViaProxy({ feature: 'talk', care: talk.care, audioUri, mimeType, language, durationSec: Math.round(spokenDurationMs / 1000), practiceTrialAction: isPro ? '' : 'check' });
    }
    if (!heard?.ok) return failure(heard);
    const userTranscript = String(heard.text || '').trim();
    if (!userTranscript) return { silent: true };
    // On failure the transcript goes back too, so that trying again needs no new recording.
    return { ...(await this.sendMessage({ ...talk, mode: 'roleplay', message: userTranscript })), userTranscript };
  },
};
