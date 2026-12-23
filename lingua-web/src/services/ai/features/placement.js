// src/services/ai/features/placement.js - Placement Exam, Speech & Writing Evaluation, Progress Insights
import * as FileSystem from "expo-file-system/legacy";
import { firebaseConfig } from "../../firebase.js";
import { TRANSLATION_LANG_NAMES } from "../prompts/casualChat.v1.js";
import {
  PlacementWritingSchema,
  ProgressInsightsSchema,
  executeValidatedJson,
} from "../schemas.js";

export const placementFeatures = {
  async transcribeAndEvaluatePlacementSpeech({
    audioUri,
    durationMs = 0,
    loudFrames = 0,
    peakDb = -160,
    hasMetering = false,
    mode = 'read_aloud', // 'read_aloud' | 'spontaneous'
    targetSentence = '',
    questionPrompt = '',
    turnIndex = 1,
  } = {}) {
    // 1. Kesin Sessizlik / Konuşmama Kontrolü (Mikrofon açılıp konuşulmadıysa asla değerlendirme!)
    if (!audioUri || durationMs < 1200) {
      return {
        silent: true,
        error: 'NO_SPEECH',
        detail: 'Kayıt çok kısa sürdü veya ses algılanmadı. Lütfen mikrofona basıp en az 1 tam cümle kurun.',
      };
    }

    if (hasMetering && (loudFrames < 3 || peakDb < -40)) {
      return {
        silent: true,
        error: 'NO_SPEECH',
        detail: 'Mikrofonda konuşma sesi algılanmadı (sessiz ortam). Lütfen yüksek ve net sesle konuşun.',
      };
    }

    try {
      const info = await FileSystem.getInfoAsync(audioUri);
      if (!info?.exists || (typeof info.size === 'number' && info.size < 3200)) {
        return {
          silent: true,
          error: 'NO_SPEECH',
          detail: 'Ses verisi çok küçük veya boş. Lütfen mikrofona konuşarak tekrar deneyin.',
        };
      }
    } catch (_) { }

    const MIME_MAP = {
      wav: 'audio/wav',
      '3gp': 'audio/3gpp',
      webm: 'audio/webm',
      caf: 'audio/x-caf',
      m4a: 'audio/mp4',
      mp4: 'audio/mp4',
    };
    const ext = audioUri.split('?')[0].split('.').pop()?.toLowerCase();
    const mimeType = MIME_MAP[ext] || 'audio/mp4';

    const WHISPER_HALLUCINATIONS = new Set([
      '',
      '.',
      '..',
      '...',
      'you',
      'thank you',
      'thank you.',
      'thanks for watching',
      'thanks for watching.',
      'thank you for watching',
      'thank you for watching.',
      'bye',
      'bye.',
      'okay',
      'ok',
      'subtitles by',
      'amara.org',
      'uh',
      'um',
      'hmm',
    ]);

    let transcript = '';
    let whisperConfidence = 0.82;
    const proxy = this.getAiProxyConfig();
    let userKey = '';

    // 2A. Önce Groq Whisper (proxy aktifse sunucu üzerinden, gerekirse direkt anahtar havuzu)
    if (proxy.enabled) {
      const proxyStt = await this._callGroqWhisperViaProxy({ audioUri, mimeType, language: 'en' });
      if (proxyStt?.ok && proxyStt.text) {
        transcript = proxyStt.text;
      }
    }
    if (!transcript) {
      userKey = (await this.getGroqApiKey()) || '';
    }
    if (!transcript && userKey && userKey.startsWith('gsk_')) {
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
              model: 'whisper-large-v3-turbo',
              language: 'en',
              response_format: 'verbose_json',
            },
            headers: {
              Authorization: `Bearer ${userKey}`,
            },
          }
        );

        if (sttRes.status >= 200 && sttRes.status < 300) {
          const sttData = JSON.parse(sttRes.body || '{}');
          const rawText = String(sttData?.text || '').trim();
          const segments = Array.isArray(sttData?.segments) ? sttData.segments : [];
          const avgNoSpeech =
            segments.length > 0
              ? segments.reduce((acc, s) => acc + Number(s.no_speech_prob || 0), 0) /
              segments.length
              : 0;
          const avgLogProb =
            segments.length > 0
              ? segments.reduce((acc, s) => acc + Number(s.avg_logprob || -0.4), 0) /
              segments.length
              : -0.35;

          if (avgNoSpeech > 0.68) {
            return {
              silent: true,
              error: 'NO_SPEECH',
              detail: 'Kaydınızda net bir İngilizce konuşma algılanamadı. Lütfen tekrar konuşun.',
            };
          }

          whisperConfidence = Math.max(0.35, Math.min(0.98, Math.exp(avgLogProb)));
          transcript = rawText;
        }
      } catch (_) { }
    }

    // 2B. Eğer Groq anahtarı yoksa veya Whisper boş döndüyse Gemini 2.5 Flash Multimodal Audio ile gerçek sesi dinle ve metne dök
    if (!transcript) {
      try {
        const base64Audio = await FileSystem.readAsStringAsync(audioUri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        if (base64Audio && base64Audio.length > 400) {
          const geminiKey = firebaseConfig.apiKey;
          const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`;
          const payload = {
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: 'Listen to this audio recording carefully. If the recording contains only silence, background noise, breathing, or no intelligible spoken words, respond with EXACTLY the word SILENT. Otherwise, transcribe the exact English words the speaker said verbatim (do not invent or autocomplete words that were not spoken). Respond with ONLY the verbatim transcript or SILENT.',
                  },
                  {
                    inline_data: {
                      mime_type: mimeType,
                      data: base64Audio,
                    },
                  },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.1,
            },
          };

          const controller = new AbortController();
          const tId = setTimeout(() => controller.abort(), 11000);
          const gRes = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: controller.signal,
          });
          clearTimeout(tId);

          if (gRes.ok) {
            const gData = await gRes.json();
            const rawOut = String(
              gData?.candidates?.[0]?.content?.parts?.[0]?.text || ''
            ).trim();
            if (rawOut.toUpperCase() === 'SILENT' || rawOut.toUpperCase().includes('SILENT')) {
              return {
                silent: true,
                error: 'NO_SPEECH',
                detail: 'Mikrofonda konuşma algılanmadı. Lütfen cümleyi sesli olarak söyleyin.',
              };
            }
            transcript = rawOut.replace(/^["']|["']$/g, '').trim();
          }
        }
      } catch (_) { }
    }

    const normalizedTranscript = transcript
      .toLowerCase()
      .replace(/[^a-z0-9\s']/g, '')
      .trim();
    const spokenWords = normalizedTranscript.split(/\s+/).filter(Boolean);

    if (
      !normalizedTranscript ||
      WHISPER_HALLUCINATIONS.has(normalizedTranscript) ||
      spokenWords.length < 2
    ) {
      return {
        silent: true,
        error: 'NO_SPEECH',
        detail:
          'Net bir cümle algılanamadı (hiç konuşulmadı veya tek kelime söylendi). Lütfen mikrofona dokunup tam bir İngilizce cümle kurun.',
      };
    }

    // 3. Mod 'read_aloud' ise hedef cümleyle kelime bazlı telaffuz & aksan karşılaştırması yap
    if (mode === 'read_aloud' && targetSentence) {
      const targetWords = targetSentence
        .toLowerCase()
        .replace(/[^a-z0-9\s']/g, '')
        .split(/\s+/)
        .filter(Boolean);
      const spokenSet = new Set(spokenWords);
      let matchedCount = 0;
      const missedWords = [];

      targetWords.forEach((tw) => {
        if (spokenSet.has(tw)) {
          matchedCount += 1;
        } else {
          missedWords.push(tw);
        }
      });

      const matchRatio = targetWords.length > 0 ? matchedCount / targetWords.length : 0;
      if (matchRatio < 0.22 && spokenWords.length < 4) {
        return {
          silent: true,
          error: 'OFF_TOPIC_OR_UNCLEAR',
          detail: `Algılanan ses ("${transcript}") hedef cümleyle eşleşmedi. Lütfen ekrandaki cümleyi net bir şekilde okuyun.`,
        };
      }

      const accentScore = Math.min(
        98,
        Math.max(
          22,
          Math.round(matchRatio * 74 + whisperConfidence * 24)
        )
      );
      const fluencyScore = Math.min(
        96,
        Math.max(25, Math.round(matchRatio * 82 + Math.min(14, spokenWords.length)))
      );

      return {
        silent: false,
        transcript,
        accentScore,
        fluencyScore,
        grammarScore: accentScore,
        matchedWordsCount: matchedCount,
        totalTargetWords: targetWords.length,
        missedWords: missedWords.slice(0, 5),
        feedback:
          missedWords.length === 0
            ? 'Mükemmel telaffuz! Tüm kelimeleri doğru vurgu ve netlikle telaffuz ettiniz.'
            : `Telaffuz netliği %${accentScore}. Daha doğal bir aksan için şu kelimelerin vurgusuna dikkat edin: ${missedWords
              .slice(0, 4)
              .map((w) => `"${w}"`)
              .join(', ')}.`,
      };
    }

    // 4. Mod 'spontaneous' (Canlı Konuşma Mülakatı): Kullanıcının kurduğu cümlelerin gramerini, kelime seviyesini, aksan netliğini ve AI cevabını değerlendir
    const evalPrompt = `You are an official CEFR Speaking & Accent Examiner.
The examiner asked the student: "${questionPrompt}"
The student spoke into the microphone, and the verbatim speech-to-text transcript is:
"${transcript}"
(Acoustic clarity confidence: ${Math.round(whisperConfidence * 100)}%, spoken word count: ${spokenWords.length}).

Evaluate what the student ACTUALLY said realistically:
- If the sentence is very short (2-4 words), has basic grammar errors, or uses only A1/A2 words, give realistic lower scores (25-55%).
- If the student spoke a complete, natural, grammatically accurate sentence with B1/B2/C1 vocabulary, give 68-95%.
- Provide:
  1. "accentScore" (15-98): pronunciation & acoustic clarity score based on word recognition and flow.
  2. "grammarScore" (15-98): grammatical accuracy and sentence structure complexity of "${transcript}".
  3. "fluencyScore" (15-98): fluency, length, and relevance to "${questionPrompt}".
  4. "detectedCefr" ("A1" | "A2" | "B1" | "B2" | "C1"): CEFR level of this spoken response.
  5. "correctedSentence": natural native B2/C1 upgrade of what the student said.
  6. "grammarFeedback": 1-2 sentences explaining their grammar/accent strengths and what to fix.
  7. "examinerReply": 1-2 warm spoken sentences from the AI Examiner reacting to what they said${turnIndex === 1 ? ' and asking the 2nd speaking question: "When you travel or meet new people, what is the hardest part of expressing yourself in English, and how do you handle it?"' : ' and wrapping up the speaking interview warmly.'}

Respond ONLY with valid JSON:
{
  "accentScore": 75,
  "grammarScore": 72,
  "fluencyScore": 74,
  "detectedCefr": "B1",
  "correctedSentence": "...",
  "grammarFeedback": "...",
  "examinerReply": "..."
}`;

    if (userKey && userKey.startsWith('gsk_')) {
      try {
        const gChat = await this._callGroqChatRaw({
          apiKey: userKey,
          messages: [{ role: 'user', content: evalPrompt }],
          jsonMode: true,
          temperature: 0.3,
          timeoutMs: 8500,
        });
        if (gChat.ok && gChat.content) {
          const parsed = JSON.parse(gChat.content);
          if (parsed?.examinerReply) {
            return {
              silent: false,
              transcript,
              accentScore: Number(parsed.accentScore || 68),
              pronunciationScore: Number(parsed.accentScore || 68),
              grammarScore: Number(parsed.grammarScore || 65),
              fluencyScore: Number(parsed.fluencyScore || 66),
              overallScore: Math.round(
                (Number(parsed.accentScore || 68) + Number(parsed.grammarScore || 65) + Number(parsed.fluencyScore || 66)) / 3
              ),
              detectedCefr: parsed.detectedCefr || 'B1',
              cefrEstimate: parsed.detectedCefr || 'B1',
              correctedSentence: parsed.correctedSentence || transcript,
              feedback: parsed.grammarFeedback || 'Good spoken response.',
              examinerReply: parsed.examinerReply,
              mistakes:
                parsed.correctedSentence &&
                parsed.correctedSentence.trim().toLowerCase() !== transcript.trim().toLowerCase()
                  ? [
                      {
                        category: Number(parsed.accentScore || 70) < Number(parsed.grammarScore || 70) ? 'pronunciation' : 'fluency',
                        original: transcript,
                        corrected: parsed.correctedSentence,
                        explanation: parsed.grammarFeedback || 'Konuşma akıcılığı ve telaffuz iyileştirmesi.',
                      },
                    ]
                  : [],
            };
          }
        }
      } catch (_) { }
    }

    try {
      const url = `https://text.pollinations.ai/${encodeURIComponent(evalPrompt)}?model=openai&json=true&seed=${Math.floor(Math.random() * 99999)}`;
      const controller = new AbortController();
      const tId = setTimeout(() => controller.abort(), 6000);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(tId);
      if (res.ok) {
        const raw = await res.text();
        const f = raw.indexOf('{');
        const l = raw.lastIndexOf('}');
        if (f !== -1 && l > f) {
          const parsed = JSON.parse(raw.slice(f, l + 1));
          if (parsed?.examinerReply) {
            return {
              silent: false,
              transcript,
              accentScore: Number(parsed.accentScore || 68),
              pronunciationScore: Number(parsed.accentScore || 68),
              grammarScore: Number(parsed.grammarScore || 65),
              fluencyScore: Number(parsed.fluencyScore || 66),
              overallScore: Math.round(
                (Number(parsed.accentScore || 68) + Number(parsed.grammarScore || 65) + Number(parsed.fluencyScore || 66)) / 3
              ),
              detectedCefr: parsed.detectedCefr || 'B1',
              cefrEstimate: parsed.detectedCefr || 'B1',
              correctedSentence: parsed.correctedSentence || transcript,
              feedback: parsed.grammarFeedback || 'Good spoken response.',
              examinerReply: parsed.examinerReply,
              mistakes:
                parsed.correctedSentence &&
                parsed.correctedSentence.trim().toLowerCase() !== transcript.trim().toLowerCase()
                  ? [
                      {
                        category: Number(parsed.accentScore || 70) < Number(parsed.grammarScore || 70) ? 'pronunciation' : 'fluency',
                        original: transcript,
                        corrected: parsed.correctedSentence,
                        explanation: parsed.grammarFeedback || 'Konuşma akıcılığı ve telaffuz iyileştirmesi.',
                      },
                    ]
                  : [],
            };
          }
        }
      }
    } catch (_) { }

    // Yerel deterministik gramer/uzunluk/aksan analizi fallback (yalnızca gerçek transcript varsa çalışır)
    const wordLen = spokenWords.length;
    const hasAdvancedConnectors = /\b(because|although|however|actually|honestly|usually|especially|experience|improve|communicate|challenge)\b/i.test(
      transcript
    );
    const hasBasicGrammarSlip = /\b(i am agree|he don't|she don't|i have\s+\d+\s+years|very like|more better|i go yesterday)\b/i.test(
      transcript
    );
    const lengthFactor = Math.min(1, wordLen / 12);
    const calcFluency = Math.min(
      92,
      Math.max(24, Math.round(26 + lengthFactor * 52 + (hasAdvancedConnectors ? 12 : 0)))
    );
    const calcGrammar = Math.min(
      92,
      Math.max(
        22,
        Math.round(30 + lengthFactor * 48 + (hasAdvancedConnectors ? 12 : 0) - (hasBasicGrammarSlip ? 18 : 0))
      )
    );
    const calcAccent = Math.min(
      94,
      Math.max(28, Math.round(whisperConfidence * 65 + lengthFactor * 25))
    );

    return {
      silent: false,
      transcript,
      accentScore: calcAccent,
      grammarScore: calcGrammar,
      fluencyScore: calcFluency,
      detectedCefr: calcGrammar >= 78 ? 'B2' : calcGrammar >= 58 ? 'B1' : calcGrammar >= 42 ? 'A2' : 'A1',
      correctedSentence:
        wordLen < 6
          ? `To be honest, ${transcript.charAt(0).toLowerCase() + transcript.slice(1).replace(/\.$/, '')}, and I'm working on expressing my ideas more fluently.`
          : transcript,
      feedback:
        wordLen < 5
          ? `Cümleniz kısa kaldı (${wordLen} kelime). Üst seviye (B2/C1) puanı için bağlaçlarla ("because", "actually") daha uzun cümleler kurmalısınız.`
          : `Konuşmanızda ${wordLen} kelime algılandı (Aksan netliği: %${calcAccent}, Gramer: %${calcGrammar}).`,
      examinerReply:
        turnIndex === 1
          ? "Thank you for sharing that! Now for your second speaking question: When you travel or talk with native speakers, what is the most challenging part of expressing yourself in English?"
          : "Thank you! I've analyzed your pronunciation, accent clarity, and sentence structure across all speaking tasks.",
    };
  },

  /**
   * Progress Ekranı için klişe tekrarları ortadan kaldıran, kullanıcının son hatalarına ve
   * anlık girdilerine göre sürekli yenilenen AI C1 Cümle Dönüştürücü (3 Farklı Ton) ve Dinamik Drill Üretici
   */
  async generateDynamicProgressInsights({
    customSentence = '',
    telemetry = {},
    cefrLevel = 'B1',
    nextCefr = 'B2',
  } = {}) {
    const userKey = (await this.getGroqApiKey()) || '';
    const targetNext =
      nextCefr ||
      (cefrLevel === 'A1'
        ? 'A2'
        : cefrLevel === 'A2'
          ? 'B1'
          : cefrLevel === 'B1'
            ? 'B2'
            : 'C1');
    const recentMistakes = (telemetry?.scenarioMistakes || [])
      .slice(0, 4)
      .map((m) => m?.original)
      .filter(Boolean);
    const recentWords = [
      ...(telemetry?.quizMistakes || []).slice(0, 3).map((q) => q?.word),
      ...(telemetry?.gapFillMistakes || []).slice(0, 3).map((g) => g?.word),
    ].filter(Boolean);

    const prompt = customSentence
      ? `The learner is currently at CEFR ${cefrLevel} and wants to rewrite this sentence so it is 100% grammatically correct and sounds like a natural ${targetNext}-level English speaker:
"${customSentence}"
CRITICAL: Fix any grammar errors in their sentence directly (do NOT just glue random prefixes or suffixes onto their unedited sentence!).
Respond ONLY with valid JSON:
{
  "upgradedSentence": "Clean, grammatically accurate, natural ${targetNext}-level English rewrite of the exact meaning",
  "keyStructure": "The key ${targetNext} word, connector, or grammar fix applied",
  "explanation": "1-2 clear sentences explaining what was fixed or upgraded for ${targetNext} level"
}`
      : `The learner is currently at CEFR ${cefrLevel} and working toward ${targetNext}.
Recent spoken sentences/mistakes from the learner: ${JSON.stringify(recentMistakes)}
Recent missed vocabulary words: ${JSON.stringify(recentWords)}
Random seed: ${Date.now() % 1000000}-${Math.floor(Math.random() * 99999)}

Generate:
1) 3 realistic sentence upgrades ("rephrases") tailored specifically to move a ${cefrLevel} speaker to ${targetNext} (if recentMistakes exist, genuinely fix and upgrade those exact sentences to ${targetNext}; otherwise create fresh, realistic everyday ${cefrLevel} -> ${targetNext} sentence upgrades). NEVER use generic wrapper clichés like "All things considered", "Pan out", "On the same page", "Break the bank", or "Touch base".
2) 4 fresh grammar & vocabulary practice questions ("drills") specifically targeting ${cefrLevel} -> ${targetNext} progression.

Respond ONLY with valid JSON:
{
  "rephrases": [
    {
      "source": "${cefrLevel} → ${targetNext} Sentence Upgrade",
      "userSaid": "Learner's ${cefrLevel} sentence",
      "nativeUpgrade": "Natural, grammatically clean ${targetNext} version",
      "keyPoint": "Key ${targetNext} structure or vocabulary used",
      "why": "Clear 1-sentence explanation of why this ${targetNext} phrasing is better"
    }
  ],
  "drills": [
    {
      "category": "grammar",
      "sourceTag": "${cefrLevel} → ${targetNext} TARGET DRILL",
      "prompt": "Clear ${cefrLevel} → ${targetNext} grammar or vocabulary question",
      "correct": "Correct ${targetNext}-level answer",
      "options": ["Correct ${targetNext}-level answer", "Plausible wrong option 1", "Plausible wrong option 2"],
      "grammarRule": "${targetNext} Target Structure",
      "explanation": "Clear 1-sentence explanation"
    }
  ]
}`;

    if (userKey && userKey.startsWith('gsk_')) {
      try {
        const gRes = await this._callGroqChatRaw({
          apiKey: userKey,
          messages: [{ role: 'user', content: prompt }],
          jsonMode: true,
          temperature: 0.85,
          timeoutMs: 8500,
        });
        if (gRes.ok && gRes.content) {
          return JSON.parse(gRes.content);
        }
      } catch (_) { }
    }

    try {
      const url = `https://text.pollinations.ai/${encodeURIComponent(prompt)}?model=openai&json=true&seed=${Math.floor(Math.random() * 999999)}`;
      const controller = new AbortController();
      const tId = setTimeout(() => controller.abort(), 5500);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(tId);
      if (res.ok) {
        const raw = await res.text();
        const f = raw.indexOf('{');
        const l = raw.lastIndexOf('}');
        if (f !== -1 && l > f) {
          return JSON.parse(raw.slice(f, l + 1));
        }
      }
    } catch (_) { }

    return null;
  },
  async generateFreshPlacementPack({ levelUpTarget = null, excludeSnippets = [] } = {}) {
    const allowedLevels =
      levelUpTarget?.from && levelUpTarget?.to
        ? [levelUpTarget.from, levelUpTarget.to].filter(Boolean)
        : ['A2', 'B1', 'B2', 'C1'];
    const topics = [
      'daily habits & productivity',
      'city transport & travel',
      'cooking, cafes & food culture',
      'remote work & tech tools',
      'health, sleep & sports',
      'shopping, hobbies & weekend plans',
    ];
    const topic = topics[Math.floor(Math.random() * topics.length)];
    const seed = `${Date.now().toString(36)}_${Math.floor(Math.random() * 9999)}`;
    const avoidStr =
      Array.isArray(excludeSnippets) && excludeSnippets.length > 0
        ? `Avoid: ${excludeSnippets.slice(-10).join(' | ')}`
        : '';

    // Compact JSON prompt (~750 output tokens) to minimize Groq token consumption while varying all 3 sections
    const prompt = `CEFR English exam pack. Seed:${seed}. Topic:${topic}. Allowed levels ONLY:${allowedLevels.join(',')}. ${avoidStr}
Return STRICT JSON:
{
  "adaptive": [{"level":"${allowedLevels[0]}","skill":"grammar","category":"tense_aspect","q":"...","options":["A","B","C","D"],"correct":"A","trExplanation":"1 kısa Türkçe cümle"}],
  "reading": [{"level":"${allowedLevels[0]}","title":"Short Title","passage":"2-3 natural sentences","questions":[{"category":"detail","q":"...","options":["A","B","C","D"],"correct":"A","trExplanation":"1 kısa Türkçe cümle"}]}],
  "listening": [{"level":"${allowedLevels[0]}","audioScript":"1-2 natural spoken sentences","q":"...","options":["A","B","C","D"],"correct":"A","trExplanation":"1 kısa Türkçe cümle"}]
}
Counts: 6 "adaptive" (distributed ONLY in [${allowedLevels.join(',')}], with "_____" blanks), 2 "reading" passages (1 question each, ONLY in [${allowedLevels.join(',')}]), 3 "listening" items (ONLY in [${allowedLevels.join(',')}]). Every options array has 4 distinct items and exact "correct".`;

    const parsePack = (rawText) => {
      try {
        const str = String(rawText || '').trim();
        const first = str.indexOf('{');
        const last = str.lastIndexOf('}');
        if (first === -1 || last <= first) return null;
        const parsed = JSON.parse(str.slice(first, last + 1));
        const allowedSet = new Set(allowedLevels);
        const uid = `${Date.now().toString(36)}_${Math.floor(Math.random() * 999)}`;
        const normOpts = (item) => {
          if (!item?.q || !item?.correct || !Array.isArray(item.options) || item.options.length < 3) {
            return null;
          }
          const uniq = [...new Set([item.correct, ...item.options])].slice(0, 4);
          if (uniq.length < 4) return null;
          return uniq.sort(() => Math.random() - 0.5);
        };

        const adaptive = (Array.isArray(parsed.adaptive) ? parsed.adaptive : [])
          .map((q, i) => {
            const opts = normOpts(q);
            const lvl = allowedSet.has(q?.level) ? q.level : allowedLevels[i % allowedLevels.length];
            if (!opts) return null;
            return {
              id: `ai_ad_${uid}_${i}`,
              level: lvl,
              skill: q.skill === 'vocabulary' ? 'vocabulary' : 'grammar',
              category: q.category || 'grammar_accuracy',
              q: String(q.q).trim(),
              options: opts,
              correct: String(q.correct).trim(),
              trExplanation: String(q.trExplanation || '').trim(),
            };
          })
          .filter(Boolean);

        const reading = (Array.isArray(parsed.reading) ? parsed.reading : [])
          .map((p, i) => {
            const lvl = allowedSet.has(p?.level) ? p.level : allowedLevels[i % allowedLevels.length];
            const qs = (Array.isArray(p?.questions) ? p.questions : [])
              .map((q, j) => {
                const opts = normOpts(q);
                if (!opts) return null;
                return {
                  id: `ai_rd_${uid}_${i}_${j}`,
                  level: lvl,
                  skill: 'reading',
                  category: q.category || 'detail',
                  passageTitle: String(p.title || 'Reading Passage').trim(),
                  passageText: String(p.passage || '').trim(),
                  q: String(q.q).trim(),
                  options: opts,
                  correct: String(q.correct).trim(),
                  trExplanation: String(q.trExplanation || '').trim(),
                };
              })
              .filter(Boolean);
            return p?.passage && qs.length > 0 ? qs : null;
          })
          .filter(Boolean)
          .flat();

        const listening = (Array.isArray(parsed.listening) ? parsed.listening : [])
          .map((l, i) => {
            const opts = normOpts(l);
            const lvl = allowedSet.has(l?.level) ? l.level : allowedLevels[i % allowedLevels.length];
            if (!opts || !l?.audioScript) return null;
            return {
              id: `ai_ls_${uid}_${i}`,
              level: lvl,
              skill: 'listening',
              category: 'detail',
              ttsRate: lvl === 'A2' ? 0.89 : lvl === 'B1' ? 0.96 : 1.02,
              audioScript: String(l.audioScript).trim(),
              q: String(l.q).trim(),
              options: opts,
              correct: String(l.correct).trim(),
              trExplanation: String(l.trExplanation || '').trim(),
            };
          })
          .filter(Boolean);

        if (adaptive.length === 0 && reading.length === 0 && listening.length === 0) return null;
        return { adaptive, reading, listening, isAiGenerated: true };
      } catch (_) {
        return null;
      }
    };

    try {
      const gRes = await this._callGroqChatRaw({
        messages: [{ role: 'user', content: prompt }],
        jsonMode: true,
        temperature: 0.9,
        maxTokens: 920,
        timeoutMs: 11000,
      });
      if (gRes?.ok && gRes.content) {
        const pack = parsePack(gRes.content);
        if (pack) return pack;
      }
    } catch (_) {}

    return null;
  },
  async generateDynamicPlacementExam(excludePrompts = [], levelUpTarget = null) {
    const themes = [
      'modern workplace, negotiations & leadership',
      'urban travel, architecture & cultural shocks',
      'AI, digital privacy & future of education',
      'climate policy, renewable energy & daily habits',
      'psychology, decision-making & social media',
      'entrepreneurship, finance & consumer behavior',
    ];
    const chosenTheme = themes[Math.floor(Math.random() * themes.length)];
    const seed = `${Date.now()}_${Math.floor(Math.random() * 999999)}`;
    const avoidStr = Array.isArray(excludePrompts) && excludePrompts.length > 0
      ? `Avoid repeating these previously asked prompts: ${JSON.stringify(excludePrompts.slice(-16))}`
      : '';

    const isLevelUp = Boolean(levelUpTarget?.from && levelUpTarget?.to);
    const levelInstruction = isLevelUp
      ? `Create a completely fresh, fair 4-stage CEFR Level-Up Exam from ${levelUpTarget.from} to ${levelUpTarget.to}.
CRITICAL DIFFICULTY RULES:
- Strictly stay within ${levelUpTarget.from} and ${levelUpTarget.to}. DO NOT include higher-level idioms, rare C1/C2 words, inversion, or subjunctive if testing A2->B1 or B1->B2.
- Use common, everyday spoken English patterns that learners actually hear and use in daily life.
- 8 "vocab" items at ${levelUpTarget.from} level + 4 "vocab" items at ${levelUpTarget.to} level.
- 8 "gapfill" items at ${levelUpTarget.from} level + 4 "gapfill" items at ${levelUpTarget.to} level using "_____" in "q".
- 3 "listening" items at ${levelUpTarget.from} level + 1 "listening" item at ${levelUpTarget.to} level.`
      : `Create a completely fresh, comprehensive 4-stage CEFR Placement Exam strictly ordered from A2 to C1.
1. "vocab": 12 items IN ORDER (3 A2, then 3 B1, then 3 B2, then 3 C1). A2 and B1 items MUST test common everyday vocabulary and daily expressions; B2 and C1 step up to collocations and nuance.
2. "gapfill": 12 items IN ORDER (3 A2, then 3 B1, then 3 B2, then 3 C1) using "_____" in "q". A2 and B1 MUST test everyday grammar and common spoken patterns; B2 and C1 test complex connectors and nuance.
3. "listening": 4 items IN ORDER (1 A2, 1 B1, 1 B2, 1 C1) each with "audioScript" (natural everyday spoken English 1-2 sentences), "q", "correct", and 4 "options".`;

    const speakingInstruction = isLevelUp
      ? `4. "speaking": 2 simple Read-Aloud items ONLY (no open-ended questions):
   - Item 1: "mode": "read_aloud", "lvl": "${levelUpTarget.from}", "title": "Part 1/2 • ${levelUpTarget.from} Read Aloud", "instruction": "Read the sentence below clearly.", "targetSentence": "natural everyday ${levelUpTarget.from} sentence"
   - Item 2: "mode": "read_aloud", "lvl": "${levelUpTarget.to}", "title": "Part 2/2 • ${levelUpTarget.to} Read Aloud", "instruction": "Read the sentence below clearly.", "targetSentence": "natural everyday ${levelUpTarget.to} sentence"`
      : `4. "speaking": 3 Read-Aloud items progressing A2 → B1 → B2 (clear, everyday sentences to read aloud):
   - Item 1: "mode": "read_aloud", "lvl": "A2", "title": "Part 1/3 • A2 Pronunciation", "instruction": "Read the sentence below clearly.", "targetSentence": "..."
   - Item 2: "mode": "read_aloud", "lvl": "B1", "title": "Part 2/3 • B1 Everyday Rhythm", "instruction": "Read the sentence below clearly.", "targetSentence": "..."
   - Item 3: "mode": "read_aloud", "lvl": "B2", "title": "Part 3/3 • B2 Natural Fluency", "instruction": "Read the sentence below clearly.", "targetSentence": "..."`;

    const prompt = `You are a practical Cambridge/CEFR English Assessment Designer.
${levelInstruction}
Theme focus for variety: ${chosenTheme}.
Random seed: ${seed}.
${avoidStr}

Requirements (ALL options arrays MUST have 4 distinct choices, and "correct" MUST match one element in "options" verbatim):
1. "vocab": 12 items total.
2. "gapfill": 12 items total.
3. "listening": 4 items total, each with "audioScript" (natural spoken English 1-2 sentences), "q", "correct", and 4 "options".
${speakingInstruction}

Respond ONLY with valid JSON:
{
  "vocab": [{ "lvl": "A2", "q": "...", "correct": "...", "options": ["...", "...", "...", "..."] }],
  "gapfill": [{ "lvl": "A2", "q": "...", "correct": "...", "options": ["...", "...", "...", "..."] }],
  "listening": [{ "lvl": "A2", "audioScript": "...", "q": "...", "correct": "...", "options": ["...", "...", "...", "..."] }],
  "speaking": [{ "id": "sp_1", "mode": "read_aloud", "lvl": "A2", "title": "...", "instruction": "...", "targetSentence": "..." }]
}`;

    const parseAndValidate = (rawObj) => {
      if (!rawObj || typeof rawObj !== 'object') return null;
      const weightFor = (lvl) => (lvl === 'C1' ? 2.3 : lvl === 'B2' ? 1.9 : lvl === 'B1' ? 1.5 : 1.1);
      const shuffle = (arr) => [...arr].sort(() => Math.random() - 0.5);
      const cleanChoice = (list, minLen) => {
        if (!Array.isArray(list) || list.length < minLen) return null;
        const out = [];
        for (const item of list) {
          if (!item?.q || !item?.correct || !Array.isArray(item?.options) || item.options.length < 4) continue;
          const opts = item.options.includes(item.correct) ? item.options.slice(0, 4) : [item.correct, ...item.options.slice(0, 3)];
          out.push({
            ...item,
            lvl: ['A2', 'B1', 'B2', 'C1'].includes(item.lvl) ? item.lvl : 'B1',
            weight: weightFor(item.lvl),
            options: shuffle(opts),
          });
        }
        return out.length >= minLen ? out : null;
      };
      const vocab = cleanChoice(rawObj.vocab, 8);
      const gapfill = cleanChoice(rawObj.gapfill, 8);
      const listening = cleanChoice(rawObj.listening, 3)?.filter((x) => x.audioScript);
      const speaking = Array.isArray(rawObj.speaking) && rawObj.speaking.length >= 3
        ? rawObj.speaking.map((s, idx) => ({
          id: s.id || `ai_sp_${idx}_${Date.now()}`,
          mode: s.mode === 'read_aloud' ? 'read_aloud' : 'spontaneous',
          turnIndex: s.turnIndex || idx,
          lvl: s.lvl || ['A2', 'B1', 'B2', 'C1'][idx] || 'B1',
          title: s.title || `Part ${idx + 1}/4`,
          instruction: s.instruction || 'Respond naturally in English.',
          ...(s.targetSentence ? { targetSentence: s.targetSentence } : {}),
          ...(s.questionPrompt ? { questionPrompt: s.questionPrompt } : {}),
        }))
        : null;
      if (!vocab || !gapfill || !listening || !speaking) return null;
      return { vocab, gapfill, listening, speaking, isAiGenerated: true };
    };

    const extractJsonObj = (rawText) => {
      const str = String(rawText || '').trim();
      const first = str.indexOf('{');
      const last = str.lastIndexOf('}');
      if (first === -1 || last <= first) return null;
      return JSON.parse(str.slice(first, last + 1));
    };

    try {
      const userKey = await this.getGroqApiKey();
      if (userKey && userKey.startsWith('gsk_')) {
        const gRes = await this._callGroqChatRaw({
          apiKey: userKey,
          messages: [{ role: 'user', content: prompt }],
          jsonMode: true,
          temperature: 0.95,
          timeoutMs: 13000,
        });
        if (gRes.ok && gRes.content) {
          const parsed = parseAndValidate(extractJsonObj(gRes.content));
          if (parsed) return parsed;
        }
      }
    } catch (_) { }

    try {
      const geminiKey = this.getGeminiApiKey();
      if (geminiKey) {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`;
        const controller = new AbortController();
        const tId = setTimeout(() => controller.abort(), 13000);
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.95,
              responseMimeType: 'application/json',
            },
          }),
        });
        clearTimeout(tId);
        if (res.ok) {
          const data = await res.json();
          const txt = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
          const parsed = parseAndValidate(extractJsonObj(txt));
          if (parsed) return parsed;
        }
      }
    } catch (_) { }

    try {
      const url = `https://text.pollinations.ai/${encodeURIComponent(prompt)}?model=openai&json=true&seed=${Math.floor(Math.random() * 999999)}`;
      const controller = new AbortController();
      const tId = setTimeout(() => controller.abort(), 9000);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(tId);
      if (res.ok) {
        const raw = await res.text();
        const parsed = parseAndValidate(extractJsonObj(raw));
        if (parsed) return parsed;
      }
    } catch (_) { }

    return null;
  },
  async generateFreshPlacementPack({ levelUpTarget = null, excludeSnippets = [] } = {}) {
    const allowedLevels =
      levelUpTarget?.from && levelUpTarget?.to
        ? [levelUpTarget.from, levelUpTarget.to].filter(Boolean)
        : ['A2', 'B1', 'B2', 'C1'];
    const topics = [
      'daily habits & productivity',
      'city transport & travel',
      'cooking, cafes & food culture',
      'remote work & tech tools',
      'health, sleep & sports',
      'shopping, hobbies & weekend plans',
    ];
    const topic = topics[Math.floor(Math.random() * topics.length)];
    const seed = `${Date.now().toString(36)}_${Math.floor(Math.random() * 9999)}`;
    const avoidStr =
      Array.isArray(excludeSnippets) && excludeSnippets.length > 0
        ? `Avoid: ${excludeSnippets.slice(-10).join(' | ')}`
        : '';

    // Compact JSON prompt (~750 output tokens) to minimize Groq token consumption while varying all 3 sections
    const prompt = `CEFR English exam pack. Seed:${seed}. Topic:${topic}. Allowed levels ONLY:${allowedLevels.join(',')}. ${avoidStr}
Return STRICT JSON:
{
  "adaptive": [{"level":"${allowedLevels[0]}","skill":"grammar","category":"tense_aspect","q":"...","options":["A","B","C","D"],"correct":"A","trExplanation":"1 kısa Türkçe cümle"}],
  "reading": [{"level":"${allowedLevels[0]}","title":"Short Title","passage":"2-3 natural sentences","questions":[{"category":"detail","q":"...","options":["A","B","C","D"],"correct":"A","trExplanation":"1 kısa Türkçe cümle"}]}],
  "listening": [{"level":"${allowedLevels[0]}","audioScript":"1-2 natural spoken sentences","q":"...","options":["A","B","C","D"],"correct":"A","trExplanation":"1 kısa Türkçe cümle"}]
}
Counts: 6 "adaptive" (distributed ONLY in [${allowedLevels.join(',')}], with "_____" blanks), 2 "reading" passages (1 question each, ONLY in [${allowedLevels.join(',')}]), 3 "listening" items (ONLY in [${allowedLevels.join(',')}]). Every options array has 4 distinct items and exact "correct".`;

    const parsePack = (rawText) => {
      try {
        const str = String(rawText || '').trim();
        const first = str.indexOf('{');
        const last = str.lastIndexOf('}');
        if (first === -1 || last <= first) return null;
        const parsed = JSON.parse(str.slice(first, last + 1));
        const allowedSet = new Set(allowedLevels);
        const uid = `${Date.now().toString(36)}_${Math.floor(Math.random() * 999)}`;
        const normOpts = (item) => {
          if (!item?.q || !item?.correct || !Array.isArray(item.options) || item.options.length < 3) {
            return null;
          }
          const uniq = [...new Set([item.correct, ...item.options])].slice(0, 4);
          if (uniq.length < 4) return null;
          return uniq.sort(() => Math.random() - 0.5);
        };

        const adaptive = (Array.isArray(parsed.adaptive) ? parsed.adaptive : [])
          .map((q, i) => {
            const opts = normOpts(q);
            const lvl = allowedSet.has(q?.level) ? q.level : allowedLevels[i % allowedLevels.length];
            if (!opts) return null;
            return {
              id: `ai_ad_${uid}_${i}`,
              level: lvl,
              skill: q.skill === 'vocabulary' ? 'vocabulary' : 'grammar',
              category: q.category || 'grammar_accuracy',
              q: String(q.q).trim(),
              options: opts,
              correct: String(q.correct).trim(),
              trExplanation: String(q.trExplanation || '').trim(),
            };
          })
          .filter(Boolean);

        const reading = (Array.isArray(parsed.reading) ? parsed.reading : [])
          .map((p, i) => {
            const lvl = allowedSet.has(p?.level) ? p.level : allowedLevels[i % allowedLevels.length];
            const qs = (Array.isArray(p?.questions) ? p.questions : [])
              .map((q, j) => {
                const opts = normOpts(q);
                if (!opts) return null;
                return {
                  id: `ai_rd_${uid}_${i}_${j}`,
                  level: lvl,
                  skill: 'reading',
                  category: q.category || 'detail',
                  passageTitle: String(p.title || 'Reading Passage').trim(),
                  passageText: String(p.passage || '').trim(),
                  q: String(q.q).trim(),
                  options: opts,
                  correct: String(q.correct).trim(),
                  trExplanation: String(q.trExplanation || '').trim(),
                };
              })
              .filter(Boolean);
            return p?.passage && qs.length > 0 ? qs : null;
          })
          .filter(Boolean)
          .flat();

        const listening = (Array.isArray(parsed.listening) ? parsed.listening : [])
          .map((l, i) => {
            const opts = normOpts(l);
            const lvl = allowedSet.has(l?.level) ? l.level : allowedLevels[i % allowedLevels.length];
            if (!opts || !l?.audioScript) return null;
            return {
              id: `ai_ls_${uid}_${i}`,
              level: lvl,
              skill: 'listening',
              category: 'detail',
              ttsRate: lvl === 'A2' ? 0.89 : lvl === 'B1' ? 0.96 : 1.02,
              audioScript: String(l.audioScript).trim(),
              q: String(l.q).trim(),
              options: opts,
              correct: String(l.correct).trim(),
              trExplanation: String(l.trExplanation || '').trim(),
            };
          })
          .filter(Boolean);

        if (adaptive.length === 0 && reading.length === 0 && listening.length === 0) return null;
        return { adaptive, reading, listening, isAiGenerated: true };
      } catch (_) {
        return null;
      }
    };

    try {
      const gRes = await this._callGroqChatRaw({
        messages: [{ role: 'user', content: prompt }],
        jsonMode: true,
        temperature: 0.9,
        maxTokens: 920,
        timeoutMs: 11000,
      });
      if (gRes?.ok && gRes.content) {
        const pack = parsePack(gRes.content);
        if (pack) return pack;
      }
    } catch (_) {}

    return null;
  },
  async evaluatePlacementWriting({ taskPrompt = '', userText = '', targetLevel = 'B1' } = {}) {
    const clean = String(userText || '').trim();
    const words = clean.split(/\s+/).filter(Boolean);
    if (words.length < 3) {
      return {
        cefrEstimate: 'A2',
        overallScore: 28,
        subScores: { grammarAccuracy: 28, vocabularyRange: 25, coherence: 30, taskCompletion: 25 },
        mistakes: [
          {
            category: 'task_completion',
            skill: 'writing',
            original: clean || '(boş)',
            corrected: 'Please write at least one complete English sentence.',
            explanation: 'Yanıt çok kısa olduğu için tam değerlendirilemedi.',
          },
        ],
      };
    }

    const prompt = `You are a Cambridge/CEFR Writing Examiner.
Task prompt: "${taskPrompt}"
Target reference level: ${targetLevel}
Student response: "${clean}"

Score strictly on a 15-95 scale for:
- grammarAccuracy
- vocabularyRange
- coherence
- taskCompletion

Return ONLY valid JSON:
{
  "cefrEstimate": "A2|B1|B2|C1",
  "overallScore": 65,
  "subScores": {
    "grammarAccuracy": 64,
    "vocabularyRange": 62,
    "coherence": 68,
    "taskCompletion": 66
  },
  "mistakes": [
    {
      "category": "present_perfect|past_simple|articles|prepositions|word_order|collocations|vocabulary_range|coherence|grammar_accuracy",
      "skill": "writing",
      "original": "exact wrong phrase or sentence",
      "corrected": "natural corrected English",
      "explanation": "1 short clear Turkish explanation"
    }
  ]
}`;

    const estScore = Math.min(82, Math.max(35, 36 + words.length * 1.4));
    const estCefr = estScore >= 72 ? 'B2' : estScore >= 52 ? 'B1' : 'A2';
    const fallbackResult = {
      cefrEstimate: estCefr,
      overallScore: Math.round(estScore),
      subScores: {
        grammarAccuracy: Math.round(estScore),
        vocabularyRange: Math.round(estScore - 2),
        coherence: Math.round(estScore + 2),
        taskCompletion: Math.round(estScore),
      },
      mistakes: [],
    };

    const validated = await executeValidatedJson({
      label: 'evaluatePlacementWriting',
      schema: PlacementWritingSchema,
      fallback: fallbackResult,
      maxRetries: 1,
      callFn: (attempt, prevErr) =>
        this._callGroqChatRaw({
          messages: [{ role: 'user', content: attempt > 0 ? `${prompt}\nFix JSON error: ${prevErr}` : prompt }],
          jsonMode: true,
          temperature: 0.25,
          timeoutMs: 9000,
        }),
    });

    const parsed = validated.data || fallbackResult;
    return {
      cefrEstimate: ['A2', 'B1', 'B2', 'C1'].includes(parsed.cefrEstimate) ? parsed.cefrEstimate : 'B1',
      overallScore: Math.min(96, Math.max(20, Number(parsed.overallScore || 55))),
      subScores: parsed.subScores || fallbackResult.subScores,
      mistakes: Array.isArray(parsed.mistakes) ? parsed.mistakes.slice(0, 4) : [],
    };
  },
};
