// src/services/voiceConsent.js - Consent-Gated Partner Voice Cloning & Listening Voice Selection
import Storage from './storage';
import { getAiProxyConfig, getAiProxyHeaders } from './ai/clients/proxy';

const CHOICE_KEY_PREFIX = '@lingua_listening_voice_v1_';
const PILOT_HANDLES = new Set(['elifece', 'mustafa']);

let activeVoiceState = {
  mode: 'ai', // 'ai' | 'clone'
  requesterKey: '',
  requesterUsername: '',
  voiceOwnerKey: '',
  voiceOwnerDisplay: '',
  isPro: false,
};

const listeners = new Set();
const consentCheckCache = new Map();

function notifyListeners() {
  for (const cb of listeners) {
    try {
      cb({ ...activeVoiceState });
    } catch (_) {}
  }
}

/**
 * Normalizes usernames across spacing, underscores, dots, and Turkish I/i variants.
 */
export function normalizePilotHandle(val) {
  return String(val || '')
    .trim()
    .replace(/İ/g, 'I')
    .replace(/ı/g, 'i')
    .toLowerCase()
    .replace(/[\s_.-]+/g, '');
}

export function isPilotUser(username) {
  return PILOT_HANDLES.has(normalizePilotHandle(username));
}

export function isPilotPair(u1, u2) {
  const pair = [normalizePilotHandle(u1), normalizePilotHandle(u2)].sort().join(':');
  return pair === 'elifece:mustafa';
}

export function getPilotPartnerDisplay(myUsername) {
  const key = normalizePilotHandle(myUsername);
  if (key === 'mustafa') return 'Elif Ece';
  if (key === 'elifece') return 'Mustafa';
  return '';
}

