// src/services/ai/features/sentenceCheck.js - Sentence Audit, Evaluation, Correction & Voice Translation
import * as FileSystem from "expo-file-system/legacy";
import { TRANSLATION_LANG_NAMES } from "../prompts/casualChat.v1.js";
import {
  SentenceAuditSchema,
  SentenceCorrectionSchema,
  SentenceEvalSchema,
  executeValidatedJson,
} from "../schemas.js";

export const sentenceCheckFeatures = {
  async auditSpokenSentences({ sentences = [], cefrLevel = 'A2', targetLang = 'tr', learningLang = '', apiKey = '' }) {
    const cleanList = (sentences || []).map((s) => String(s || '').trim()).filter((s) => s.length > 2).slice(-8);
    if (cleanList.length === 0) return [];
    const userKey = (await this.getGroqApiKey(apiKey)) || '';
    const targetLangName = TRANSLATION_LANG_NAMES[targetLang] || 'Turkish';
    const learnLangName = (learningLang || (targetLang === 'en' ? 'tr' : 'en')) === 'tr' ? 'Turkish' : 'English';
    const validated = await executeValidatedJson({
      label: 'auditSpokenSentences',
      schema: SentenceAuditSchema,
      fallback: { mistakes: [] },
      maxRetries: 1,
      callFn: (attempt, prevErr) =>
        this._callGroqChatRaw({ feature: 'coach',
          apiKey: userKey,
          jsonMode: true,
          messages: [
            {
              role: 'system',
              content: `You are a strict ${learnLangName} speaking coach for a ${cefrLevel} learner. Inspect EVERY user sentence below. Find ALL grammar, tense, spelling, mixed non-${learnLangName} words, or unnatural phrasing errors. Return ONLY valid JSON: {"mistakes": [{"original": "exact user sentence", "corrected": "correct natural ${cefrLevel} ${learnLangName} sentence", "explanation": "clear short explanation in ${targetLangName}"}]}. If all sentences are 100% perfect, return {"mistakes": []}.${attempt > 0 ? `\nFix JSON error: ${prevErr}` : ''}`
            },
            {
              role: 'user',
              content: `User spoken sentences:\n${cleanList.map((s, i) => `${i + 1}. "${s}"`).join('\n')}`
            }
          ],
          timeoutMs: 12000
        }),
    });

    if (validated.ok && Array.isArray(validated.data?.mistakes)) {
      return validated.data.mistakes
        .filter((m) => m?.original && m?.corrected && m.original.trim() !== m.corrected.trim())
        .slice(0, 8);
    }
    return [];
  },

  async evaluateUserSentence({ word, meaning = '', sentence = '', cefrLevel = 'A2', targetLang = 'tr', learningLang = 'en', apiKey = '' }) {
    const cleanSentence = String(sentence || '').trim();
    if (!cleanSentence) return { ok: false, error: 'Lütfen bir cümle yazın.' };
    const targetLangName = TRANSLATION_LANG_NAMES[targetLang] || 'Turkish';
    const learnLangName = learningLang === 'tr' ? 'Turkish' : (TRANSLATION_LANG_NAMES[learningLang] || 'English');
    const userKey = (await this.getGroqApiKey(apiKey)) || '';
    const fallbackEval = {
      isCorrect: cleanSentence.toLowerCase().includes(String(word || '').toLowerCase()),
      score: 75,
      feedback: targetLang === 'en'
        ? 'Sentence saved. Connect AI for detailed grammar and naturalness suggestions.'
        : 'Cümle kaydedildi. AI bağlantısı aktif olduğunda detaylı gramer ve doğallık önerisi gösterilir.',
      betterVersion: cleanSentence,
    };

    const validated = await executeValidatedJson({
      label: 'evaluateUserSentence',
      schema: SentenceEvalSchema,
      fallback: fallbackEval,
      maxRetries: 1,
      callFn: (attempt, prevErr) =>
        this._callGroqChatRaw({ feature: 'sentence',
          apiKey: userKey,
          jsonMode: true,
          messages: [
            {
              role: 'system',
              content: `You are a friendly ${cefrLevel} ${learnLangName} teacher. Evaluate the student's ${learnLangName} sentence using the target word "${word}" (${meaning}). Check grammar, word usage, and naturalness. Explain feedback briefly in ${targetLangName}, and provide a more natural ${cefrLevel} ${learnLangName} alternative if it can sound better. Respond ONLY with valid JSON: {"isCorrect": boolean, "score": number (0-100), "feedback": "brief feedback in ${targetLangName}", "betterVersion": "natural ${learnLangName} version"}${attempt > 0 ? `\nFix JSON error: ${prevErr}` : ''}`
            },
            {
              role: 'user',
              content: `Target word: "${word}"\nStudent sentence: "${cleanSentence}"`
            }
          ],
          timeoutMs: 10000
        }),
    });

    const parsed = validated.data || fallbackEval;
    return {
      ok: true,
      isCorrect: Boolean(parsed.isCorrect),
      score: Number(parsed.score || (parsed.isCorrect ? 88 : 55)),
      feedback: String(parsed.feedback || fallbackEval.feedback).trim(),
      betterVersion: String(parsed.betterVersion || parsed.corrected || cleanSentence).trim(),
    };
  },
  async convertToNaturalEnglish(rawText = '', targetLang = 'en') {
    const clean = String(rawText || '').trim();
    if (!clean) return clean;
    const outLangCode = targetLang === 'tr' ? 'tr' : 'en';
    const outLangName = outLangCode === 'tr' ? 'Turkish' : 'English';
    const prompt = `Translate this chat message accurately into natural ${outLangName}. Preserve the exact literal meaning without inventing greetings, endearments, or extra words not present in the original. Output ONLY the final ${outLangName} translation with no quotes or explanation:\n\n"${clean}"`;

    try {
      const gRes = await this._callGroqChatRaw({ feature: 'translate',
        messages: [{ role: 'user', content: prompt }],
        jsonMode: false,
        temperature: 0.2,
        timeoutMs: 8000,
      });
      if (gRes.ok && gRes.content) {
        return gRes.content.replace(/^["']|["']$/g, '').trim() || clean;
      }
    } catch (_) { }

    try {
      const geminiKey = this.getGeminiApiKey();
      if (geminiKey) {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`;
        const controller = new AbortController();
        const tId = setTimeout(() => controller.abort(), 7000);
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.2 },
          }),
        });
        clearTimeout(tId);
        if (res.ok) {
          const data = await res.json();
          const txt = data?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (txt && txt.trim()) {
            return txt.trim().replace(/^["']|["']$/g, '').trim();
          }
        }
      }
    } catch (_) { }

    // Fast literal translation fallback if both Groq and Gemini are unavailable
    try {
      const controller = new AbortController();
      const tId = setTimeout(() => controller.abort(), 4500);
      const gtUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(outLangCode)}&dt=t&q=${encodeURIComponent(clean)}`;
      const gtRes = await fetch(gtUrl, { signal: controller.signal });
      clearTimeout(tId);
      if (gtRes.ok) {
        const gtJson = await gtRes.json();
        const translated = Array.isArray(gtJson?.[0])
          ? gtJson[0].map((seg) => (Array.isArray(seg) ? seg[0] : '')).join('').trim()
          : '';
        if (translated) return translated;
      }
    } catch (_) { }

    return clean;
  },

  async convertVoiceToEnglishAudio(audioUri, mimeType = 'audio/mp4', targetLang = 'auto', options = {}) {
    const proxy = this.getAiProxyConfig();
    const keys = await this.getGroqApiKeys();
    if (!audioUri || (!proxy.enabled && keys.length === 0)) return { ok: false };

    const wantVoiceClone = options?.voiceMode === 'clone';
    let transcript = '';
    let detectedLang = '';
    if (proxy.enabled) {
      const proxyStt = await this._callGroqWhisperViaProxy({ feature: 'translate',
        audioUri,
        mimeType,
        language: '',
        model: 'whisper-large-v3',
      });
      if (proxyStt?.ok && proxyStt.text) {
        transcript = proxyStt.text;
        detectedLang = String(proxyStt.language || '').trim().toLowerCase();
      }
    }
    if (!transcript) {
      for (const k of keys) {
        try {
          const sttRes = await FileSystem.uploadAsync(
            'https://api.groq.com/openai/v1/audio/transcriptions',
            audioUri,
            {
              httpMethod: 'POST',
              uploadType: FileSystem.FileSystemUploadType.MULTIPART,
              fieldName: 'file',
              mimeType,
              parameters: {
                model: 'whisper-large-v3',
                response_format: 'verbose_json',
              },
              headers: { Authorization: `Bearer ${k}` },
            }
          );
          if (sttRes.status >= 200 && sttRes.status < 300) {
            const parsed = JSON.parse(sttRes.body || '{}');
            transcript = String(parsed?.text || '').trim();
            detectedLang = String(parsed?.language || '').trim().toLowerCase();
            if (transcript) break;
          }
        } catch (_) { }
      }
    }

    if (!transcript) return { ok: false };
    const isDetectedTr = detectedLang === 'tr' || detectedLang === 'turkish';
    const isDetectedEn = detectedLang === 'en' || detectedLang === 'english';
    const looksTurkish =
      /[çğıöşüÇĞİÖŞÜ]/.test(transcript) ||
      /\b(merhaba|selam|nasılsın|nasilsin|biraz|bugün|bugun|dinlen|yorgun|meşgul|mesgul|şimdi|simdi|tamam|evet|hayır|hayir|iyiyim|kötü|kotu|teşekkür|tesekkur|seni|benim|güzel|guzel)\b/i.test(
        transcript
      );
    const isSpokenTurkish = isDetectedTr ? true : isDetectedEn ? false : looksTurkish;
    const resolvedTargetLang = isSpokenTurkish ? 'en' : 'tr';
    const englishText = await this.convertToNaturalEnglish(transcript, resolvedTargetLang);
    if (!englishText) return { ok: false };

    let cloneError = '';
    if (wantVoiceClone && proxy.enabled) {
      let cloneTimeout = null;
      try {
        const cloneHeaders = await this.getAiProxyHeaders();
        if (cloneHeaders?.Authorization) {
          let refAudioBase64 = '';
          try {
            refAudioBase64 = await FileSystem.readAsStringAsync(audioUri, {
              encoding: FileSystem.EncodingType?.Base64 || 'base64',
            });
          } catch (_) { }

          const cloneCtrl = new AbortController();
          cloneTimeout = setTimeout(() => cloneCtrl.abort(), 120000);
          const cloneRes = await fetch(`${proxy.url}/api/ai/voice-clone/tts`, {
            method: 'POST',
            headers: cloneHeaders,
            signal: cloneCtrl.signal,
            body: JSON.stringify({
              input: englishText.slice(0, 260),
              targetLang: resolvedTargetLang,
              speakerUsername: options?.speakerUsername || '',
              partnerUsername: options?.partnerUsername || '',
              refAudioBase64,
              refMimeType: mimeType,
              refText: transcript.slice(0, 300),
            }),
          });
          clearTimeout(cloneTimeout);
          cloneTimeout = null;
          const cloneJson = await cloneRes.json().catch(() => ({}));
          if (cloneRes.ok && cloneJson?.ok && cloneJson?.audioBase64) {
            return { ok: true, englishText, audioBase64: cloneJson.audioBase64, cloned: true };
          }
          cloneError = String(cloneJson?.detail || cloneJson?.code || `HTTP ${cloneRes.status}`);
        } else {
          cloneError = 'proxy_auth_unavailable';
        }
      } catch (err) {
        if (cloneTimeout) clearTimeout(cloneTimeout);
        cloneError = String(err?.name === 'AbortError' ? 'Voicebox yanıt süresi aşıldı' : (err?.message || 'voice_clone_error'));
      }
    }

    // Synthesize voice via Groq Orpheus when target is English, or Google Translate TTS for Turkish/other languages
    if (resolvedTargetLang === 'en' && proxy.enabled) {
      try {
        const ttsHeaders = await this.getAiProxyHeaders();
        if (ttsHeaders?.Authorization) {
          const ttsRes = await fetch(`${proxy.url}/api/ai/groq/tts`, {
            method: 'POST',
            headers: ttsHeaders,
            body: JSON.stringify({
              model: 'canopylabs/orpheus-v1-english',
              voice: 'troy',
              input: englishText.slice(0, 260),
              response_format: 'wav',
            }),
          });
          const ttsJson = await ttsRes.json().catch(() => ({}));
          if (ttsRes.ok && ttsJson?.ok && ttsJson?.audioBase64) {
            return {
              ok: true,
              englishText,
              audioBase64: ttsJson.audioBase64,
              ...(wantVoiceClone ? { cloned: false, cloneError } : {}),
            };
          }
        }
      } catch (_) { }
    }

    if (resolvedTargetLang === 'en') {
      for (const k of keys) {
        try {
          const ttsRes = await fetch('https://api.groq.com/openai/v1/audio/speech', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${k}`,
          },
          body: JSON.stringify({
            model: 'canopylabs/orpheus-v1-english',
            voice: 'troy',
            input: englishText.slice(0, 260),
            response_format: 'wav',
          }),
        });
        if (ttsRes.ok) {
          const buf = await ttsRes.arrayBuffer();
          const bytes = new Uint8Array(buf);
          const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
          let b64 = '';
          for (let i = 0; i < bytes.length; i += 3) {
            const b0 = bytes[i];
            const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
            const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
            const trip = (b0 << 16) | (b1 << 8) | b2;
            b64 += chars[(trip >> 18) & 63];
            b64 += chars[(trip >> 12) & 63];
            b64 += i + 1 < bytes.length ? chars[(trip >> 6) & 63] : '=';
            b64 += i + 2 < bytes.length ? chars[trip & 63] : '=';
          }
          if (b64) {
            return {
              ok: true,
              englishText,
              audioBase64: `data:audio/wav;base64,${b64}`,
              ...(wantVoiceClone ? { cloned: false, cloneError } : {}),
            };
          }
        }
        } catch (_) { }
      }
    }

    // 2) Fallback (and primary Turkish TTS): Google Translate TTS (MP3) via FileSystem.downloadAsync
    const baseDir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
    if (baseDir) {
      const ttsClients = ['tw-ob', 'gtx'];
      for (const clientTag of ttsClients) {
        const ttsTmpUri = `${baseDir}conv_tts_${Date.now()}_${clientTag}.mp3`;
        try {
          const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(englishText.slice(0, 200))}&tl=${encodeURIComponent(resolvedTargetLang)}&client=${clientTag}`;
          const dlRes = await FileSystem.downloadAsync(ttsUrl, ttsTmpUri, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
            },
          });
          if (dlRes?.status >= 200 && dlRes?.status < 300) {
            const mp3B64 = await FileSystem.readAsStringAsync(ttsTmpUri, {
              encoding: FileSystem.EncodingType?.Base64 || 'base64',
            });
            if (mp3B64 && mp3B64.length > 100) {
              return {
                ok: true,
                englishText,
                audioBase64: `data:audio/mpeg;base64,${mp3B64}`,
                ...(wantVoiceClone ? { cloned: false, cloneError } : {}),
              };
            }
          }
        } catch (_) {
        } finally {
          try {
            await FileSystem.deleteAsync(ttsTmpUri, { idempotent: true });
          } catch (_) { }
        }
      }
    }

    return {
      ok: true,
      englishText,
      audioBase64: null,
      ...(wantVoiceClone ? { cloned: false, cloneError } : {}),
    };
  },

  /**
   * Transcribe an incoming/sent audio message (base64 or data URI) verbatim.
   */
  async transcribeAudio(mediaData) {
    if (!mediaData) return { ok: false };
    const rawStr = String(mediaData);
    const isWav = rawStr.startsWith('data:audio/wav') || rawStr.replace(/^data:audio\/[^;]+;base64,/, '').startsWith('UklGR');
    const isMp3 = rawStr.startsWith('data:audio/mpeg') || rawStr.startsWith('data:audio/mp3');
    const cleanB64 = rawStr.replace(/^data:audio\/[^;]+;base64,/, '');
    const mimeType = isWav ? 'audio/wav' : isMp3 ? 'audio/mpeg' : 'audio/mp4';

    const proxy = this.getAiProxyConfig();
    if (proxy.enabled && cleanB64) {
      const proxyStt = await this._callGroqWhisperViaProxy({ feature: 'translate', audioBase64: cleanB64, mimeType });
      if (proxyStt?.ok && proxyStt.text) return { ok: true, transcript: proxyStt.text };
      return { ok: false };
    }

    const keys = await this.getGroqApiKeys();
    if (keys.length === 0) return { ok: false };

    const baseDir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
    if (!baseDir || !cleanB64) return { ok: false };

    const ext = isWav ? 'wav' : isMp3 ? 'mp3' : 'm4a';
    const tempUri = `${baseDir}stt_tmp_${Date.now()}.${ext}`;

    try {
      await FileSystem.writeAsStringAsync(tempUri, cleanB64, {
        encoding: FileSystem.EncodingType?.Base64 || 'base64',
      });

      let transcript = '';
      for (const k of keys) {
        try {
          const sttRes = await FileSystem.uploadAsync(
            'https://api.groq.com/openai/v1/audio/transcriptions',
            tempUri,
            {
              httpMethod: 'POST',
              uploadType: FileSystem.FileSystemUploadType.MULTIPART,
              fieldName: 'file',
              mimeType,
              parameters: {
                model: 'whisper-large-v3-turbo',
                response_format: 'json',
              },
              headers: { Authorization: `Bearer ${k}` },
            }
          );
          if (sttRes.status >= 200 && sttRes.status < 300) {
            const parsed = JSON.parse(sttRes.body || '{}');
            transcript = String(parsed?.text || '').trim();
            if (transcript) break;
          }
        } catch (_) { }
      }

      if (!transcript) return { ok: false };
      return { ok: true, transcript };
    } catch (_) {
      return { ok: false };
    } finally {
      try {
        await FileSystem.deleteAsync(tempUri, { idempotent: true });
      } catch (_) { }
    }
  },

  /**
   * Transcribe an incoming/sent audio message (base64 or data URI) into English text.
   */
  async transcribeAudioToEnglish(mediaData) {
    const raw = await this.transcribeAudio(mediaData);
    if (!raw?.ok || !raw?.transcript) return { ok: false };
    const englishText = await this.convertToNaturalEnglish(raw.transcript);
    return { ok: true, englishText: englishText || raw.transcript };
  },

  /**
   * Lightweight grammar/phrasing mistake detector for AI Mentor messages (Zod + 1 retry + safe fallback).
   */
  async extractSentenceCorrection(sentence = '') {
    const clean = String(sentence || '').trim();
    if (!clean || clean.split(/\s+/).length < 3) return { hasMistake: false };
    const validated = await executeValidatedJson({
      label: 'extractSentenceCorrection',
      schema: SentenceCorrectionSchema,
      fallback: { hasMistake: false, corrected: '', explanation: '' },
      maxRetries: 1,
      callFn: (attempt, prevErr) => {
        const prompt = `Check this English learner's chat sentence for clear grammar or phrasing mistakes.
Sentence: "${clean}"
If it is grammatically fine and natural, reply ONLY with JSON: {"hasMistake":false}
If there is a clear grammar/tense/preposition/phrasing mistake, reply ONLY with JSON:
{"hasMistake":true,"corrected":"corrected sentence","explanation":"brief 1-sentence explanation"}${attempt > 0 ? `\nFix JSON error: ${prevErr}` : ''}`;
        return this._callGroqChatRaw({ feature: 'coach',
          messages: [{ role: 'user', content: prompt }],
          jsonMode: true,
          temperature: 0.15,
          timeoutMs: 6000,
        });
      },
    });
    const parsed = validated.data;
    if (parsed?.hasMistake && parsed?.corrected && parsed.corrected !== clean) {
      return {
        hasMistake: true,
        corrected: String(parsed.corrected).trim(),
        explanation: String(parsed.explanation || '').trim(),
      };
    }
    return { hasMistake: false };
  },
};
