// src/services/ai/clients/proxy.js - Backend AI Proxy Client (Firebase ID Token + Auto-Retry + Network Speed Telemetry)
import { auth } from '../../firebase.js';
import * as FileSystem from 'expo-file-system/legacy';
import { detectBase64Audio } from '../../../../web/lib/audioFormat.mjs'; // [web]
import { reportNetworkTiming } from '../../networkQuality.js';

const FRIENDLY_NET_MSG = {
  tr: 'İnternet bağlantısı zayıf görünüyor. Lütfen tekrar deneyin.',
  en: 'Your internet connection looks weak. Please try again.',
  es: 'Tu conexión a internet parece débil. Inténtalo de nuevo.',
  de: 'Deine Internetverbindung wirkt schwach. Bitte versuche es erneut.',
  fr: 'Votre connexion internet semble faible. Veuillez réessayer.',
  it: 'La tua connessione sembra debole. Riprova.',
  pt: 'Sua conexão parece fraca. Tente novamente.',
  ru: 'Слабое подключение к интернету. Попробуйте ещё раз.',
  ar: 'يبدو أن اتصال الإنترنت ضعيف. يرجى المحاولة مرة أخرى.',
};

export function formatFriendlyNetworkError(rawDetail = '', lang = 'en') {
  const txt = String(rawDetail || '').trim();
  const low = txt.toLowerCase();
  const isNetworkLike =
    !txt ||
    low.includes('fetch') ||
    low.includes('network') ||
    low.includes('abort') ||
    low.includes('timeout') ||
    low.includes('timed out') ||
    low.includes('econn') ||
    low.includes('socket') ||
    low.includes('enotfound') ||
    low.includes('offline') ||
    low.includes('proxy') ||
    /^http\s*5\d\d/i.test(txt) ||
    low.includes('failed to');
  if (isNetworkLike) {
    return FRIENDLY_NET_MSG[lang] || FRIENDLY_NET_MSG.en;
  }
  return txt;
}

function isTransientNetworkError(errOrStatus) {
  if (typeof errOrStatus === 'number') return errOrStatus >= 500 || errOrStatus === 408;
  const low = String(errOrStatus?.message || errOrStatus || '').toLowerCase();
  return (
    low.includes('network') ||
    low.includes('fetch') ||
    low.includes('abort') ||
    low.includes('timeout') ||
    low.includes('socket') ||
    low.includes('econn')
  );
}

export function getAiProxyConfig() {
  const url = String(process.env.EXPO_PUBLIC_AI_PROXY_URL || '').trim().replace(/\/$/, '');
  const secret = String(process.env.EXPO_PUBLIC_AI_PROXY_SECRET || '').trim();
  const headers = { 'Content-Type': 'application/json' };
  if (secret) headers['X-App-Secret'] = secret;
  return { enabled: Boolean(url), url, headers };
}

export async function getAiProxyHeaders(forceRefresh = false) {
  const proxy = getAiProxyConfig();
  const headers = { ...proxy.headers };
  try {
    if (auth && typeof auth.authStateReady === 'function') {
      await auth.authStateReady();
    }
    if (!auth?.currentUser) {
      try {
        const FirebaseService = require('../../firebaseService').default;
        if (FirebaseService?.ensureSignedInFirebaseAuth) {
          await FirebaseService.ensureSignedInFirebaseAuth();
        }
      } catch (_) { }
    }
    if (auth?.currentUser && typeof auth.currentUser.getIdToken === 'function') {
      const idToken = await auth.currentUser.getIdToken(forceRefresh);
      if (idToken) headers.Authorization = `Bearer ${idToken}`;
    }
  } catch (_) { }
  return headers;
}

export async function fetchPracticeTrialStatusViaProxy(timeoutMs = 10000) {
  const proxy = getAiProxyConfig();
  if (!proxy.enabled) return null;
  let tId = null;
  try {
    const headers = await getAiProxyHeaders();
    if (!headers.Authorization) return null;
    const controller = new AbortController();
    tId = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(`${proxy.url}/api/ai/trial-status`, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    clearTimeout(tId);
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    return data && data.ok ? data : null;
  } catch (_) {
    if (tId) clearTimeout(tId);
    return null;
  }
}

export async function callGroqChatViaProxy({
  messages,
  jsonMode = false,
  temperature = 0.4,
  maxTokens,
  timeoutMs = 22000,
  practiceTrialAction = '',
}) {
  const proxy = getAiProxyConfig();
  if (!proxy.enabled) return null;

  for (let attempt = 0; attempt < 2; attempt++) {
    let tId = null;
    const startedAt = Date.now();
    try {
      const headers = await getAiProxyHeaders();
      if (!headers.Authorization) return null;
      if (practiceTrialAction) {
        headers['X-Practice-Trial'] = practiceTrialAction;
      }
      const controller = new AbortController();
      tId = setTimeout(() => controller.abort(), timeoutMs);
      const proxyRes = await fetch(`${proxy.url}/api/ai/groq/chat`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          messages,
          jsonMode,
          temperature,
          ...(maxTokens ? { max_tokens: maxTokens } : {}),
        }),
        signal: controller.signal,
      });
      clearTimeout(tId);
      reportNetworkTiming(Date.now() - startedAt, proxyRes.status >= 500);
      if (proxyRes.status === 401) return null;
      if (isTransientNetworkError(proxyRes.status) && attempt === 0) {
        await new Promise((r) => setTimeout(r, 1200));
        continue;
      }
      const data = await proxyRes.json().catch(() => ({}));
      if (proxyRes.ok && data?.ok && data?.content) {
        return {
          ok: true,
          content: String(data.content).trim(),
          ...(data.practiceTrial ? { practiceTrial: data.practiceTrial } : {}),
        };
      }
      if (proxyRes.status === 429 || data?.code === 'PRACTICE_TRIAL_EXCEEDED' || data?.code === 'QUOTA_EXCEEDED' || data?.code === 'RATE_LIMIT_EXCEEDED') {
        const trialExhausted = data?.code === 'PRACTICE_TRIAL_EXCEEDED';
        return {
          ok: false,
          quotaExceeded: true,
          trialExhausted,
          ...(data?.practiceTrial ? { practiceTrial: data.practiceTrial } : {}),
          // [web] The server's own text may tell people to buy Pro, which the web does not sell.
          detail:
            (!/\bpro\b/i.test(data?.error || '') && data?.error) ||
            'Günlük yapay zeka kullanım limitinize ulaştınız. Yarın devam edebilirsiniz. Pro web’de yakında.',
        };
      }
      return {
        ok: false,
        badKey: Boolean(data?.badKey),
        detail: data?.error || data?.detail || `HTTP ${proxyRes.status}`,
      };
    } catch (err) {
      if (tId) clearTimeout(tId);
      reportNetworkTiming(Date.now() - startedAt, true);
      if (attempt === 0 && isTransientNetworkError(err)) {
        await new Promise((r) => setTimeout(r, 1200));
        continue;
      }
      return {
        ok: false,
        badKey: false,
        networkError: true,
        detail: formatFriendlyNetworkError(err?.message || '', 'tr'),
      };
    }
  }
  return { ok: false, badKey: false, networkError: true, detail: formatFriendlyNetworkError('', 'tr') };
}

