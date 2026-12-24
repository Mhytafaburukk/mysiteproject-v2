// src/services/speech.js - Neural Human Speech (Groq Orpheus) + Gender-Matched Multi-Language TTS
import * as Speech from 'expo-speech';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import * as FileSystem from 'expo-file-system/legacy';
import Storage from './storage';
import AICache from './ai/cache';
import {
  getActiveListeningVoice,
  verifyPartnerVoiceConsentLive,
  synthesizeApprovedPartnerVoice,
} from './voiceConsent';

let cachedVoices = null;
let activeSessionId = 0;
let activePlayer = null;
let activePlayerSub = null;
let activePlayResolver = null;
let isNeuralPlaying = false;
let orpheusCooldownUntil = 0;
const sessionVoiceCache = new Map();

export const resetSpeechSessionLock = (sessionKey = null) => {
  if (sessionKey) {
    sessionVoiceCache.delete(sessionKey);
  } else {
    sessionVoiceCache.clear();
  }
};

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64_CHARS[(triplet >> 18) & 63];
    out += BASE64_CHARS[(triplet >> 12) & 63];
    out += i + 1 < bytes.length ? BASE64_CHARS[(triplet >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? BASE64_CHARS[triplet & 63] : '=';
  }
  return out;
}

function splitIntoOrpheusChunks(text, maxLen = 185) {
  const clean = String(text || '').trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const chunks = [];
  const sentences = clean.split(/(?<=[.!?])\s+/);
  let buf = '';

  const pushSubParts = (piece) => {
    const words = piece.split(/\s+/);
    let line = '';
    for (const w of words) {
      if ((line + ' ' + w).trim().length > maxLen) {
        if (line.trim()) chunks.push(line.trim());
        line = w;
      } else {
        line = line ? `${line} ${w}` : w;
      }
    }
    if (line.trim()) chunks.push(line.trim());
  };

  for (const s of sentences) {
    if (s.length > maxLen) {
      if (buf.trim()) {
        chunks.push(buf.trim());
        buf = '';
      }
      const clauses = s.split(/(?<=[,;:])\s+/);
      let clauseBuf = '';
      for (const c of clauses) {
        if (c.length > maxLen) {
          if (clauseBuf.trim()) {
            chunks.push(clauseBuf.trim());
            clauseBuf = '';
          }
          pushSubParts(c);
        } else if ((clauseBuf + ' ' + c).trim().length > maxLen) {
          chunks.push(clauseBuf.trim());
          clauseBuf = c;
        } else {
          clauseBuf = clauseBuf ? `${clauseBuf} ${c}` : c;
        }
      }
      if (clauseBuf.trim()) chunks.push(clauseBuf.trim());
    } else if ((buf + ' ' + s).trim().length > maxLen) {
      if (buf.trim()) chunks.push(buf.trim());
      buf = s;
    } else {
      buf = buf ? `${buf} ${s}` : s;
    }
  }
  if (buf.trim()) chunks.push(buf.trim());
  return chunks;
}

const LANGUAGE_LOCALES = {
  en: 'en-US',
  tr: 'tr-TR',
  de: 'de-DE',
  es: 'es-ES',
  fr: 'fr-FR',
  it: 'it-IT',
  ru: 'ru-RU',
};

