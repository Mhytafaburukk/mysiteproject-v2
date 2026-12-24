// src/services/ai/clients/groq.js - Groq Chat Client (Proxy-First + Local Key Pool Fallback & Model Rotation)
import Storage from '../../storage.js';
import { callGroqChatViaProxy, getAiProxyConfig } from './proxy.js';
import { answerSafely } from '../safety.js';

let cachedGroqModels = null;
let cachedGroqModelsKey = null;
let groqKeyCursor = 0;

export async function getGroqApiKeys(preferredKey = '') {
  const rawSources = [
    preferredKey,
    process.env.EXPO_PUBLIC_PRO_GROQ_API_KEYS,
    process.env.EXPO_PUBLIC_PRO_GROQ_API_KEY,
    process.env.EXPO_PUBLIC_PRO_GROQ_API_KEY_1,
    process.env.EXPO_PUBLIC_PRO_GROQ_API_KEY_2,
    process.env.EXPO_PUBLIC_PRO_GROQ_API_KEY_3,
    process.env.EXPO_PUBLIC_PRO_GROQ_API_KEY_4,
    process.env.EXPO_PUBLIC_PRO_GROQ_API_KEY_5,
  ];
  try {
    const stored = await Storage.getUserGroqApiKey();
    if (stored) rawSources.push(stored);
  } catch (_) {}

  const unique = [];
  const seen = new Set();
  for (const src of rawSources) {
    if (!src) continue;
    const parts = String(src)
      .split(/[\s,;]+/)
      .map((k) => k.trim())
      .filter((k) => k.startsWith('gsk_') && k.length > 12);
    for (const k of parts) {
      if (!seen.has(k)) {
        seen.add(k);
        unique.push(k);
      }
    }
  }
  if (unique.length > 1) {
    groqKeyCursor = (groqKeyCursor + 1) % unique.length;
    return [...unique.slice(groqKeyCursor), ...unique.slice(0, groqKeyCursor)];
  }
  return unique;
}

export async function getGroqApiKey(preferredKey = '') {
  const keys = await getGroqApiKeys(preferredKey);
  return keys[0] || '';
}

export async function testGroqApiKey(apiKey) {
  const trimmed = (apiKey || '').trim();
  if (!trimmed || !trimmed.startsWith('gsk_')) {
    return {
      ok: false,
      message: 'Lütfen "gsk_" ile başlayan geçerli bir Groq API anahtarı girin.',
    };
  }

  let tId = null;
  try {
    const controller = new AbortController();
    tId = setTimeout(() => controller.abort(), 10000);
    const res = await fetch('https://api.groq.com/openai/v1/models', {
      method: 'GET',
      headers: { Authorization: `Bearer ${trimmed}` },
      signal: controller.signal,
    });
    clearTimeout(tId);
    tId = null;

    if (res.ok) {
      return {
        ok: true,
        message: 'Groq bağlantısı doğrulandı (sohbet ve konuşma tanıma hazır).',
      };
    }

    const errText = await res.text().catch(() => '');
    let msg = `HTTP ${res.status}`;
    try {
      const errJson = JSON.parse(errText);
      msg = errJson?.error?.message || msg;
    } catch (_) {}
    if (res.status === 401 || res.status === 403) {
      return { ok: false, message: `Geçersiz Groq API anahtarı: ${msg}` };
    }
    return { ok: false, message: `Groq bağlantı hatası: ${msg}` };
  } catch (err) {
    if (tId) clearTimeout(tId);
    return {
      ok: false,
      message: `Groq bağlantı hatası: ${err?.message || 'Sunucuya ulaşılamadı.'}`,
    };
  }
}

export async function getGroqChatModels(apiKey) {
  const key = (apiKey || '').trim();
  const preferredOrder = [
    // [web] The Llama models and qwen3-32b were shut down in 2026.
    'openai/gpt-oss-120b',
    'qwen/qwen3.8-27b',
    'openai/gpt-oss-20b',
  ];

  if (cachedGroqModels && cachedGroqModelsKey === key && cachedGroqModels.length > 0) {
    return cachedGroqModels;
  }

  let tId = null;
  try {
    const controller = new AbortController();
    tId = setTimeout(() => controller.abort(), 8000);
    const res = await fetch('https://api.groq.com/openai/v1/models', {
      method: 'GET',
      headers: { Authorization: `Bearer ${key}` },
      signal: controller.signal,
    });
    clearTimeout(tId);
    tId = null;

    if (res.ok) {
      const data = await res.json();
      const excluded = ['whisper', 'tts', 'orpheus', 'playai', 'guard', 'embedding', 'allam', 'arabic', 'compound'];
      const activeIds = (data?.data || [])
        .filter((m) => m && m.id && m.active !== false)
        .map((m) => m.id)
        .filter((id) => !excluded.some((kw) => id.toLowerCase().includes(kw)));

      if (activeIds.length > 0) {
        const ordered = preferredOrder.filter((id) => activeIds.includes(id));
        const remaining = activeIds.filter((id) => !ordered.includes(id));
        const finalModels = [...ordered, ...remaining];
        cachedGroqModels = finalModels;
        cachedGroqModelsKey = key;
        return finalModels;
      }
    }
  } catch (_) {
    if (tId) clearTimeout(tId);
  }

  return preferredOrder;
}

