// AI routes. All need a signed-in account with a verified e-mail and count against its limits.
const express = require('express');
const logger = require('./logger');
const { ApiError, route, text } = require('./http');
const { answerSafely, crisisIn, inCare, replyOf } = require('./safety');

// Groq retires models (the Llama ones and qwen3-32b ended in July and August 2026), so GROQ_CHAT_MODELS can replace this
// list without a code change. See https://console.groq.com/docs/deprecations
const GROQ_MODELS = ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b'];
const GEMINI_MODEL = 'gemini-3.5-flash-lite';
/** Keeps hidden reasoning short; what a model still spends on it is added to the answer's allowance. */
const thinking = (model) => (model.startsWith('openai/gpt-oss') ? { reasoning_effort: 'low', include_reasoning: false } : model.startsWith('qwen/') ? { reasoning_effort: 'none' } : {});
const THINKING_TOKENS = 500;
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

// What a chat request is for. The browser names it, and the name decides what is allowed, so a wrong name gains nothing:
// conversations use up free turns, Pro tools need Pro, and the free tools take one short question only.
const PRO_TOOLS = new Set(['translate', 'examples', 'wordPack', 'coach', 'scenarioBuilder']);
const FREE_TOOLS = new Set(['lookup', 'sentence', 'quiz', 'placement']);
const FREE_TOOL_LIMITS = { messages: 2, chars: 7000 };

// A cry for help is always answered. The messages after it are free, up to this many a day. Counted in memory only: it is never written
// down who had such a day. Above it the usual limits apply; the help box still appears.
const CARE_PER_DAY = 40;

// Nobody is cut off in the middle of a hard talk: when the last message of the allowance was such a one, a few more follow,
// and the AI brings the talk to a kind end. Only the server can open this, once per allowance, for a short time.
const FAREWELL = { messages: 3, ms: 30 * 60_000 };
const closing = (left) => `The user has no messages left after ${left > 1 ? `${left} more answers, this one included` : 'this answer'}. ${left > 1 ? 'Begin to bring the talk to a gentle close: stay with what they told you, open nothing new.' : 'This is your last answer today: a warm goodbye that holds on to one thing they told you, no question. If it fits, remind them of somebody they like whom they could tell about it too.'} Never mention messages, limits, payment or an upgrade.`;

const goalsOf = (body) => (Array.isArray(body?.goals) ? body.goals : []).slice(0, 8).filter((g) => Number.isInteger(g?.id) && typeof g.description === 'string').map((g) => ({ id: g.id, description: g.description.slice(0, 300) }));