const STOPWORDS = {
  tr: new Set([
    'merhaba', 'nasıl', 'nasılsın', 'teşekkür', 'teşekkürler', 'kelime', 'anlam', 'anlamı',
    'örnek', 'ipucu', 'için', 'değil', 'olarak', 'çok', 'bir', 've', 'ile', 'bu', 'bugün',
    'gün', 'harika', 'evet', 'hayır', 'lütfen', 'senin', 'benim', 'musun', 'misin', 'nedir',
    'gibi', 'daha', 'kadar', 'ama', 'fakat', 'çünkü', 'şimdi', 'sonra', 'önce', 'güzel',
    'mutlu', 'olay', 'tesadüfi', 'yağmurlu', 'kitapçı', 'tam', 'keşif', 'selam', 'iyi',
  ]),
  de: new Set([
    'ich', 'und', 'nicht', 'ist', 'das', 'wie', 'bitte', 'danke', 'hallo', 'sehr',
    'ein', 'eine', 'mit', 'für', 'haben', 'werden', 'oder', 'auch', 'aber', 'wir',
    'du', 'sie', 'guten', 'tag', 'morgen', 'schön', 'wort', 'beispiel', 'warum', 'heute',
  ]),
  es: new Set([
    'hola', 'gracias', 'para', 'pero', 'está', 'estoy', 'como', 'cómo', 'muy', 'por',
    'favor', 'qué', 'también', 'buenos', 'días', 'tengo', 'una', 'unos', 'unas', 'con',
    'palabra', 'ejemplo', 'significado', 'feliz', 'hoy', 'mañana', 'hasta', 'luego',
  ]),
  fr: new Set([
    'bonjour', 'merci', 'avec', 'pour', 'très', 'vous', 'nous', 'dans', 'une', 'les',
    'des', 'pas', 'oui', 'mais', 'comment', 'salut', 'mot', 'exemple', 'aujourd', 'hui',
    'bien', 'suis', 'est', 'cette', 'toujours', 'parler', 'français',
  ]),
  it: new Set([
    'ciao', 'grazie', 'perché', 'molto', 'sono', 'come', 'tutto', 'bene', 'questo', 'questa',
    'anche', 'sempre', 'buongiorno', 'posso', 'vorrei', 'parola', 'esempio', 'significato',
    'allora', 'prego', 'oggi', 'bellissimo', 'felice',
  ]),
};

/**
 * Removes markdown, IPA slashes, URLs and emojis before sending text to TTS.
 */