export function subscribeListeningVoice(listener) {
  if (typeof listener !== 'function') return () => {};
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getActiveListeningVoice() {
  return { ...activeVoiceState };
}

export function clearListeningVoiceChoice() {
  activeVoiceState = {
    mode: 'ai',
    requesterKey: '',
    requesterUsername: '',
    voiceOwnerKey: '',
    voiceOwnerDisplay: '',
    isPro: false,
  };
  consentCheckCache.clear();
  notifyListeners();
}

/**
 * Loads the persisted listening voice choice for the signed-in user.
 */
export async function loadListeningVoiceChoice(username, isPro = false) {
  const cleanUser = String(username || '').trim();
  const meKey = normalizePilotHandle(cleanUser);
  if (!meKey || !isPilotUser(cleanUser) || !isPro) {
    activeVoiceState = {
      mode: 'ai',
      requesterKey: meKey,
      requesterUsername: cleanUser,
      voiceOwnerKey: '',
      voiceOwnerDisplay: '',
      isPro: Boolean(isPro),
    };
    notifyListeners();
    return { ...activeVoiceState };
  }

  const saved = await Storage.get(`${CHOICE_KEY_PREFIX}${meKey}`, null).catch(() => null);
  if (
    saved &&
    saved.mode === 'clone' &&
    saved.voiceOwnerKey &&
    saved.voiceOwnerKey !== meKey &&
    isPilotUser(saved.voiceOwnerKey)
  ) {
    activeVoiceState = {
      mode: 'clone',
      requesterKey: meKey,
      requesterUsername: cleanUser,
      voiceOwnerKey: normalizePilotHandle(saved.voiceOwnerKey),
      voiceOwnerDisplay: String(saved.voiceOwnerDisplay || saved.voiceOwnerKey),
      isPro: true,
    };
  } else {
    activeVoiceState = {
      mode: 'ai',
      requesterKey: meKey,
      requesterUsername: cleanUser,
      voiceOwnerKey: '',
      voiceOwnerDisplay: '',
      isPro: true,
    };
  }
  notifyListeners();
  return { ...activeVoiceState };
}

/**
 * Persists and broadcasts the user's selected listening voice ('ai' or 'clone').
 */
export async function setListeningVoiceChoice(username, choice = { mode: 'ai' }, isPro = true) {
  const cleanUser = String(username || '').trim();
  const meKey = normalizePilotHandle(cleanUser);
  const nextClone =
    Boolean(isPro) &&
    choice?.mode === 'clone' &&
    choice?.voiceOwnerKey &&
    normalizePilotHandle(choice.voiceOwnerKey) !== meKey &&
    isPilotUser(choice.voiceOwnerKey);

  activeVoiceState = nextClone
    ? {
        mode: 'clone',
        requesterKey: meKey,
        requesterUsername: cleanUser,
        voiceOwnerKey: normalizePilotHandle(choice.voiceOwnerKey),
        voiceOwnerDisplay: String(choice.voiceOwnerDisplay || choice.voiceOwnerKey),
        isPro: true,
      }
    : {
        mode: 'ai',
        requesterKey: meKey,
        requesterUsername: cleanUser,
        voiceOwnerKey: '',
        voiceOwnerDisplay: '',
        isPro: Boolean(isPro),
      };

  if (meKey) {
    await Storage.set(`${CHOICE_KEY_PREFIX}${meKey}`, activeVoiceState).catch(() => {});
  }
  notifyListeners();
  return { ...activeVoiceState };
}

export async function fetchVoiceConsentStatus(myUsername, partnerUsername = '') {
  const proxy = getAiProxyConfig();
  if (!proxy.enabled || !isPilotUser(myUsername)) {
    return {
      ok: false,
      pilotEnabled: false,
      approvedVoices: [],
      incomingRequests: [],
      outgoingToPartner: { status: 'none' },
      incomingFromPartner: { status: 'none' },
    };
  }
  try {
    const headers = await getAiProxyHeaders();
    if (!headers?.Authorization) {
      return { ok: false, pilotEnabled: false, approvedVoices: [], incomingRequests: [] };
    }
    const qs = `username=${encodeURIComponent(String(myUsername || '').trim())}&partner=${encodeURIComponent(String(partnerUsername || '').trim())}`;
    const res = await fetch(`${proxy.url}/api/voice-consent/status?${qs}`, {
      method: 'GET',
      headers,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json?.ok) {
      return { ok: false, pilotEnabled: false, approvedVoices: [], incomingRequests: [] };
    }

    // Auto-reset active clone selection if access was revoked on server
    if (
      activeVoiceState.mode === 'clone' &&
      activeVoiceState.requesterKey === normalizePilotHandle(myUsername)
    ) {
      const stillApproved = (json.approvedVoices || []).some(
        (v) => normalizePilotHandle(v.ownerKey) === activeVoiceState.voiceOwnerKey && v.status === 'approved'
      );
      if (!stillApproved) {
        await setListeningVoiceChoice(myUsername, { mode: 'ai' }, activeVoiceState.isPro);
      }
    }

    return json;
  } catch (_) {
    return { ok: false, pilotEnabled: false, approvedVoices: [], incomingRequests: [] };
  }
}

export async function requestVoiceAccess(myUsername, targetOwnerUsername) {
  const proxy = getAiProxyConfig();
  if (!proxy.enabled) return { ok: false, detail: 'Proxy disabled' };
  try {
    const headers = await getAiProxyHeaders();
    if (!headers?.Authorization) return { ok: false, detail: 'Not signed in' };
    const res = await fetch(`${proxy.url}/api/voice-consent/request`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        requesterUsername: myUsername,
        targetOwnerUsername,
      }),
    });
    return await res.json().catch(() => ({ ok: false }));
  } catch (err) {
    return { ok: false, detail: err?.message || 'Request failed' };
  }
}

export async function respondVoiceAccess(ownerUsername, requesterUsername, decision) {
  const proxy = getAiProxyConfig();
  if (!proxy.enabled) return { ok: false, detail: 'Proxy disabled' };
  try {
    const headers = await getAiProxyHeaders();
    if (!headers?.Authorization) return { ok: false, detail: 'Not signed in' };
    const res = await fetch(`${proxy.url}/api/voice-consent/respond`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        ownerUsername,
        requesterUsername,
        decision, // 'approve' | 'revoke'
      }),
    });
    const json = await res.json().catch(() => ({ ok: false }));
    consentCheckCache.clear();
    return json;
  } catch (err) {
    return { ok: false, detail: err?.message || 'Respond failed' };
  }
}

/**
 * Verifies recent server consent before playing cached audio so revocations take effect immediately.
 */