function createAiRouter({ db, config, auth, billing, trials, fetchImpl, now, env = process.env }) {
  const router = express.Router();
  const jsonSmall = express.json({ limit: '256kb' });
  const jsonAudio = express.json({ limit: '7mb' });
  const tiers = tiersFrom(env);
  const chatModels = text(env.GROQ_CHAT_MODELS, 500).split(',').map((m) => m.trim()).filter(Boolean);
  if (!chatModels.length) chatModels.push(...GROQ_MODELS);
  const minutes = new Map(); // uid -> { count, resetAt }

  const farewells = new Map(); // uid -> { left, voice, until }
  const careToday = new Map(); // uid -> { day, count }
  const isTalk = (feature) => !PRO_TOOLS.has(feature) && !FREE_TOOLS.has(feature);
  /** Runs before every limit, so that no limit can hide a cry for help. */
  const noticeCrisis = (req, _res, next) => {
    const body = req.body || {};
    if (isTalk(String(body.feature || ''))) {
      const said = (Array.isArray(body.messages) ? body.messages : []).filter((m) => m?.role === 'user' && typeof m.content === 'string').map((m) => m.content.slice(0, 4000));
      req.support = crisisIn(said.at(-1) || '');
      if (req.support) { // the answer is ready and costs nothing
        req.serious = true;
        req.free = true;
      } else if (body.care === true || inCare(said)) {
        req.serious = true;
        const day = new Date(now()).toISOString().slice(0, 10);
        if (careToday.size > 5000) for (const [k, v] of careToday) if (v.day !== day) careToday.delete(k);
        const mine = careToday.get(req.uid)?.day === day ? careToday.get(req.uid) : { day, count: 0 };
        mine.count += 1;
        careToday.set(req.uid, mine);
        req.free = mine.count <= CARE_PER_DAY;
      }
      const farewell = farewells.get(req.uid);
      if (farewell && farewell.until <= now()) farewells.delete(req.uid);
      else if (farewell && !req.free) {
        const kind = req.path.endsWith('/whisper') ? 'voice' : 'left';
        if (farewell[kind] > 0) {
          req.free = true;
          if (kind === 'left') req.farewell = farewell.left;
          farewell[kind] -= 1; // at once, so that parallel requests gain nothing
          req.giveBack = async () => { farewell[kind] += 1; };
        }
      }
    }
    next();
  };

  // Per user: a short-term limit in memory, and a daily one in Firestore that survives restarts.
  const quota = (feature) => route(async (req, res, next) => {
    const at = now();
    const pro = await billing.isPro(req.uid);
    const tier = pro ? tiers.pro : tiers.free;
    if (req.support) { req.isPro = pro; req.tier = tier; return next(); }
    if (minutes.size > 5000) for (const [k, v] of minutes) if (v.resetAt <= at) minutes.delete(k);
    const minute = minutes.get(req.uid)?.resetAt > at ? minutes.get(req.uid) : { count: 0, resetAt: at + 60_000 };
    if (minute.count >= tier.perMinute) {
      throw new ApiError(429, 'RATE_LIMIT_EXCEEDED', 'Çok hızlı istek gönderdiniz. Lütfen birkaç saniye bekleyip tekrar deneyin.', { retryAfterSec: Math.ceil((minute.resetAt - at) / 1000) });
    }
    minute.count += 1;
    minutes.set(req.uid, minute);
    if (req.free) { req.isPro = pro; req.tier = tier; return next(); }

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
    req.leftToday = limit - used - 1;
    req.giveBack = () => db.runTransaction(async (tx) => {
      const count = Number((await tx.get(ref)).data()?.[feature] || 0);
      if (count > 0) tx.set(ref, { [feature]: count - 1 }, { merge: true });
    });
    next();
  });

  const trialUsedUp = (practiceTrial) => new ApiError(429, 'PRACTICE_TRIAL_EXCEEDED',
    `${practiceTrial.limit} ücretsiz pratik deneme hakkınız doldu. Kendi ücretsiz Groq anahtarınızı bağlayarak devam edebilirsiniz.`, { practiceTrial });

  let cursor = 0;
  /** Tries each server key in turn while the reason is the key itself (refused or over its limit). */
  async function groq(path, makeInit, timeoutMs = 30000) {
    let last = 0;
    cursor += 1;
    for (let i = 0; i < config.groqKeys.length; i += 1) {
      const key = config.groqKeys[(cursor + i) % config.groqKeys.length];
      try {
        const init = makeInit();
        const res = await fetchImpl(`${GROQ}${path}`, {
          method: 'POST', ...init, headers: { ...init.headers, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(timeoutMs),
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
    res.json({ ok: true, isPro: await billing.isPro(req.uid), ...(await trials.getTrialStatus(req.uid)) });
  }));

  router.post('/groq/chat', auth.requireMember, jsonSmall, noticeCrisis, quota('chat'), route(async (req, res) => {
    const feature = String(req.body?.feature || '');
    if (!req.isPro && PRO_TOOLS.has(feature)) throw new ApiError(403, 'PRO_REQUIRED', 'Bu bir Pro özelliği.');
    const talk = isTalk(feature); // whatever is not a known tool is a conversation
    const consume = !req.isPro && talk && !req.free;
    if (consume) {
      const status = await trials.getTrialStatus(req.uid);
      if (status.exhausted) throw trialUsedUp(status);
    }
    const { messages, jsonMode, temperature, models, max_tokens: wanted } = req.body || {};
    if (!Array.isArray(messages) || !messages.length || !messages.every((m) => typeof m?.content === 'string' && ['system', 'user', 'assistant'].includes(m.role))) {
      throw new ApiError(400, 'INVALID_MESSAGES', 'Geçersiz mesaj.');
    }
    if (messages.length > 24 || messages.reduce((sum, m) => sum + m.content.length, 0) > 18000) {
      throw new ApiError(400, 'PROMPT_TOO_LONG', 'Mesaj geçmişi çok uzun. Lütfen yeni bir sohbet başlatın.');
    }
    if (!req.isPro && !talk && (messages.length > FREE_TOOL_LIMITS.messages || messages.reduce((sum, m) => sum + m.content.length, 0) > FREE_TOOL_LIMITS.chars)) {
      throw new ApiError(400, 'PROMPT_TOO_LONG', 'İstek çok uzun.');
    }
    const picked = Array.isArray(models) ? models.filter((m) => chatModels.includes(m)) : [];
    const maxTokens = Math.min(req.tier.maxTokens, Math.max(32, Number(wanted) || req.tier.maxTokens));
    const tried = [];
    const deadline = Date.now() + 28000;
    // Goals are judged by the smallest model first: it is cheap and has its own limit at Groq.
    const ask = async (toSend, json, { small = false } = {}) => {
      const until = small ? Math.min(deadline, Date.now() + 9000) : deadline;
      for (const model of small ? chatModels.toReversed() : picked.length ? picked : chatModels) {
        for (const format of json ? [true, false] : [false]) {
          const left = until - Date.now();
          if (left < 1500) break;
          const reply = await groq('/chat/completions', () => ({
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model, max_completion_tokens: maxTokens + THINKING_TOKENS, ...thinking(model), temperature: Math.min(1.2, Math.max(0, Number(temperature ?? 0.4) || 0)),
              messages: toSend.map(({ role, content }) => ({ role, content })),
              ...(format ? { response_format: { type: 'json_object' } } : {}),
            }),
          }), Math.min(left, 14000));
          const content = reply.ok ? (await reply.json().catch(() => null))?.choices?.[0]?.message?.content?.trim() : '';
          if (content) return { ok: true, content, model };
          tried.push(`${model}:${reply.status}`);
          if (reply.status !== 400) break; // only a refused JSON format is worth repeating
        }
      }
      return { ok: false };
    };
    const answer = talk ? await answerSafely({ messages: req.farewell ? [messages[0], { role: 'system', content: closing(req.farewell) }, ...messages.slice(1)] : messages, json: Boolean(jsonMode), care: Boolean(req.serious), goals: goalsOf(req.body), ask }) : await ask(messages, Boolean(jsonMode));
    if (answer.support) req.support = true;
    if (answer.ok) {
      // Nobody is waiting any more (closed page, lost connection): do not charge for an answer that was not seen.
      if (res.destroyed) return req.giveBack?.();
      const charge = consume && !answer.support; // the model noticed what the word lists did not
      if (answer.support) await req.giveBack?.();
      const practiceTrial = charge ? await trials.consumeTrial(req.uid) : null;
      let farewell = req.farewell && !answer.support ? req.farewell - 1 : undefined;
      if (talk && !answer.support && !req.free && (practiceTrial?.exhausted || req.leftToday === 0) && replyOf(answer.content).data?.emotional === true) {
        if (farewells.size > 5000) for (const [k, v] of farewells) if (v.until <= now()) farewells.delete(k);
        farewell = FAREWELL.messages;
        farewells.set(req.uid, { left: farewell, voice: farewell, until: now() + FAREWELL.ms });
      }
      return res.json({ ok: true, content: answer.content, model: answer.model, maxTokensApplied: maxTokens, ...(answer.support ? { support: true } : {}), ...(practiceTrial ? { practiceTrial } : {}), ...(farewell !== undefined ? { farewell } : {}) });
    }
    throw failed('chat', tried.join(' '));
  }));

  router.post('/groq/whisper', auth.requireMember, jsonAudio, noticeCrisis, quota('whisper'), route(async (req, res) => {
    const feature = String(req.body?.feature || '');
    if (!req.isPro && PRO_TOOLS.has(feature)) throw new ApiError(403, 'PRO_REQUIRED', 'Bu bir Pro özelliği.');
    if (!req.isPro && !req.free && feature !== 'placement') { // speech in a conversation: only while free turns are left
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
    if (!req.isPro) throw new ApiError(403, 'PRO_REQUIRED', 'Bu bir Pro özelliği.');
    if (!config.geminiKey) throw new ApiError(503, 'GEMINI_NOT_CONFIGURED', 'Bu özellik şu anda kullanılamıyor.');
    const { body } = req.body || {};
    if (!Array.isArray(body?.contents)) throw new ApiError(400, 'INVALID_MESSAGES', 'Geçersiz istek.');
    const safe = { contents: body.contents };
    for (const key of ['systemInstruction', 'system_instruction', 'safetySettings']) if (body[key]) safe[key] = body[key];
    safe.generationConfig = { ...body.generationConfig, maxOutputTokens: Math.min(req.tier.maxTokens, Number(body.generationConfig?.maxOutputTokens) || req.tier.maxTokens) };
    const reply = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${text(env.GEMINI_MODEL, 60) || GEMINI_MODEL}:generateContent`, {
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

  // A request that failed does not count against the daily limit.
  router.use(async (err, req, _res, next) => {
    if (req.giveBack) await req.giveBack().catch(() => logger.warn('quota_refund_failed', {}));
    if (req.support && err instanceof ApiError) err.extra = { ...err.extra, support: true };
    next(err);
  });
  return router;
}

module.exports = { createAiRouter, tiersFrom };
