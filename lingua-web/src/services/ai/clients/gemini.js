// src/services/ai/clients/gemini.js - Firebase AI Logic (Gemini) + Direct REST & Cloud LLM Fallback
import app, { firebaseConfig } from '../../firebase.js';
import { getAI, getGenerativeModel, SchemaType } from 'firebase/ai';
import { CASUAL_CHAT_SYSTEM_PROMPT } from '../prompts/casualChat.v1.js';
import { buildRoleplaySystemPrompt } from '../prompts/roleplay.v1.js';
import { callGeminiViaProxy } from './proxy.js';

export const ROLEPLAY_RESPONSE_SCHEMA = {
  type: SchemaType.OBJECT,
  properties: {
    userTranscript: { type: SchemaType.STRING },
    reply: { type: SchemaType.STRING },
    completedTaskIds: { type: SchemaType.ARRAY, items: { type: SchemaType.INTEGER } },
    allTasksCompleted: { type: SchemaType.BOOLEAN },
    userMistakes: {
      type: SchemaType.ARRAY,
      items: {
        type: SchemaType.OBJECT,
        properties: {
          original: { type: SchemaType.STRING },
          corrected: { type: SchemaType.STRING },
          explanation: { type: SchemaType.STRING },
        },
        required: ['original', 'corrected', 'explanation'],
      },
    },
  },
  required: ['userTranscript', 'reply', 'completedTaskIds', 'allTasksCompleted', 'userMistakes'],
};

let aiInstance = null;

export function getFirebaseAI() {
  if (!aiInstance && app) {
    try {
      aiInstance = getAI(app);
    } catch (e) {
      console.warn('Firebase getAI init notice:', e?.message || e);
    }
  }
  return aiInstance;
}

export function createGeminiModel({ mode = 'casual_chat', scenario = null }) {
  const ai = getFirebaseAI();
  if (!ai) return null;

  const isRoleplay = mode === 'roleplay';
  const systemInstruction =
    isRoleplay && scenario ? buildRoleplaySystemPrompt(scenario) : CASUAL_CHAT_SYSTEM_PROMPT;

  const generationConfig = { temperature: 0.9, topP: 0.95 };
  if (isRoleplay) {
    generationConfig.responseMimeType = 'application/json';
    generationConfig.responseSchema = ROLEPLAY_RESPONSE_SCHEMA;
  }

  try {
    return getGenerativeModel(ai, {
      model: 'gemini-2.5-flash',
      systemInstruction,
      generationConfig,
    });
  } catch (err) {
    console.warn('getGenerativeModel error:', err?.message || err);
    return null;
  }
}

export function getGeminiApiKey() {
  const envKey = String(process.env.EXPO_PUBLIC_PRO_GEMINI_API_KEY || '').trim();
  return envKey || firebaseConfig?.apiKey || '';
}

export function buildHistoryContents(history = [], newMessage = '') {
  const contents = [];
  const recent = (history || []).slice(-10);
  for (const msg of recent) {
    const isModel =
      msg.role === 'model' ||
      msg.role === 'assistant' ||
      msg.sender === 'English_Mentor' ||
      msg.sender === 'English_AI' ||
      msg.sender === 'AI' ||
      msg.sender === 'Tutor';
    const text = (msg.content || msg.text || '').trim();
    if (!text) continue;
    contents.push({ role: isModel ? 'model' : 'user', parts: [{ text }] });
  }
  if (newMessage) {
    contents.push({ role: 'user', parts: [{ text: newMessage }] });
  }
  return contents;
}

export async function callGeminiGenerateRaw(body, model = 'gemini-2.5-flash', timeoutMs = 12000) {
  const proxied = await callGeminiViaProxy(body, model, timeoutMs);
  if (proxied) return proxied;

  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;
  let tId = null;
  try {
    const controller = new AbortController();
    tId = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      }
    );
    clearTimeout(tId);
    if (!res.ok) return null;
    return await res.json();
  } catch (_) {
    if (tId) clearTimeout(tId);
    return null;
  }
}