export async function verifyPartnerVoiceConsentLive(requesterUsername, voiceOwnerKey) {
  const reqKey = normalizePilotHandle(requesterUsername);
  const ownerKey = normalizePilotHandle(voiceOwnerKey);
  if (!reqKey || !ownerKey) return false;
  const cacheKey = `${ownerKey}___${reqKey}`;
  const cached = consentCheckCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < 8000) {
    return cached.approved;
  }
  const snap = await fetchVoiceConsentStatus(requesterUsername, voiceOwnerKey);
  const approved = Boolean(
    snap?.ok &&
      Array.isArray(snap.approvedVoices) &&
      snap.approvedVoices.some((v) => normalizePilotHandle(v.ownerKey) === ownerKey && v.status === 'approved')
  );
  consentCheckCache.set(cacheKey, { approved, ts: Date.now() });
  if (!approved) {
    await setListeningVoiceChoice(requesterUsername, { mode: 'ai' }, activeVoiceState.isPro);
  }
  return approved;
}

/**
 * Synthesizes speech using an approved partner's cloned Voicebox voice.
 */
export async function synthesizeApprovedPartnerVoice(text, langCode = 'en', { requesterUsername, voiceOwnerUsername } = {}) {
  const proxy = getAiProxyConfig();
  if (!proxy.enabled || !text) return { ok: false };
  try {
    const headers = await getAiProxyHeaders();
    if (!headers?.Authorization) return { ok: false };
    const res = await fetch(`${proxy.url}/api/ai/voice-clone/tts`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        input: String(text).trim().slice(0, 260),
        targetLang: langCode === 'tr' ? 'tr' : 'en',
        speakerUsername: requesterUsername || '',
        voiceOwnerUsername: voiceOwnerUsername || '',
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.status === 403 && json?.code === 'VOICE_CONSENT_REQUIRED') {
      consentCheckCache.delete(`${normalizePilotHandle(voiceOwnerUsername)}___${normalizePilotHandle(requesterUsername)}`);
      await setListeningVoiceChoice(requesterUsername, { mode: 'ai' }, activeVoiceState.isPro);
      return { ok: false, revoked: true, code: json.code };
    }
    if (res.ok && json?.ok && json?.audioBase64) {
      consentCheckCache.set(
        `${normalizePilotHandle(voiceOwnerUsername)}___${normalizePilotHandle(requesterUsername)}`,
        { approved: true, ts: Date.now() }
      );
      return { ok: true, audioBase64: json.audioBase64 };
    }
    return { ok: false, code: json?.code || `HTTP_${res.status}`, error: json?.detail || '' };
  } catch (err) {
    return { ok: false, error: err?.message || 'network_error' };
  }
}

let _voiceboxHealthCache = { ts: 0, available: null, reason: '' };

/**
 * Checks whether the Voicebox backend terminal / tunnel is currently reachable.
 */
export async function checkVoiceboxAvailable(forceRefresh = false) {
  if (!forceRefresh && _voiceboxHealthCache.ts && Date.now() - _voiceboxHealthCache.ts < 12000) {
    return {
      ok: _voiceboxHealthCache.available !== null,
      available: Boolean(_voiceboxHealthCache.available),
      reason: _voiceboxHealthCache.reason || '',
    };
  }
  const proxy = getAiProxyConfig();
  if (!proxy.enabled) {
    _voiceboxHealthCache = { ts: Date.now(), available: false, reason: 'proxy_disabled' };
    return { ok: false, available: false, reason: 'proxy_disabled' };
  }
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 3000) : null;
  try {
    const headers = await getAiProxyHeaders();
    if (!headers?.Authorization) {
      return { ok: false, available: false, reason: 'not_signed_in' };
    }
    const res = await fetch(`${proxy.url}/api/voice-clone/health`, {
      method: 'GET',
      headers,
      ...(controller ? { signal: controller.signal } : {}),
    });
    const json = await res.json().catch(() => ({}));
    const available = Boolean(res.ok && json?.ok && json?.available);
    const reason = String(json?.reason || (!res.ok ? `http_${res.status}` : ''));
    _voiceboxHealthCache = { ts: Date.now(), available, reason };
    return { ok: Boolean(res.ok && json?.ok), available, reason };
  } catch (err) {
    const reason = String(err?.message || 'network_error');
    _voiceboxHealthCache = { ts: Date.now(), available: false, reason };
    return { ok: false, available: false, reason };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
