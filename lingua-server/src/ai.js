// AI routes. All need a signed-in account with a verified e-mail and count against its limits.
const express = require('express');
const logger = require('./logger');
const { ApiError, route, text } = require('./http');

const GROQ_MODELS = ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'meta-llama/llama-4-scout-17b-16e-instruct', 'qwen/qwen3-32b'];
const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash'];
const GROQ = 'https://api.groq.com/openai/v1';

function tiersFrom(env) {
  const n = (name, fallback) => Number(env[name]) || fallback;
  return {
    free: {
      perMinute: 12, maxTokens: 600, maxAudioBytes: 2 * 1024 * 1024, maxAudioSec: 45,
      daily: { chat: n('FREE_DAILY_CHAT_LIMIT', 25), whisper: n('FREE_DAILY_WHISPER_LIMIT', 8), tts: n('FREE_DAILY_TTS_LIMIT', 5), gemini: n('FREE_DAILY_GEMINI_LIMIT', 5) },
    },
    pro: {
      perMinute: 40, maxTokens: 1200, maxAudioBytes: 5 * 1024 * 1024, maxAudioSec: 120,
      daily: { chat: 300, whisper: 100, tts: 60, gemini: 60 },
    },
  };
}

function createAiRouter({ db, config, auth, trials, fetchImpl, now, env = process.env }) {
  const router = express.Router();
  const jsonSmall = express.json({ limit: '256kb' });
  const jsonAudio = express.json({ limit: '7mb' });
  const tiers = tiersFrom(env);
  const minutes = new Map(); // uid -> { count, resetAt }

  async function isPro(uid) {
    const sub = (await db.collection('subscriptions').doc(uid).get()).data();
    return Boolean(sub?.isPro && (!sub.proExpiresAt || new Date(sub.proExpiresAt).getTime() > now()));
  }

  // Per user: a short-term limit in memory, and a daily one in Firestore that survives restarts.
  const quota = (feature) => route(async (req, res, next) => {
    const at = now();
    const pro = await isPro(req.uid);
    const tier = pro ? tiers.pro : tiers.free;
    if (minutes.size > 5000) for (const [k, v] of minutes) if (v.resetAt <= at) minutes.delete(k);
    const minute = minutes.get(req.uid)?.resetAt > at ? minutes.get(req.uid) : { count: 0, resetAt: at + 60_000 };
    if (minute.count >= tier.perMinute) {
      throw new ApiError(429, 'RATE_LIMIT_EXCEEDED', 'Çok hızlı istek gönderdiniz. Lütfen birkaç saniye bekleyip tekrar deneyin.', { retryAfterSec: Math.ceil((minute.resetAt - at) / 1000) });
    }
    minute.count += 1;
    minutes.set(req.uid, minute);

    const day = new Date(at).toISOString().slice(0, 10);
    const ref = db.collection('ai_usage').doc(`${req.uid}_${day}`);
    const limit = tier.daily[feature];
    const used = await db.runTransaction(async (tx) => {
      const count = Number((await tx.get(ref)).data()?.[feature] || 0);
      if (count < limit) tx.set(ref, { [feature]: count + 1, expiresAtMs: Date.parse(day) + 48 * 3_600_000 }, { merge: true });
      return count;
    });
    if (used >= limit) {
      throw new ApiError(429, 'QUOTA_EXCEEDED', 'Günlük yapay zeka kullanım limitinize ulaştınız. Yarın devam edebilirsiniz.', { feature, limit, used });
    }
    res.setHeader('X-RateLimit-Remaining', String(limit - used - 1));
    req.isPro = pro;
    req.tier = tier;
    next();
  });

  const trialUsedUp = (practiceTrial) => new ApiError(429, 'PRACTICE_TRIAL_EXCEEDED',
    `${practiceTrial.limit} ücretsiz pratik deneme hakkınız doldu. Kendi ücretsiz Groq anahtarınızı bağlayarak devam edebilirsiniz.`, { practiceTrial });
  const trialMode = (req) => (req.isPro ? '' : String(req.get('x-practice-trial') || '').trim().toLowerCase());

  let cursor = 0;
  /** Tries each server key in turn while the reason is the key itself (refused or over its limit). */
  async function groq(path, makeInit) {
    let last = 0;
    cursor += 1;
    for (let i = 0; i < config.groqKeys.length; i += 1) {
      const key = config.groqKeys[(cursor + i) % config.groqKeys.length];
      try {
        const init = makeInit();
        const res = await fetchImpl(`${GROQ}${path}`, {
          method: 'POST', ...init, headers: { ...init.headers, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(30000),
        });
        if (res.ok || ![401, 403, 429].includes(res.status)) return res;
        last = res.status;
      } catch { last = 'NETWORK'; }
    }
    return { ok: false, status: last };
  }

  const failed = (what, status) => {
    logger.warn('ai_failed', { what, status });
    return new ApiError(502, 'AI_UNAVAILABLE', 'Yapay zeka servisi şu anda yanıt vermiyor. Lütfen tekrar deneyin.');
  };

  router.get('/trial-status', auth.requireMember, route(async (req, res) => {
    res.json({ ok: true, isPro: await isPro(req.uid), ...(await trials.getTrialStatus(req.uid)) });
  }));

  router.post('/groq/chat', auth.requireMember, jsonSmall, quota('chat'), route(async (req, res) => {
    const consume = trialMode(req) === 'consume';
    if (consume) {
      const status = await trials.getTrialStatus(req.uid);
      if (status.exhausted) throw trialUsedUp(status);
    }
    const { messages, jsonMode, temperature, models, max_tokens: wanted } = req.body || {};
    if (!Array.isArray(messages) || !messages.length || !messages.every((m) => typeof m?.content === 'string' && ['system', 'user', 'assistant'].includes(m.role))) {
      throw new ApiError(400, 'INVALID_MESSAGES', 'Geçersiz mesaj.');
    }
    if (messages.length > 24 || messages.reduce((sum, m) => sum + m.content.length, 0) > 12000) {
      throw new ApiError(400, 'PROMPT_TOO_LONG', 'Mesaj geçmişi çok uzun. Lütfen yeni bir sohbet başlatın.');
    }
    const picked = Array.isArray(models) ? models.filter((m) => GROQ_MODELS.includes(m)) : [];
    const maxTokens = Math.min(req.tier.maxTokens, Math.max(32, Number(wanted) || req.tier.maxTokens));
    let status = 0;
    for (const model of picked.length ? picked : GROQ_MODELS) {
      for (const json of jsonMode ? [true, false] : [false]) {
        const reply = await groq('/chat/completions', () => ({
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model, max_tokens: maxTokens, temperature: Math.min(1.2, Math.max(0, Number(temperature ?? 0.4) || 0)),
            messages: messages.map(({ role, content }) => ({ role, content })),
            ...(json ? { response_format: { type: 'json_object' } } : {}),
          }),
        }));
        status = reply.status;
        const content = reply.ok ? (await reply.json().catch(() => null))?.choices?.[0]?.message?.content?.trim() : '';
        if (content) {
          const practiceTrial = consume ? await trials.consumeTrial(req.uid) : null;
          return res.json({ ok: true, content, model, maxTokensApplied: maxTokens, ...(practiceTrial ? { practiceTrial } : {}) });
        }
        if (reply.status !== 400) break; // only a refused JSON format is worth repeating
      }
    }
    throw failed('chat', status);
  }));

  router.post('/groq/whisper', auth.requireMember, jsonAudio, quota('whisper'), route(async (req, res) => {
    if (['check', 'consume'].includes(trialMode(req))) {
      const status = await trials.getTrialStatus(req.uid);
      if (status.exhausted) throw trialUsedUp(status);
    }
    const { audioBase64, durationSec, language, prompt, model } = req.body || {};
    if (typeof audioBase64 !== 'string' || !audioBase64) throw new ApiError(400, 'AUDIO_REQUIRED', 'Ses kaydı bulunamadı.');
    const audio = Buffer.from(audioBase64.slice(audioBase64.indexOf(',') + 1), 'base64');
    if (Number(durationSec) > req.tier.maxAudioSec) throw new ApiError(400, 'AUDIO_TOO_LONG', `Ses kaydı en fazla ${req.tier.maxAudioSec} saniye olabilir.`);
    if (audio.length > req.tier.maxAudioBytes) throw new ApiError(413, 'AUDIO_TOO_LARGE', 'Ses kaydı çok büyük. Lütfen daha kısa bir kayıt gönderin.');
    const reply = await groq('/audio/transcriptions', () => {
      const form = new FormData();
      form.append('file', new Blob([audio], { type: text(req.body.mimeType, 60) || 'audio/mp4' }), text(req.body.filename, 60) || 'voice.m4a');
      form.append('model', model === 'whisper-large-v3' ? model : 'whisper-large-v3-turbo');
      form.append('response_format', 'verbose_json');
      if (language) form.append('language', String(language).slice(0, 10));
      if (prompt) form.append('prompt', String(prompt).slice(0, 300));
      return { body: form };
    });
    if (!reply.ok) throw failed('whisper', reply.status);
    const data = await reply.json();
    const heard = String(data?.language || '').trim().toLowerCase();
    res.json({ ok: true, text: String(data?.text || '').trim(), ...(heard ? { language: heard } : {}) });
  }));

  router.post('/groq/tts', auth.requireMember, jsonSmall, quota('tts'), route(async (req, res) => {
    const input = text(req.body?.input, 300);
    if (!input) throw new ApiError(400, 'INPUT_REQUIRED', 'Metin bulunamadı.');
    const format = ['wav', 'mp3'].includes(req.body?.response_format) ? req.body.response_format : 'wav';
    const reply = await groq('/audio/speech', () => ({
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'canopylabs/orpheus-v1-english', voice: text(req.body?.voice, 30) || 'troy', input, response_format: format }),
    }));
    if (!reply.ok) throw failed('tts', reply.status);
    res.json({ ok: true, audioBase64: `data:audio/${format};base64,${Buffer.from(await reply.arrayBuffer()).toString('base64')}` });
  }));

  router.post('/gemini/generate', auth.requireMember, jsonAudio, quota('gemini'), route(async (req, res) => {
    if (!config.geminiKey) throw new ApiError(503, 'GEMINI_NOT_CONFIGURED', 'Bu özellik şu anda kullanılamıyor.');
    const { body } = req.body || {};
    if (!Array.isArray(body?.contents)) throw new ApiError(400, 'INVALID_MESSAGES', 'Geçersiz istek.');
    const model = GEMINI_MODELS.includes(req.body.model) ? req.body.model : GEMINI_MODELS[0];
    const safe = { contents: body.contents };
    for (const key of ['systemInstruction', 'system_instruction', 'safetySettings']) if (body[key]) safe[key] = body[key];
    safe.generationConfig = { ...body.generationConfig, maxOutputTokens: Math.min(req.tier.maxTokens, Number(body.generationConfig?.maxOutputTokens) || req.tier.maxTokens) };
    const reply = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.geminiKey },
      body: JSON.stringify(safe),
      signal: AbortSignal.timeout(30000),
    }).catch(() => ({ ok: false, status: 'NETWORK' }));
    if (!reply.ok) throw failed('gemini', reply.status);
    res.json(await reply.json());
  }));

  // Voice cloning is not part of the web version.
  router.post('/voice-clone/tts', auth.requireMember, (_req, _res, next) => next(new ApiError(403, 'VOICE_CLONE_NOT_ALLOWED', 'Bu özellik web sürümünde yok.')));

  return router;
}

module.exports = { createAiRouter };