export async function callGroqChatRaw({
  apiKey,
  messages,
  jsonMode = false,
  temperature = 0.4,
  maxTokens,
  timeoutMs = 20000,
  practiceTrialAction = '',
  feature = '', // [web] what the request is for; the server checks Pro and free turns with it
  care = false, // [web] the conversation turned serious
  goals = [], // [web] open practice goals
}) {
  // Always honor the user's own saved Groq key directly so BYOK never consumes shared trial/server quota.
  const explicitKey = String(apiKey || '').trim();
  let personalKey = explicitKey.startsWith('gsk_') ? explicitKey : '';
  if (!personalKey) {
    try {
      const storedKey = (await Storage.getUserGroqApiKey()) || '';
      if (storedKey.trim().startsWith('gsk_')) personalKey = storedKey.trim();
    } catch (_) {}
  }

  const proxy = getAiProxyConfig();
  if (!personalKey && proxy.enabled) {
    const proxyRes = await callGroqChatViaProxy({
      messages,
      jsonMode,
      temperature,
      maxTokens,
      timeoutMs,
      practiceTrialAction,
      feature,
      care,
      goals,
    });
    if (proxyRes?.ok || proxyRes?.quotaExceeded) {
      return proxyRes;
    }
    const fallbackKeys = await getGroqApiKeys(apiKey);
    if (fallbackKeys.length === 0) {
      return proxyRes || { ok: false, badKey: false, detail: 'AI Proxy bağlantı hatası' };
    }
  }

  // [web] With the user's own key nothing passes our server, so its safety rules run here.
  const ask = (toSend, json) => askGroqDirectly({ apiKey: personalKey || apiKey, messages: toSend, jsonMode: json, temperature, maxTokens, timeoutMs });
  return feature === 'talk' ? answerSafely({ messages, json: jsonMode, care, goals, ask }) : ask(messages, jsonMode);
}

async function askGroqDirectly({ apiKey, messages, jsonMode, temperature, maxTokens, timeoutMs }) {
  const keyPool = await getGroqApiKeys(apiKey);
  if (keyPool.length === 0) {
    return { ok: false, badKey: true, detail: 'No valid Groq API key found.' };
  }

  let lastError = '';
  let sawOnlyAuthErrors = true;
  for (const activeKey of keyPool) {
    const modelsToTry = (await getGroqChatModels(activeKey)).slice(0, 4);
    for (const modelName of modelsToTry) {
      let tryJsonFormat = Boolean(jsonMode);
      for (let attempt = 0; attempt < 2; attempt++) {
        let tId = null;
        try {
          const controller = new AbortController();
          tId = setTimeout(() => controller.abort(), timeoutMs);
          const body = { model: modelName, messages, temperature };
          if (tryJsonFormat) body.response_format = { type: 'json_object' };
          if (maxTokens) body.max_completion_tokens = maxTokens + 500; // hidden reasoning counts too
          if (modelName.startsWith('openai/gpt-oss')) Object.assign(body, { reasoning_effort: 'low', include_reasoning: false });
          if (modelName.startsWith('qwen/')) body.reasoning_effort = 'none';

          const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${activeKey}`,
            },
            body: JSON.stringify(body),
            signal: controller.signal,
          });
          clearTimeout(tId);
          tId = null;

          if (res.ok) {
            const data = await res.json();
            const content = data?.choices?.[0]?.message?.content;
            if (content && content.trim()) {
              return { ok: true, content: content.trim(), model: modelName };
            }
          }

          const errText = await res.text().catch(() => '');
          let msg = `HTTP ${res.status}`;
          try {
            const errJson = JSON.parse(errText);
            msg = errJson?.error?.message || msg;
          } catch (_) {}
          lastError = `${modelName}: ${msg}`;

          if (res.status === 401 || res.status === 403 || res.status === 429) {
            if (res.status === 429) sawOnlyAuthErrors = false;
            break;
          }
          sawOnlyAuthErrors = false;
          if (res.status === 400 && tryJsonFormat) {
            tryJsonFormat = false;
            continue;
          }
          break;
        } catch (err) {
          if (tId) clearTimeout(tId);
          sawOnlyAuthErrors = false;
          lastError = `${modelName}: ${err?.message || 'request failed'}`;
          break;
        }
      }
    }
  }

  return {
    ok: false,
    badKey: sawOnlyAuthErrors,
    detail: lastError || 'Groq request failed.',
  };
}