export async function callGroqWhisperViaProxy({
  audioUri = '',
  audioBase64 = '',
  mimeType = 'audio/mp4',
  language = '',
  prompt = '',
  durationSec = 0,
  model = 'whisper-large-v3-turbo',
  timeoutMs = 24000,
  practiceTrialAction = '',
}) {
  const proxy = getAiProxyConfig();
  if (!proxy.enabled) return null;
  let b64 = audioBase64;
  try {
    if (!b64 && audioUri) {
      b64 = await FileSystem.readAsStringAsync(audioUri, {
        encoding: FileSystem.EncodingType?.Base64 || 'base64',
      });
    }
  } catch (_) { }
  if (!b64) return { ok: false, detail: 'Empty audio payload' };

  for (let attempt = 0; attempt < 2; attempt++) {
    let tId = null;
    const startedAt = Date.now();
    try {
      const headers = await getAiProxyHeaders();
      if (!headers.Authorization) return null;
      if (practiceTrialAction) {
        headers['X-Practice-Trial'] = practiceTrialAction;
      }
      const controller = new AbortController();
      tId = setTimeout(() => controller.abort(), timeoutMs);
      const res = await fetch(`${proxy.url}/api/ai/groq/whisper`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          audioBase64: b64,
          mimeType,
          language,
          prompt,
          durationSec,
          model,
          ...(detectBase64Audio(b64) || {}), // [web] real mimeType + filename of the browser recording
        }),
        signal: controller.signal,
      });
      clearTimeout(tId);
      reportNetworkTiming(Date.now() - startedAt, res.status >= 500);
      if (res.status === 401) return null;
      if (isTransientNetworkError(res.status) && attempt === 0) {
        await new Promise((r) => setTimeout(r, 1200));
        continue;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok) {
        return {
          ok: true,
          text: String(data.text || '').trim(),
          language: String(data.language || '').trim().toLowerCase(),
        };
      }
      if (res.status === 429 || data?.code === 'PRACTICE_TRIAL_EXCEEDED' || data?.code === 'QUOTA_EXCEEDED' || data?.code === 'RATE_LIMIT_EXCEEDED') {
        const trialExhausted = data?.code === 'PRACTICE_TRIAL_EXCEEDED';
        return {
          ok: false,
          quotaExceeded: true,
          trialExhausted,
          ...(data?.practiceTrial ? { practiceTrial: data.practiceTrial } : {}),
          // [web] The server's own text may tell people to buy Pro, which the web does not sell.
          detail:
            (!/\bpro\b/i.test(data?.error || '') && data?.error) ||
            'Günlük sesli pratik limitinize ulaştınız. Lütfen yarın tekrar deneyin. Pro web’de yakında.',
        };
      }
      return { ok: false, detail: data?.error || data?.detail || `HTTP ${res.status}` };
    } catch (err) {
      if (tId) clearTimeout(tId);
      reportNetworkTiming(Date.now() - startedAt, true);
      if (attempt === 0 && isTransientNetworkError(err)) {
        await new Promise((r) => setTimeout(r, 1200));
        continue;
      }
      return { ok: false, networkError: true, detail: formatFriendlyNetworkError(err?.message || '', 'tr') };
    }
  }
  return { ok: false, networkError: true, detail: formatFriendlyNetworkError('', 'tr') };
}

export async function callGeminiViaProxy(body, model = 'gemini-2.5-flash', timeoutMs = 12000) {
  const proxy = getAiProxyConfig();
  if (!proxy.enabled) return null;
  try {
    const headers = await getAiProxyHeaders();
    if (!headers.Authorization) return null;
    const controller = new AbortController();
    const tId = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(`${proxy.url}/api/ai/gemini/generate`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ model, body }),
      signal: controller.signal,
    });
    clearTimeout(tId);
    if (res.ok) {
      return await res.json();
    }
    return null;
  } catch (_) {
    return null;
  }
}