export const sanitizeForSpeech = (text) => {
  if (!text || typeof text !== 'string') return '';
  return text
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\/[^/\s]{2,40}\//g, ' ')
    .replace(/\*\*/g, '')
    .replace(/[*_`#]/g, '')
    .replace(/[\uD83C-\uDBFF][\uDC00-\uDFFF]/g, ' ')
    .replace(/[\u2600-\u27BF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

const EN_CHAR_MAP = {
  'ğ': 'g', 'Ğ': 'G',
  'ş': 's', 'Ş': 'S',
  'ı': 'i', 'İ': 'I',
  'ç': 'c', 'Ç': 'C',
  'ö': 'o', 'Ö': 'O',
  'ü': 'u', 'Ü': 'U',
  'é': 'e', 'è': 'e', 'ê': 'e', 'ë': 'e',
  'É': 'E', 'È': 'E', 'Ê': 'E', 'Ë': 'E',
  'á': 'a', 'à': 'a', 'â': 'a', 'ä': 'a',
  'Á': 'A', 'À': 'A', 'Â': 'A', 'Ä': 'A',
  'ó': 'o', 'ò': 'o', 'ô': 'o',
  'Ó': 'O', 'Ò': 'O', 'Ô': 'O',
  'ú': 'u', 'ù': 'u', 'û': 'u',
  'Ú': 'U', 'Ù': 'U', 'Û': 'U',
  'ñ': 'n', 'Ñ': 'N',
  '\u2018': "'", '\u2019': "'",
  '\u201C': '"', '\u201D': '"',
  '\u2026': '...'
};

/**
 * Strips Turkish/non-ASCII diacritics and normalizes quotes/dashes for English TTS
 * so foreign characters never trigger a Turkish fallback accent.
 */
export const normalizeEnglishForTTS = (text) => {
  if (!text || typeof text !== 'string') return '';
  return text
    .replace(/[\u2014\u2013]/g, ' - ')
    .replace(/[ğĞşŞıİçÇöÖüÜéèêëÉÈÊËáàâäÁÀÂÄóòôÓÒÔúùûÚÙÛñÑ\u2018\u2019\u201C\u201D\u2026]/g, (ch) => EN_CHAR_MAP[ch] || '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

/**
 * Detects dominant language ('tr' | 'en' | 'de' | 'es' | 'fr' | 'it' | 'ru')
 * so non-English phrases are pronounced with their native accent.
 */
export const detectSpeechLanguage = (text, fallback = 'en') => {
  const sample = sanitizeForSpeech(text);
  if (!sample) return fallback;

  if (/[\u0400-\u04FF]/.test(sample)) return 'ru';
  if (/[ğşıĞŞİ]/.test(sample)) return 'tr';
  if (/ß/.test(sample)) return 'de';
  if (/[ñ¿¡]/.test(sample)) return 'es';
  if (/[œæ]/i.test(sample)) return 'fr';

  const tokens = sample
    .toLowerCase()
    .replace(/[^a-zçğıöşüäöüßáéíóúñàâêîôûëïüÿìòù]+/gi, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (tokens.length === 0) return fallback;

  let bestLang = fallback;
  let bestScore = 0;

  for (const [lang, wordSet] of Object.entries(STOPWORDS)) {
    let score = 0;
    for (const tok of tokens) {
      if (wordSet.has(tok)) score += 1;
    }
    if (lang === 'tr' && /[çöüÇÖÜ]/.test(sample) && score >= 1) score += 1;
    if (lang === 'de' && /[äöüÄÖÜ]/.test(sample) && score >= 1) score += 1;
    if (lang === 'es' && /[áéíóúÁÉÍÓÚ]/.test(sample) && score >= 1) score += 1;
    if (lang === 'fr' && /[àâêîôûçÉéÈèÊê]/.test(sample) && score >= 1) score += 1;

    if (score > bestScore) {
      bestScore = score;
      bestLang = lang;
    }
  }

  return bestScore > 0 ? bestLang : fallback;
};

const MALE_VOICE_REGEX =
  /(en-us-x-iol|en-us-x-iom|en-us-x-tpf|en-gb-x-gbb|en-gb-x-gbd|en-gb-x-rjs|\bmale\b|\bman\b|guy|daniel|george|oliver|arthur|david|tom|james|brian|ryan|william|austin|troy|fred|m01|m02)/i;
const FEMALE_VOICE_REGEX =
  /(en-us-x-sfg|en-us-x-tpc|en-us-x-iob|en-us-x-iog|en-gb-x-gba|en-gb-x-gbc|en-gb-x-gbg|en-gb-x-fis|\bfemale\b|\bwoman\b|fem|sfg|tpc|smd|sfa|sfb|fis|zira|samantha|karen|victoria|moira|tessa|jenny|aria|emma|amy|autumn|diana|hannah|f01|f02)/i;

const getVoiceForLanguage = async (targetLang = 'en', requestedGender = null, sessionKey = null) => {
  try {
    if (sessionKey && sessionVoiceCache.has(sessionKey)) {
      return sessionVoiceCache.get(sessionKey);
    }

    if (!cachedVoices) {
      cachedVoices = await Speech.getAvailableVoicesAsync();
    }
    if (!Array.isArray(cachedVoices) || cachedVoices.length === 0) return null;

    const lowerTarget = String(targetLang || 'en').toLowerCase();
    const shortLang = lowerTarget.split(/[-_]/)[0];

    const langVoices = cachedVoices.filter(
      (v) => v.language && v.language.toLowerCase().startsWith(shortLang)
    );
    if (langVoices.length === 0) return null;

    const wantGb = lowerTarget.includes('gb') || lowerTarget.includes('uk');

    let bestVoice = null;
    let bestScore = -9999;

    for (const v of langVoices) {
      const meta = `${v.name || ''} ${v.identifier || ''}`.toLowerCase();
      const langStr = String(v.language || '').toLowerCase();
      let score = 0;

      const isNetworkVoice = /network/i.test(meta);
      const isLocalVoice = /\blocal\b|-local/i.test(meta);

      // Prefer local on-device voices so Android never silently falls back to device default (tr-TR)
      if (isLocalVoice) {
        score += 16;
      } else if (isNetworkVoice) {
        score -= 10;
      }

      if (
        !isNetworkVoice &&
        (/(neural|enhanced|premium|natural)/i.test(meta) ||
          String(v.quality || '').toLowerCase() === 'enhanced')
      ) {
        score += 8;
      }

      if (shortLang === 'en') {
        const isGb = langStr.includes('gb') || langStr.includes('uk');
        const isUs = langStr.includes('us');
        const isAuOrCa = langStr.includes('au') || langStr.includes('ca');
        if (wantGb) {
          if (isGb) score += 22;
          else if (isUs) score += 10;
          else if (isAuOrCa) score += 4;
          else score -= 40;
        } else {
          if (isUs) score += 22;
          else if (isGb) score += 10;
          else if (isAuOrCa) score += 4;
          else score -= 40;
        }
      }

      const isMaleVoice = MALE_VOICE_REGEX.test(meta) && !FEMALE_VOICE_REGEX.test(meta);
      const isFemaleVoice = FEMALE_VOICE_REGEX.test(meta);

      if (requestedGender === 'male') {
        if (isMaleVoice) score += 30;
        else if (isFemaleVoice) score -= 60;
      } else if (requestedGender === 'female') {
        if (isFemaleVoice) score += 30;
        else if (isMaleVoice) score -= 60;
      }

      if (score > bestScore) {
        bestScore = score;
        bestVoice = v;
      }
    }

    const chosenId = bestVoice ? bestVoice.identifier : langVoices[0].identifier;
    if (chosenId && sessionKey) {
      sessionVoiceCache.set(sessionKey, chosenId);
    }
    return chosenId;
  } catch (e) {
    console.warn('Voice lookup error:', e?.message || e);
  }
  return null;
};

const cleanupActivePlayer = () => {
  try {
    if (activePlayerSub) {
      activePlayerSub.remove();
      activePlayerSub = null;
    }
  } catch (_) {}
  try {
    if (activePlayer) {
      activePlayer.remove();
      activePlayer = null;
    }
  } catch (_) {}
  if (activePlayResolver) {
    const r = activePlayResolver;
    activePlayResolver = null;
    r();
  }
  isNeuralPlaying = false;
};

const playAudioFileOnce = async (fileUri, sessionId) => {
  if (sessionId !== activeSessionId) return;
  try {
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
  } catch (_) {}

  return new Promise((resolve) => {
    if (sessionId !== activeSessionId) {
      resolve();
      return;
    }
    let settled = false;
    let safetyTimer = null;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (safetyTimer) clearTimeout(safetyTimer);
      cleanupActivePlayer();
      resolve();
    };

    activePlayResolver = finish;

    try {
      const player = createAudioPlayer({ uri: fileUri });
      activePlayer = player;
      isNeuralPlaying = true;
      activePlayerSub = player.addListener('playbackStatusUpdate', (status) => {
        if (sessionId !== activeSessionId || status?.didJustFinish) {
          finish();
        }
      });
      player.play();
      safetyTimer = setTimeout(finish, 26000);
    } catch (err) {
      console.warn('Audio player error:', err?.message || err);
      finish();
    }
  });
};

const sleepWithSession = (ms, sessionId) =>
  new Promise((resolve) => {
    setTimeout(() => resolve(sessionId === activeSessionId), ms);
  });

// [web] The English voice follows directions such as [warm]; it takes 200 characters, directions included.
const TONES = ['warm', 'cheerful'];

const playGroqOrpheusTTS = async (spokenText, voiceName, apiKey, sessionId, tone = '') => {
  const chunks = splitIntoOrpheusChunks(spokenText, 186).map((x) => (TONES.includes(tone) ? `[${tone}] ${x}` : x));
  if (chunks.length === 0) return { playedAll: true, remainingText: '' };

  const baseDir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
  if (!baseDir) return { playedAll: false, remainingText: spokenText };

  for (let i = 0; i < chunks.length; i += 1) {
    if (sessionId !== activeSessionId) return { playedAll: true, remainingText: '' };

    // Persistent FileSystem TTS cache hit -> 0 network calls!
    const cachedAudioUri = await AICache.getCachedTtsUri({
      text: chunks[i],
      lang: 'en',
      voice: voiceName || 'autumn',
    });
    if (cachedAudioUri) {
      await playAudioFileOnce(cachedAudioUri, sessionId);
      continue;
    }

    let chunkPlayed = false;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (sessionId !== activeSessionId) return { playedAll: true, remainingText: '' };

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 11000);
      let tempUri = null;
      try {
        const res = await fetch('https://api.groq.com/openai/v1/audio/speech', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model: 'canopylabs/orpheus-v1-english',
            voice: voiceName || 'autumn',
            input: chunks[i],
            response_format: 'wav',
          }),
          signal: controller.signal,
        });
        clearTimeout(timeout);

        if (!res.ok) {
          if (res.status === 401 || res.status === 403 || res.status === 404) {
            orpheusCooldownUntil = Date.now() + 5 * 60 * 1000;
            return { playedAll: false, remainingText: chunks.slice(i).join(' ') };
          }
          if ((res.status === 429 || res.status >= 500) && attempt < 2) {
            const retryAfterSec = parseInt(res.headers?.get?.('retry-after') || '', 10);
            const rawWaitMs =
              Number.isFinite(retryAfterSec) && retryAfterSec > 0
                ? retryAfterSec * 1000
                : 900 * (attempt + 1);
            const waitMs = Math.max(800, Math.min(2600, rawWaitMs));
            const stillActive = await sleepWithSession(waitMs, sessionId);
            if (!stillActive) return { playedAll: true, remainingText: '' };
            continue;
          }
          return { playedAll: false, remainingText: chunks.slice(i).join(' ') };
        }

        if (sessionId !== activeSessionId) return { playedAll: true, remainingText: '' };

        const buffer = await res.arrayBuffer();
        const base64 = arrayBufferToBase64(buffer);
        const persistedUri = await AICache.saveTtsAudio({
          text: chunks[i],
          lang: 'en',
          voice: voiceName || 'autumn',
          base64,
        });
        if (persistedUri) {
          if (sessionId !== activeSessionId) return { playedAll: true, remainingText: '' };
          await playAudioFileOnce(persistedUri, sessionId);
          chunkPlayed = true;
          break;
        }
        tempUri = `${baseDir}lingua_tts_${sessionId}_${i}_${attempt}.wav`;
        await FileSystem.writeAsStringAsync(tempUri, base64, {
          encoding: FileSystem.EncodingType?.Base64 || 'base64',
        });

        if (sessionId !== activeSessionId) return { playedAll: true, remainingText: '' };
        await playAudioFileOnce(tempUri, sessionId);
        chunkPlayed = true;
        break;
      } catch (err) {
        clearTimeout(timeout);
        if (attempt < 2 && sessionId === activeSessionId) {
          const stillActive = await sleepWithSession(800, sessionId);
          if (!stillActive) return { playedAll: true, remainingText: '' };
          continue;
        }
        return { playedAll: false, remainingText: chunks.slice(i).join(' ') };
      } finally {
        if (tempUri) {
          FileSystem.deleteAsync(tempUri, { idempotent: true }).catch(() => {});
        }
      }
    }

    if (!chunkPlayed) {
      return { playedAll: false, remainingText: chunks.slice(i).join(' ') };
    }
  }
  return { playedAll: true, remainingText: '' };
};

export const stopSpeech = async () => {
  activeSessionId += 1;
  cleanupActivePlayer();
  try {
    await Speech.stop();
  } catch (_) {}
};

export const isSpeechPlayingAsync = async () => {
  if (isNeuralPlaying) return true;
  try {
    return await Speech.isSpeakingAsync();
  } catch (_) {
    return false;
  }
};

export const speakWord = async (text, langCode = 'auto', customOptions = {}) => {
  try {
    if (!text || typeof text !== 'string') return;

    await stopSpeech();
    const mySessionId = activeSessionId;

    let spokenText = sanitizeForSpeech(text) || text.trim();
    if (!spokenText) return;

    const resolvedCode =
      customOptions.lockLanguage && customOptions.language
        ? String(customOptions.language).toLowerCase().split(/[-_]/)[0]
        : langCode && langCode !== 'auto'
        ? String(langCode).toLowerCase().split(/[-_]/)[0]
        : detectSpeechLanguage(spokenText, 'en');

    const isEnglish = resolvedCode === 'en';
    if (isEnglish) {
      spokenText = normalizeEnglishForTTS(spokenText) || spokenText;
    }

    const requestedGender =
      customOptions.gender ||
      (customOptions.deepMale || customOptions.authoritative ? 'male' : null);

    let textToSpeakLocally = spokenText;

    // Try consent-approved partner cloned voice when chosen by a Pro pilot user
    const activeVoice = getActiveListeningVoice();
    if (
      !customOptions.forceAiVoice &&
      activeVoice?.isPro &&
      activeVoice?.mode === 'clone' &&
      activeVoice?.voiceOwnerKey &&
      activeVoice?.requesterUsername &&
      (resolvedCode === 'en' || resolvedCode === 'tr')
    ) {
      const voiceCacheTag = `clone_${activeVoice.voiceOwnerKey}`;
      const baseDir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
      const chunks = splitIntoOrpheusChunks(spokenText, 192);
      let allPlayed = chunks.length > 0 && Boolean(baseDir);

      if (allPlayed) {
        for (let ci = 0; ci < chunks.length; ci += 1) {
          if (mySessionId !== activeSessionId) return;
          const cachedCloneUri = await AICache.getCachedTtsUri({
            text: chunks[ci],
            lang: resolvedCode,
            voice: voiceCacheTag,
          });
          if (cachedCloneUri) {
            const stillAllowed = await verifyPartnerVoiceConsentLive(
              activeVoice.requesterUsername,
              activeVoice.voiceOwnerKey
            );
            if (!stillAllowed || mySessionId !== activeSessionId) {
              allPlayed = false;
              break;
            }
            await playAudioFileOnce(cachedCloneUri, mySessionId);
            continue;
          }

          const cloneRes = await synthesizeApprovedPartnerVoice(chunks[ci], resolvedCode, {
            requesterUsername: activeVoice.requesterUsername,
            voiceOwnerUsername: activeVoice.voiceOwnerKey,
          });
          if (mySessionId !== activeSessionId) return;
          if (cloneRes?.ok && cloneRes?.audioBase64) {
            const cleanB64 = String(cloneRes.audioBase64).replace(/^data:audio\/[^;]+;base64,/, '');
            const savedUri = await AICache.saveTtsAudio({
              text: chunks[ci],
              lang: resolvedCode,
              voice: voiceCacheTag,
              base64: cleanB64,
            });
            if (savedUri && mySessionId === activeSessionId) {
              await playAudioFileOnce(savedUri, mySessionId);
              continue;
            }
          }
          allPlayed = false;
          break;
        }
        if (allPlayed || mySessionId !== activeSessionId) {
          return;
        }
      }
    }

    // Try authentic neural human voice via Groq Orpheus for English scenario conversations
    if (customOptions.useNeuralVoice && isEnglish && Date.now() > orpheusCooldownUntil) {
      const apiKey = (customOptions.apiKey || (await Storage.getUserGroqApiKey()) || '').trim();
      if (apiKey.startsWith('gsk_')) {
        const defaultVoice = requestedGender === 'male' ? 'daniel' : 'autumn';
        const orpheusRes = await playGroqOrpheusTTS(
          spokenText,
          customOptions.orpheusVoice || defaultVoice,
          apiKey,
          mySessionId,
          customOptions.tone
        );
        if (mySessionId !== activeSessionId || orpheusRes?.playedAll) {
          return;
        }
        if (orpheusRes?.remainingText) {
          textToSpeakLocally = orpheusRes.remainingText.replace(/\[(?:warm|cheerful)\] /g, '');
        }
      }
    }

    if (!textToSpeakLocally || mySessionId !== activeSessionId) return;

    // Human-natural pitch clamping (never drop into robotic 0.58 range)
    const rawPitch = Number(customOptions.pitch || (requestedGender === 'male' ? 0.94 : 1.0));
    const safePitch =
      requestedGender === 'male'
        ? Math.max(0.88, Math.min(1.0, rawPitch))
        : requestedGender === 'female'
        ? Math.max(0.96, Math.min(1.06, rawPitch))
        : Math.max(0.92, Math.min(1.05, rawPitch));

    const options = {
      pitch: safePitch,
      rate: Math.max(0.86, Math.min(1.04, Number(customOptions.rate || 0.95) - (customOptions.tone === 'warm' ? 0.05 : 0))), // [web] calmer next to someone who is hurting
    };

    if (isEnglish) {
      options.language = customOptions.language || (requestedGender === 'male' ? 'en-GB' : 'en-US');
      const voiceId = await getVoiceForLanguage(
        options.language,
        requestedGender,
        customOptions.sessionKey || null
      );
      if (voiceId) options.voice = voiceId;
    } else {
      const locale =
        LANGUAGE_LOCALES[resolvedCode] || `${resolvedCode}-${resolvedCode.toUpperCase()}`;
      options.language = locale;
      const voiceId = await getVoiceForLanguage(
        resolvedCode,
        requestedGender,
        customOptions.sessionKey || null
      );
      if (voiceId) options.voice = voiceId;
    }

    if (mySessionId === activeSessionId) {
      Speech.speak(textToSpeakLocally, options);
    }
  } catch (err) {
    console.warn('Speech synthesis error:', err?.message || err);
  }
};

export default {
  speakWord,
  stopSpeech,
  isSpeechPlayingAsync,
  detectSpeechLanguage,
  sanitizeForSpeech,
  normalizeEnglishForTTS,
  resetSpeechSessionLock,
};
