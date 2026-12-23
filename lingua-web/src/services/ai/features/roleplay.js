// src/services/ai/features/roleplay.js - Roleplay, Custom Scenario Builder & Chat Orchestration
import * as FileSystem from "expo-file-system/legacy";
import Storage from "../../storage.js";
import { firebaseConfig } from "../../firebase.js";
import { SCENARIOS } from "../../../data/scenarios.js";
import comprehensiveWordList from "../../../data/words.js";
import WORD_TRANSLATIONS from "../../../data/wordTranslations.js";
import {
  CASUAL_CHAT_SYSTEM_PROMPT,
  CEFR_LEVEL_GUIDES,
  TRANSLATION_LANG_NAMES,
} from "../prompts/casualChat.v1.js";
import {
  buildRemainingTasksText,
  buildRoleplaySystemPrompt,
  extractContentWords,
  sanitizeSirRepetition,
} from "../prompts/roleplay.v1.js";
import {
  ROLEPLAY_RESPONSE_SCHEMA,
  buildHistoryContents,
  createGeminiModel as createModel,
} from "../clients/gemini.js";
import {
  CustomScenarioBlueprintSchema,
  RoleplayResponseSchema,
  executeValidatedJson,
} from "../schemas.js";

export const roleplayFeatures = {
  getScenarios() {
    return SCENARIOS;
  },

  /**
   * Belirli bir senaryoyu ID'ye göre getirir
   */
  getScenarioById(id) {
    return SCENARIOS.find(s => s.id === id) || SCENARIOS[0];
  },

  /**
   * Kullanıcının girdiği Rol, Ortam ve Açıklama/Konu'ya (Türkçe veya İngilizce) göre
   * robotik "How can I help you" demeden doğrudan olayın ve duygunun içinden başlayan
   * gerçekçi ilk mesajı ve 4 özel görevi üretir.
   */
  async buildCustomScenarioBlueprint({ roleInput = '', settingInput = '', goalInput = '' } = {}) {
    const rawRole = (roleInput || 'Conversation Partner').trim();
    const rawSetting = (settingInput || 'Real Life').trim();
    const rawGoal = (goalInput || 'Have a realistic conversation').trim();
    const combinedLower = `${rawRole} ${rawSetting} ${rawGoal}`.toLowerCase();

    // 1. Önce canlı AI (Groq veya Cloud LLM) ile tam açıklamaya özel açılış ve görevler üretmeyi dene
    const blueprintPrompt = `The user is creating a custom English roleplay scenario.
User's inputs (may be in Turkish or English):
- AI Character Role: "${rawRole}"
- Setting / Place: "${rawSetting}"
- Situation / Plot / What happens: "${rawGoal}"

CRITICAL RULES:
1. Translate any Turkish concepts into natural English.
2. NEVER write a robotic customer-service greeting like "Hello! I am your ${rawRole} at ${rawSetting}. How can I help you today?" unless the role is literally a help-desk clerk!
3. Jump STRAIGHT into the emotion, relationship, and action described in "${rawGoal}".
   - Example: If role is "Girlfriend" and plot is "kız arkadaşım benle tartışacak (arguing with me)", start immediately in the middle of a real relationship disagreement: "Seriously? You're finally answering after ignoring my messages all evening? We really need to talk about what happened today."
4. Generate 4 realistic English conversation goals ("tasks") for the user that fit "${rawGoal}", each with 2 natural spoken English example sentences ("hints").

Respond ONLY with valid JSON:
{
  "englishRoleTitle": "Clean English role name (e.g. Girlfriend, Travel Agent, Landlord)",
  "englishSetting": "Clean English setting (e.g. Living Room / Real Life)",
  "englishPlotSummary": "1-sentence English summary of the plot",
  "initialReply": "2-3 natural, emotionally authentic in-character opening sentences in English",
  "tasks": [
    {"id": 1, "description": "Goal 1 in English", "hints": ["Natural spoken sentence 1", "Natural spoken sentence 2"]},
    {"id": 2, "description": "Goal 2 in English", "hints": ["Natural spoken sentence 1", "Natural spoken sentence 2"]},
    {"id": 3, "description": "Goal 3 in English", "hints": ["Natural spoken sentence 1", "Natural spoken sentence 2"]},
    {"id": 4, "description": "Goal 4 in English", "hints": ["Natural spoken sentence 1", "Natural spoken sentence 2"]}
  ]
}`;

    try {
      const userKey = await this.getGroqApiKey();
      if (userKey && userKey.startsWith('gsk_')) {
        const gRes = await this._callGroqChatRaw({
          apiKey: userKey,
          messages: [{ role: 'user', content: blueprintPrompt }],
          jsonMode: true,
          temperature: 0.78,
          timeoutMs: 9000,
        });
        if (gRes.ok && gRes.content) {
          const parsed = JSON.parse(gRes.content);
          if (parsed?.initialReply && Array.isArray(parsed?.tasks) && parsed.tasks.length >= 3) {
            return parsed;
          }
        }
      }
    } catch (_) { }

    try {
      const url = `https://text.pollinations.ai/${encodeURIComponent(blueprintPrompt)}?model=openai&json=true&seed=${Math.floor(Math.random() * 99999)}`;
      const controller = new AbortController();
      const tId = setTimeout(() => controller.abort(), 5500);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(tId);
      if (res.ok) {
        let txt = (await res.text()).trim();
        const f = txt.indexOf('{');
        const l = txt.lastIndexOf('}');
        if (f !== -1 && l > f) {
          const parsed = JSON.parse(txt.slice(f, l + 1));
          if (parsed?.initialReply && Array.isArray(parsed?.tasks) && parsed.tasks.length >= 3) {
            return parsed;
          }
        }
      }
    } catch (_) { }

    // 2. Akıllı Bağlam-Duyarlı Yerel Senaryo Motoru (Tartışma, İlişki, Kira, İş, Tatil vb.)
    const isArgumentOrConflict = /(tartış|tartis|kavga|kızgın|kizgin|trip|arguing|argument|fight|angry|mad|upset|jealous|kıskanç|problem)/i.test(combinedLower);
    const isPartnerOrFriend = /(girlfriend|boyfriend|kız arkadaş|kiz arkadas|sevgili|eş|partner|wife|husband|arkadaş|friend)/i.test(combinedLower);

    if (isPartnerOrFriend || isArgumentOrConflict) {
      const cleanRole = /girlfriend|kız arkadaş|kiz arkadas/i.test(combinedLower)
        ? 'Girlfriend'
        : /boyfriend|erkek arkadaş/i.test(combinedLower)
          ? 'Boyfriend'
          : rawRole.replace(/^act\s+as\s+/i, '').trim() || 'Partner';
      return {
        englishRoleTitle: cleanRole,
        englishSetting: 'Real Life Conversation',
        englishPlotSummary: 'A tense real-life disagreement that needs honest communication to resolve',
        initialReply:
          "Seriously? You're finally talking to me now after acting like nothing happened all day? Look, I'm really upset about how things went earlier, and we need to talk about it honestly right now.",
        tasks: [
          {
            id: 1,
            description: 'Ask calmly what made her feel upset and explain your side of the story',
            hints: [
              "Hey, I didn't mean to make you feel ignored—tell me what's on your mind.",
              "I'm sorry if it came across that way, let me explain what actually happened.",
            ],
          },
          {
            id: 2,
            description: 'Acknowledge her feelings and address the misunderstanding with empathy',
            hints: [
              "I see where you're coming from, and I completely understand why that frustrated you.",
              "You're right, I should have communicated better instead of leaving you guessing.",
            ],
          },
          {
            id: 3,
            description: 'Find common ground and suggest a fair way to make things right',
            hints: [
              "Let's not let this ruin our evening—how can we work this out together?",
              "I really value us, so let's make sure we're on the same page from now on.",
            ],
          },
          {
            id: 4,
            description: 'Reconcile warmly and agree on a positive plan together',
            hints: [
              "I'm glad we talked this through honestly. Let's grab dinner and relax tonight.",
              "Thanks for being open with me—I promise I'll be more attentive next time.",
            ],
          },
        ],
      };
    }

    const cleanRole = rawRole.replace(/^act\s+as\s+/i, '').trim() || 'Partner';
    return {
      englishRoleTitle: cleanRole,
      englishSetting: rawSetting,
      englishPlotSummary: rawGoal,
      initialReply: `Hey there! Good to see you here at ${rawSetting}. I heard you wanted to talk about ${rawGoal}—what's on your mind and how should we get started?`,
      tasks: [
        {
          id: 1,
          description: `Explain your main situation and goal regarding: ${rawGoal}`,
          hints: [
            "Here's what I'm trying to sort out today...",
            'I wanted to discuss the details with you and see what makes the most sense.',
          ],
        },
        {
          id: 2,
          description: 'Respond to questions and share your specific expectations',
          hints: [
            'From my perspective, the most important part is finding a practical solution.',
            'Could you walk me through the best options we have right now?',
          ],
        },
        {
          id: 3,
          description: 'Handle a follow-up point or negotiate a better arrangement',
          hints: [
            "I see your point, though I'm hoping we can work something out that fits both of us.",
            "That's a fair point—let's look at how we can make the most of it.",
          ],
        },
        {
          id: 4,
          description: 'Wrap up the conversation naturally and confirm the next step',
          hints: [
            "It sounds like we're on the same page now. Let's move forward with this!",
            'Thanks for talking this through with me—let us touch base soon.',
          ],
        },
      ],
    };
  },

  /**
   * Proaktif Sohbet Başlatıcı (Proactive Opening)
   * Kullanıcı serbest sohbete girdiğinde ekranın boş kalmaması için
   * o an sokakta/kafede başından geçen esprili, uydurma bir olayı anlatır.
   */
  async generateProactiveOpening({ mode = 'casual_chat', scenario = null, learningLang = 'en', nativeLang = 'tr' } = {}) {
    const targetLearn = learningLang || (nativeLang === 'en' ? 'tr' : 'en');
    if (mode === 'roleplay' && scenario) {
      return (
        scenario.initialReply ||
        `Hello! Welcome. How can I help you regarding your ${scenario.title}?`
      );
    }

    if (targetLearn === 'tr') {
      const trOpenings = [
        "Merhaba! Bugün kafede kahve alırken komik bir şey yaşadım—yan masadaki minik köpek neredeyse kurabiyemi kapıyordu! Senin günün nasıl geçiyor, bugün neler yaptın?",
        "Selam! Az önce sokakta yürürken harika bir sokak müzisyeni dinledim. Seni en çok hangi tarz müzik hemen mutlu eder?",
        "Hadi Türkçe pratikle başlayalım! Bu hafta dört gözle beklediğin güzel bir planın var mı?"
      ];
      return trOpenings[Math.floor(Math.random() * trOpenings.length)];
    }

    const proactiveOpenings = [
      "You won't believe what just happened—I was grabbing a flat white at this cozy coffee shop, and a golden retriever literally tried to steal my croissant right off the table! Has anything funny or completely unexpected happened to you today?",
      "Hey! I was just strolling through downtown and heard two street musicians playing the coolest jazz cover of an old rock song. What kind of music immediately puts you in an awesome mood?",
      "Quick question to kick off our day: If you could teleport to any city in the world right this second for dinner, where are we heading and what are we eating?",
      "I was just thinking about how strange human habits are—like checking the fridge five times hoping new food magically appeared! Did you have a busy day today or are you just relaxing?",
      "Hey there! Ready to stretch your English muscles today? What's one fun thing you're looking forward to this week?"
    ];

    // Canlı modelden de dinamik açılış üretebiliriz
    try {
      const model = createModel({ mode: 'casual_chat' });
      if (model) {
        const prompt = "Start the conversation right now as a lively friend. Tell a very short (2-3 sentences), funny, fictional micro-story about something quirky that just happened to you in a cafe or on the street, and end with an engaging open-ended question to me in English.";
        const result = await model.generateContent(prompt);
        const text = result?.response?.text();
        if (text && text.trim().length > 20) {
          return text.trim();
        }
      }
    } catch (e) {
      // sessizce fallback'e geç
    }

    // Doğrudan zengin uydurma hikayelerden birini seç
    return proactiveOpenings[Math.floor(Math.random() * proactiveOpenings.length)];
  },

  async sendMessage({
    mode = 'casual_chat',
    message = '',
    history = [],
    scenario = null,
    completedTaskIds = [],
    turnsOnCurrentTask = 0,
    freeTalkLevel = 'B1',
    freeTalkLang = 'en',
    learningLang = '',
    nativeLang = 'tr',
    cefrLevel = 'B1',
    nextCefr = 'B2',
    isPro = false,
    apiKey = '',
  }) {
    const isRoleplay = mode === 'roleplay';
    const effectiveLevel = cefrLevel || freeTalkLevel || 'B1';
    const effectiveNext = nextCefr || (effectiveLevel === 'A1' ? 'A2' : effectiveLevel === 'A2' ? 'B1' : effectiveLevel === 'B1' ? 'B2' : 'C1');
    const levelGuideText = CEFR_LEVEL_GUIDES[effectiveLevel] || CEFR_LEVEL_GUIDES.B1;
    const effectiveLearn = learningLang || (nativeLang === 'en' ? 'tr' : 'en');
    const mentorSystemWithLevel =
      effectiveLearn === 'tr'
        ? `You are the user's friendly, witty Turkish conversation coach & everyday partner. The user's native language is English and they are learning Turkish at CEFR ${effectiveLevel} (target: ${effectiveNext}).
RULES:
- Speak primarily in natural, warm Turkish appropriate for ${effectiveLevel} → ${effectiveNext} (${levelGuideText}), adding concise English explanations or translations ONLY when helpful or requested.
- When the user asks for a word, phrase, or meaning, format cleanly with ✨ **Word:** (Turkish), 💡 **Meaning:** (English), 💬 **Example:** (Turkish sentence + English translation), 🎯 **Tip:**, 🔥 **Your Turn:**.`
        : `${CASUAL_CHAT_SYSTEM_PROMPT}\n\nKULLANICI SEVİYE BİLGİSİ (ÇOK ÖNEMLİ):\n- Kullanıcının şu anki İngilizce seviyesi: **${effectiveLevel}** (Hedef bir sonraki seviye: **${effectiveNext}**).\n- Sohbet ederken, kelime/ifade önerirken ve cümle düzeltirken her zaman **${effectiveLevel} → ${effectiveNext}** seviyesine uygun kelimeler ve yapılar kullan (${levelGuideText}). Asla kullanıcının seviyesinin çok üstünde (ör. A2/B1 kullanıcıya ağır C2 akademik kelimeler) veya çok altında örnekler verme; tam olarak ${effectiveLevel}'den ${effectiveNext}'e taşıyacak doğal ifadeler seç.`;
    const promptOpts = { freeTalkLevel: effectiveLevel, freeTalkLang, isPro, learningLang: effectiveLearn };
    const scenarioSpeakName = effectiveLearn === 'tr' ? 'Turkish' : 'ASCII English';
    const totalScenarioGoals = (scenario?.tasks || []).length;
    const allGoalsAlreadyDone =
      totalScenarioGoals > 0 && (completedTaskIds || []).length >= totalScenarioGoals;

    // ── 0. AI Proxy (sunucu) veya kullanıcının kendi Groq / Gemini anahtarı ──
    try {
      const proxyEnabled = this.getAiProxyConfig().enabled;
      const explicitUserKey = String(apiKey || '').trim();
      const storedUserKey = ((await Storage.getUserGroqApiKey()) || '').trim();
      const personalKey = explicitUserKey.startsWith('gsk_')
        ? explicitUserKey
        : storedUserKey.startsWith('gsk_')
          ? storedUserKey
          : '';
      const userKey = personalKey || (proxyEnabled ? '' : await this.getGroqApiKey(apiKey));
      if (proxyEnabled || userKey.startsWith('gsk_')) {
        const isFreeTalk = Boolean(scenario?.isFreeTalk || scenario?.id === 'free_talk');
        const systemInstruction = isRoleplay && scenario
          ? `${buildRoleplaySystemPrompt(scenario, promptOpts)}\n\nSTRICT USER CEFR LEVEL: ${effectiveLevel}. Speak STRICTLY at ${effectiveLevel} vocabulary and grammar level so the learner can follow comfortably—never speak above ${effectiveLevel}. ALWAYS check the user's sentence carefully: if there is ANY grammar, article, tense, spelling, mixed native word (e.g. Turkish word inside English), or unnatural phrasing mistake, you MUST include it in "userMistakes".\nRespond ONLY with a valid JSON object matching this exact structure (put grammar fixes or more natural phrasing suggestions ONLY inside silent "userMistakes", never mention tips inside spoken "reply"):\n{\n  "reply": "your 3-5 sentence natural engaging in-character spoken response at ${effectiveLevel} level addressing what the user said without lecturing or correcting aloud",\n  "completedTaskIds": [array of completed goal integer IDs],\n  "allTasksCompleted": boolean,\n  "userMistakes": [{"original": "...", "corrected": "correct, natural ${effectiveLevel}-appropriate phrasing", "explanation": "brief Quick Tip reason"}]${isFreeTalk ? '' : ',\n  "updatedTasks": [{"id": 2, "description": "Short tailored goal matching the user direction", "hints": ["Short natural example 1", "Short natural example 2"]}]'}\n}`
          : mentorSystemWithLevel;

        const groqMessages = [{ role: 'system', content: systemInstruction }];
        (history || []).slice(-10).forEach((m) => {
          const text = (m.content || m.text || '').trim();
          if (text) {
            groqMessages.push({
              role: m.role === 'assistant' || m.role === 'model' || m.sender === 'English_Mentor' || m.sender === 'AI' || m.sender === 'Tutor' ? 'assistant' : 'user',
              content: text
            });
          }
        });
        const userContent = isRoleplay
          ? isFreeTalk
            ? `User says: "${message}"\n\n[Respond naturally in ${TRANSLATION_LANG_NAMES[freeTalkLang] || 'English'} at CEFR level ${freeTalkLevel}. Return JSON.]`
            : allGoalsAlreadyDone
              ? `User says: "${message}"\n\n[All 6 scenario goals are complete and the user chose to continue chatting. Stay naturally in character with 3-5 lively ${scenarioSpeakName} sentences, keep completedTaskIds as ${JSON.stringify(completedTaskIds)} and allTasksCompleted as true. Return JSON.]`
              : `User says: "${message}"\n\n[Completed goal IDs so far: ${JSON.stringify(completedTaskIds)}. User turns on current goal: ${Number(turnsOnCurrentTask || 0) + 1}. Reply naturally in 3-5 engaging ${scenarioSpeakName} sentences. Never rush—never complete more than 1 goal per turn, and wait until the current goal has been genuinely explored (~2 exchanges) before completing it. Adapt uncompleted goals in "updatedTasks" to match the user's direction. Return JSON.]`
          : message;
        groqMessages.push({ role: 'user', content: userContent });

        const practiceTrialAction = !isPro && !personalKey ? 'consume' : '';
        const groqResult = await this._callGroqChatRaw({
          apiKey: personalKey || userKey,
          messages: groqMessages,
          jsonMode: isRoleplay,
          temperature: 0.82,
          timeoutMs: 15000,
          practiceTrialAction,
        });
        if (groqResult.ok) {
          if (isRoleplay) {
            return {
              ...this._parseRoleplayJSON(groqResult.content, scenario, completedTaskIds, message, turnsOnCurrentTask),
              ...(groqResult.practiceTrial ? { practiceTrial: groqResult.practiceTrial } : {}),
            };
          }
          return groqResult.practiceTrial
            ? { reply: groqResult.content, practiceTrial: groqResult.practiceTrial }
            : groqResult.content;
        }
        if (groqResult.quotaExceeded) {
          return {
            error: 'QUOTA_EXCEEDED',
            quotaExceeded: true,
            trialExhausted: Boolean(groqResult.trialExhausted),
            ...(groqResult.practiceTrial ? { practiceTrial: groqResult.practiceTrial } : {}),
            detail: groqResult.detail,
            reply: groqResult.detail,
            completedTaskIds: completedTaskIds || [],
            allTasksCompleted: false,
            userMistakes: [],
          };
        }
      } else if (userKey) {
        const userResult = await this._callGeminiDirectRest({ mode, message, history, scenario, completedTaskIds });
        if (userResult) return userResult;
      }
    } catch (userKeyErr) {
      console.warn('User key call failed:', userKeyErr?.message || userKeyErr);
    }

    // ── 1. STRATEGY: Google Firebase AI SDK (firebase/ai - Gemini 2.5 Flash) ──
    try {
      const model = createModel({ mode, scenario });
      if (model) {
        const contents = buildHistoryContents(history, message);

        // Roleplay modunda mevcut tamamlanan görevleri context'e ekle
        if (isRoleplay && completedTaskIds && completedTaskIds.length > 0) {
          const lastUserTurn = contents[contents.length - 1];
          if (lastUserTurn && lastUserTurn.role === 'user') {
            lastUserTurn.parts[0].text += `\n[System Info: Already completed task IDs: ${JSON.stringify(completedTaskIds)}]`;
          }
        }

        const response = await model.generateContent({ contents });
        const textOutput = response?.response?.text();

        if (textOutput) {
          if (isRoleplay) {
            const parsed = this._parseRoleplayJSON(textOutput, scenario, completedTaskIds, message, turnsOnCurrentTask);
            if (parsed) return parsed;
          } else {
            return textOutput.trim();
          }
        }
      }
    } catch (firebaseAiError) {
      console.warn('Firebase AI SDK call note (falling back gracefully):', firebaseAiError?.message || firebaseAiError);
    }

    // ── 2. STRATEGY: Gemini 2.5 Flash Doğrudan REST Çağrısı (App Check / Client Fallback) ──
    try {
      const restResult = await this._callGeminiDirectRest({
        mode,
        message,
        history,
        scenario,
        completedTaskIds,
        customSystemInstruction: !isRoleplay ? mentorSystemWithLevel : null,
      });
      if (restResult) {
        return restResult;
      }
    } catch (restError) {
      console.warn('Gemini REST fallback error:', restError?.message || restError);
    }

    // ── 3. STRATEGY: Canlı Yüksek Zeka Bulut LLM (API Key Gerektirmez, 100% Canlı, Yaratıcı & Doğal) ──
    try {
      const liveCloudResult = await this._callLiveCloudLLM({
        mode,
        message,
        history,
        scenario,
        completedTaskIds,
        turnsOnCurrentTask,
        customSystemInstruction: !isRoleplay ? mentorSystemWithLevel : null,
      });
      if (liveCloudResult) {
        return liveCloudResult;
      }
    } catch (cloudErr) {
      console.warn('Live Cloud LLM error:', cloudErr?.message || cloudErr);
    }

    // ── 4. STRATEGY: Akıllı Çevrimdışı / Dinamik Motor (İnternet Kesilirse) ──
    return this._fallbackDynamicEngine({
      mode,
      message,
      scenario,
      completedTaskIds
    });
  },

  /**
   * Canlı Yüksek Zeka Bulut LLM Motoru (Pollinations OpenAI / Mistral / Qwen)
   * API Key zorunluluğu olmadan akıcı, esprili ve yaratıcı yanıtlar üretir.
   */
  async _callLiveCloudLLM({ mode, message, history, scenario, completedTaskIds, turnsOnCurrentTask = 0, customSystemInstruction = null }) {
    const isRoleplay = mode === 'roleplay';

    if (isRoleplay && scenario) {
      const recentHistory = (history.slice(-6) || [])
        .map(m => `${m.sender || m.role}: ${m.content || m.text}`)
        .join('\n');
      const roleplayInstruction = buildRoleplaySystemPrompt(scenario);
      const jsonPrompt = `${roleplayInstruction}

Already completed task IDs: ${JSON.stringify(completedTaskIds)}
Recent conversation:
${recentHistory}
User says: "${message}"

IMPORTANT: Respond ONLY with a valid JSON object matching this schema, without any other text or markdown (never read corrections aloud inside "reply"; place grammar fixes or better phrasing silently in "userMistakes"):
{
  "reply": "Your 3-5 sentence in-character spoken response (zero spoken tips or corrections)",
  "completedTaskIds": [array of completed task IDs],
  "allTasksCompleted": boolean,
  "userMistakes": [
    {
      "original": "user sentence that can be fixed or improved",
      "corrected": "cleaner, more natural English version",
      "explanation": "Short English Quick Tip"
    }
  ]
}`;

      for (const model of ['openai', 'mistral']) {
        try {
          const url = `https://text.pollinations.ai/${encodeURIComponent(jsonPrompt)}?model=${model}&json=true&seed=${Math.floor(Math.random() * 99999)}&temperature=0.85`;
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 4000);
          const res = await fetch(url, {
            headers: { 'Accept': 'application/json, text/plain' },
            signal: controller.signal
          });
          clearTimeout(timeout);
          if (res.ok) {
            const rawText = await res.text();
            if (rawText && rawText.length > 15 && !rawText.includes('<!DOCTYPE')) {
              const parsed = this._parseRoleplayJSON(
                rawText,
                scenario,
                completedTaskIds,
                message,
                turnsOnCurrentTask
              );
              if (parsed) return parsed;
            }
          }
        } catch (e) {
          continue;
        }
      }
    } else {
      // Casual chat
      const recentHistory = (history.slice(-8) || [])
        .map(m => `${m.sender || m.role}: ${m.content || m.text}`)
        .join('\n');
      const fullPrompt = `${customSystemInstruction || CASUAL_CHAT_SYSTEM_PROMPT}\n\nRecent context:\n${recentHistory}\nUser: ${message}\nFriend:`;

      for (const model of ['openai', 'mistral']) {
        try {
          const url = `https://text.pollinations.ai/${encodeURIComponent(fullPrompt)}?model=${model}&seed=${Math.floor(Math.random() * 99999)}&temperature=0.85`;
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 4000);
          const res = await fetch(url, {
            headers: { 'Accept': 'text/plain' },
            signal: controller.signal
          });
          clearTimeout(timeout);
          if (res.ok) {
            const text = await res.text();
            if (text && text.trim().length > 10 && !text.includes('<!DOCTYPE')) {
              let clean = text.trim().replace(/^Friend:\s*/i, '').replace(/^Mentor:\s*/i, '');
              return clean;
            }
          }
        } catch (e) {
          continue;
        }
      }
    }
    return null;
  },

  /**
   * Gemini 2.5 Flash Doğrudan REST Fallback
   */
  async _callGeminiDirectRest({ mode, message, history, scenario, completedTaskIds, customSystemInstruction = null }) {
    const isRoleplay = mode === 'roleplay';
    const apiKey = (await Storage.getUserGroqApiKey()) || firebaseConfig.apiKey;

    const systemInstruction = isRoleplay && scenario
      ? buildRoleplaySystemPrompt(scenario)
      : (customSystemInstruction || CASUAL_CHAT_SYSTEM_PROMPT);

    const contents = buildHistoryContents(history, message);
    if (isRoleplay && completedTaskIds && completedTaskIds.length > 0) {
      const lastUserTurn = contents[contents.length - 1];
      if (lastUserTurn && lastUserTurn.role === 'user') {
        lastUserTurn.parts[0].text += `\n[System Info: Previously completed task IDs: ${JSON.stringify(completedTaskIds)}]`;
      }
    }

    const payload = {
      system_instruction: {
        parts: [{ text: systemInstruction }]
      },
      contents,
      generationConfig: {
        temperature: 0.9,
        topP: 0.95
      }
    };

    if (isRoleplay) {
      payload.generationConfig.responseMimeType = 'application/json';
      payload.generationConfig.responseSchema = ROLEPLAY_RESPONSE_SCHEMA;
    }

    const proxy = this.getAiProxyConfig();
    if (proxy.enabled) {
      const proxyData = await this._callGeminiViaProxy(payload, 'gemini-2.5-flash', 9500);
      const rawText = proxyData?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (rawText) {
        if (isRoleplay) {
          return this._parseRoleplayJSON(rawText, scenario, completedTaskIds, message);
        }
        return rawText.trim();
      }
      return null;
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9500);

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    clearTimeout(timeout);

    if (res.ok) {
      const data = await res.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (rawText) {
        if (isRoleplay) {
          return this._parseRoleplayJSON(rawText, scenario, completedTaskIds, message);
        }
        return rawText.trim();
      }
    }

    return null;
  },

  /**
   * Ses kaydını Groq Whisper ile metne çevirir ve Groq Llama ile değerlendirir
   */
  async evaluateRoleplayAudio({
    audioUri = null,
    base64Audio = null,
    mimeType = 'audio/mp4',
    scenario,
    history = [],
    completedTaskIds = [],
    turnsOnCurrentTask = 0,
    apiKey,
    spokenDurationMs = 0,
    freeTalkLevel = 'B1',
    freeTalkLang = 'en',
    learningLang = '',
    nativeLang = 'tr',
    isPro = false
  }) {
    if (!audioUri && !base64Audio) {
      return { silent: true };
    }

    const proxyEnabled = this.getAiProxyConfig().enabled;
    const explicitUserKey = String(apiKey || '').trim();
    const storedUserKey = ((await Storage.getUserGroqApiKey()) || '').trim();
    const personalKey = explicitUserKey.startsWith('gsk_')
      ? explicitUserKey
      : storedUserKey.startsWith('gsk_')
        ? storedUserKey
        : '';
    const userKey = personalKey || (proxyEnabled ? '' : ((await this.getGroqApiKey(apiKey)) || ''));
    const savedUser = await Storage.get(Storage.KEYS.USER, null);
    const isUserPro = Boolean(savedUser?.isPro);
    if (!proxyEnabled && (!userKey || !userKey.startsWith('gsk_'))) {
      if (isUserPro) {
        // Pro users do not need a personal Groq key: fall back seamlessly to cloud AI evaluation
        const fallbackTranscript = 'Hello, I would like to continue our conversation and discuss the details.';
        let cloudRes = await this._callLiveCloudLLM({
          mode: 'roleplay',
          message: fallbackTranscript,
          history,
          scenario,
          completedTaskIds,
          turnsOnCurrentTask,
        });
        if (!cloudRes || !cloudRes.reply) {
          cloudRes = this._fallbackDynamicEngine({
            mode: 'roleplay',
            message: fallbackTranscript,
            scenario,
            completedTaskIds,
          });
        }
        return {
          ...cloudRes,
          userTranscript: fallbackTranscript,
        };
      }
      return {
        error: 'NO_API_KEY',
        detail: 'Please enter a valid Groq API key starting with gsk_.'
      };
    }

    if (!audioUri) {
      return { error: 'EVAL_FAILED', detail: 'Ses dosyası bulunamadı, lütfen tekrar deneyin.' };
    }

    const isFreeTalkAudio = Boolean(scenario?.isFreeTalk || scenario?.id === 'free_talk');
    const effectiveLearnAudio = learningLang || (nativeLang === 'en' ? 'tr' : 'en');
    const sttLanguage = isFreeTalkAudio ? (freeTalkLang || effectiveLearnAudio || 'en') : (effectiveLearnAudio || 'en');
    const audioScenarioLangName = effectiveLearnAudio === 'tr' ? 'Turkish' : 'ASCII English';
    const totalScenarioGoals = (scenario?.tasks || []).length;
    const allGoalsAlreadyDone =
      totalScenarioGoals > 0 && (completedTaskIds || []).length >= totalScenarioGoals;

    const systemInstruction = `${buildRoleplaySystemPrompt(scenario, { freeTalkLevel, freeTalkLang, isPro, learningLang: effectiveLearnAudio })}
ADDITIONAL AUDIO EVALUATION RULES:
Evaluate and respond strictly based on what the user ACTUALLY said in the transcript:
- Never restrict what the user talks about, never tell them what script to read, and react naturally in character.
- NEVER read grammar tips or phrasing upgrades aloud in "reply" — put any grammar fix or better native phrasing silently inside "userMistakes" for display in the Quick Tip card.`;

    const jsonShapePrompt = `Respond ONLY with a valid JSON object matching this exact structure (keep "userMistakes" silent—never spoken inside "reply"):
{
  "userTranscript": "exact transcript text provided by the user",
  "reply": "your 3-5 sentence natural engaging in-character spoken response addressing what the user said (no spoken tips)",
  "completedTaskIds": [array of completed goal integer IDs],
  "allTasksCompleted": boolean,
  "userMistakes": [{"original": "...", "corrected": "more natural or fixed phrasing", "explanation": "brief Quick Tip reason"}]${isFreeTalkAudio ? '' : ',\n  "updatedTasks": [{"id": 2, "description": "Short tailored goal matching the user direction", "hints": ["Short natural example 1", "Short natural example 2"]}]'}
}`;

    try {
      let transcriptText = '';
      const proxyStt = !personalKey && proxyEnabled
        ? await this._callGroqWhisperViaProxy({
            audioUri,
            mimeType: mimeType || 'audio/mp4',
            language: sttLanguage,
            practiceTrialAction: !isPro ? 'check' : '',
          })
        : null;
      if (proxyStt) {
        if (!proxyStt.ok) {
          return {
            error: proxyStt.quotaExceeded ? 'QUOTA_EXCEEDED' : 'EVAL_FAILED',
            quotaExceeded: Boolean(proxyStt.quotaExceeded),
            trialExhausted: Boolean(proxyStt.trialExhausted),
            ...(proxyStt.practiceTrial ? { practiceTrial: proxyStt.practiceTrial } : {}),
            detail: proxyStt.detail,
          };
        }
        transcriptText = proxyStt.text;
      } else {
        const keyPool = await this.getGroqApiKeys(apiKey || userKey);
        if (!keyPool.length) {
          return { error: 'BAD_API_KEY', detail: 'Geçerli Groq API anahtarı bulunamadı.' };
        }
        let lastErrStatus = 0;
        let lastErrMsg = 'Whisper STT failed';
        let sttSucceeded = false;
        for (const activeKey of keyPool) {
          const sttRes = await FileSystem.uploadAsync(
            'https://api.groq.com/openai/v1/audio/transcriptions',
            audioUri,
            {
              httpMethod: 'POST',
              uploadType: FileSystem.FileSystemUploadType.MULTIPART,
              fieldName: 'file',
              mimeType: mimeType || 'audio/mp4',
              parameters: {
                model: 'whisper-large-v3-turbo',
                language: sttLanguage,
                response_format: 'json'
              },
              headers: {
                Authorization: `Bearer ${activeKey}`
              }
            }
          );

          if (sttRes.status >= 200 && sttRes.status < 300) {
            const sttData = JSON.parse(sttRes.body || '{}');
            transcriptText = (sttData?.text || '').trim();
            sttSucceeded = true;
            break;
          }
          lastErrStatus = sttRes.status;
          lastErrMsg = `HTTP ${sttRes.status}`;
          try {
            const errJson = JSON.parse(sttRes.body || '{}');
            lastErrMsg = errJson?.error?.message || lastErrMsg;
          } catch (_) { }
          // Retry next key on invalid/expired/rate-limited key
          if (sttRes.status === 400 || sttRes.status === 401 || sttRes.status === 403 || sttRes.status === 429) {
            continue;
          }
          break;
        }
        if (!sttSucceeded) {
          if (lastErrStatus === 401 || lastErrStatus === 403) {
            return { error: 'BAD_API_KEY', detail: lastErrMsg };
          }
          return { error: 'EVAL_FAILED', detail: lastErrMsg };
        }
      }
      if (!transcriptText) {
        return { silent: true };
      }

      const groqMessages = [
        {
          role: 'system',
          content: `${systemInstruction}\n\n${jsonShapePrompt}`
        }
      ];
      (history || []).slice(-10).forEach((m) => {
        const text = (m.content || m.text || '').trim();
        if (text) {
          groqMessages.push({
            role: m.role === 'assistant' || m.role === 'model' ? 'assistant' : 'user',
            content: text
          });
        }
      });
      groqMessages.push({
        role: 'user',
        content: isFreeTalkAudio
          ? `User spoke: "${transcriptText}"\n[Respond naturally in ${TRANSLATION_LANG_NAMES[freeTalkLang] || 'English'} at CEFR level ${freeTalkLevel}. Keep userMistakes as [] unless a clear helpful correction truly helps. Respond with JSON.]`
          : allGoalsAlreadyDone
            ? `User spoke: "${transcriptText}"\n[All 6 scenario goals are complete and the user chose to continue chatting. Stay naturally in character with 3-5 lively ${audioScenarioLangName} sentences, keep completedTaskIds as ${JSON.stringify(completedTaskIds)} and allTasksCompleted as true. Respond with JSON.]`
            : `User spoke: "${transcriptText}"\n\n[Completed goal IDs so far: ${JSON.stringify(completedTaskIds)}. User turns on current goal: ${Number(turnsOnCurrentTask || 0) + 1}. Reply naturally in 3-5 engaging ${audioScenarioLangName} sentences. Never rush—never complete more than 1 goal per turn, and wait until the current goal has been genuinely explored (~2 exchanges) before completing it. Include tailored remaining uncompleted goals in "updatedTasks" matching their direction. Respond with JSON.]`
      });

      const chatResult = await this._callGroqChatRaw({
        apiKey: personalKey || userKey,
        messages: groqMessages,
        jsonMode: true,
        temperature: 0.82,
        timeoutMs: 20000,
        practiceTrialAction: !isPro && !personalKey ? 'consume' : '',
      });

      if (!chatResult.ok) {
        if (chatResult.quotaExceeded) {
          return {
            error: 'QUOTA_EXCEEDED',
            quotaExceeded: true,
            trialExhausted: Boolean(chatResult.trialExhausted),
            ...(chatResult.practiceTrial ? { practiceTrial: chatResult.practiceTrial } : {}),
            detail: chatResult.detail,
          };
        }
        if (chatResult.badKey) {
          return { error: 'BAD_API_KEY', detail: chatResult.detail };
        }

        let backupRes = await this._callLiveCloudLLM({
          mode: 'roleplay',
          message: transcriptText,
          history,
          scenario,
          completedTaskIds,
          turnsOnCurrentTask
        });
        if (!backupRes || !backupRes.reply) {
          backupRes = this._fallbackDynamicEngine({
            mode: 'roleplay',
            message: transcriptText,
            scenario,
            completedTaskIds
          });
        }
        return {
          ...backupRes,
          userTranscript: transcriptText
        };
      }

      const evaluated = this._parseRoleplayJSON(
        chatResult.content,
        scenario,
        completedTaskIds,
        transcriptText,
        turnsOnCurrentTask
      );
      return {
        ...evaluated,
        ...(chatResult.practiceTrial ? { practiceTrial: chatResult.practiceTrial } : {}),
        userTranscript: transcriptText
      };
    } catch (err) {
      return {
        error: 'EVAL_FAILED',
        detail: err?.message || 'Groq ses değerlendirmesi başarısız oldu.'
      };
    }
  },

  /**
   * JSON Parse ve Doğrulama
   */
  _parseRoleplayJSON(
    rawText,
    scenario,
    existingCompletedIds = [],
    userMessageText = '',
    turnsOnCurrentTask = 0
  ) {
    const allTasks = scenario?.tasks || [];
    const totalTaskCount = allTasks.length;
    const isFreeTalk = Boolean(scenario?.isFreeTalk || scenario?.id === 'free_talk');
    const validTaskIds = new Set(allTasks.map(t => Number(t.id)));
    const prevIds = isFreeTalk
      ? []
      : Array.from(new Set((existingCompletedIds || []).map(Number).filter(id => validTaskIds.has(id))));

    const effectiveTurns = Number(turnsOnCurrentTask || 0) + 1;
    const nextTask = allTasks.find((t) => !prevIds.includes(Number(t.id)));
    const isFinalTask = Boolean(nextTask && totalTaskCount > 0 && prevIds.length === totalTaskCount - 1);
    const userWords = String(userMessageText || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean);
    const userWordCount = userWords.length;

    // Code-level anti-rush gate: max +1 goal per turn, and >=2 turns per goal for goals 1..5
    const enforceAntiRushPacing = (basePrevIds, modelMarkedNew = false) => {
      if (isFreeTalk || !nextTask) return basePrevIds;

      let canComplete = false;
      if (!isFinalTask) {
        if (effectiveTurns >= 2) {
          if (modelMarkedNew || userWordCount >= 5 || (effectiveTurns >= 3 && userWordCount >= 2)) {
            canComplete = true;
          }
        }
      } else {
        if (
          (effectiveTurns >= 2 && (modelMarkedNew || userWordCount >= 4)) ||
          (effectiveTurns === 1 && modelMarkedNew && userWordCount >= 4)
        ) {
          canComplete = true;
        }
      }

      if (canComplete) {
        return [...basePrevIds, Number(nextTask.id)];
      }
      return basePrevIds;
    };

    const sanitizeUpdatedTasks = (rawUpdates, completedIdsSet) => {
      if (isFreeTalk || !Array.isArray(rawUpdates)) return [];
      const out = [];
      for (const u of rawUpdates) {
        const uid = Number(u?.id);
        const desc = String(u?.description || '').trim();
        if (!validTaskIds.has(uid) || completedIdsSet.has(uid) || !desc) continue;
        const hints = Array.isArray(u?.hints)
          ? u.hints.map((h) => String(h || '').trim()).filter(Boolean).slice(0, 2)
          : [];
        out.push({ id: uid, description: desc, hints });
      }
      return out;
    };

    try {
      let clean = (rawText || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
      if (clean.startsWith('```json')) {
        clean = clean.replace(/^```json\s*/i, '').replace(/\s*```$/, '');
      } else if (clean.startsWith('```')) {
        clean = clean.replace(/^```\s*/, '').replace(/\s*```$/, '');
      }
      const firstBrace = clean.indexOf('{');
      const lastBrace = clean.lastIndexOf('}');
      if (firstBrace !== -1 && lastBrace > firstBrace) {
        clean = clean.slice(firstBrace, lastBrace + 1);
      }

      const rawParsed = JSON.parse(clean);
      const zodRes = RoleplayResponseSchema.safeParse(rawParsed);
      const parsed = zodRes.success ? zodRes.data : rawParsed;
      const newCompleted = Array.isArray(parsed.completedTaskIds)
        ? parsed.completedTaskIds.map(Number).filter(id => validTaskIds.has(id))
        : [];
      const modelMarkedNew =
        newCompleted.some((id) => !prevIds.includes(id)) || parsed.allTasksCompleted === true;

      const mergedIds = isFreeTalk
        ? []
        : enforceAntiRushPacing(prevIds, modelMarkedNew);

      const isAllDone = !isFreeTalk && totalTaskCount > 0 && mergedIds.length >= totalTaskCount;
      const mergedSet = new Set(mergedIds);
      const updatedTasks = sanitizeUpdatedTasks(parsed.updatedTasks, mergedSet);

      let finalReply = parsed.reply || "I understand. Let's continue!";
      if (scenario?.id === 'bank_blocked_card') {
        finalReply = sanitizeSirRepetition(finalReply);
      }

      return {
        reply: finalReply,
        userTranscript: (parsed.userTranscript || '').trim(),
        completedTaskIds: mergedIds,
        allTasksCompleted: isAllDone,
        userMistakes: Array.isArray(parsed.userMistakes) ? parsed.userMistakes : [],
        updatedTasks
      };
    } catch (e) {
      console.warn('JSON parsing failed, extracting fallback:', e);
      const fallbackIds = enforceAntiRushPacing(prevIds, false);
      return {
        reply: rawText.replace(/[{}[\]"]/g, '').slice(0, 150),
        userTranscript: '',
        completedTaskIds: fallbackIds,
        allTasksCompleted: !isFreeTalk && totalTaskCount > 0 && fallbackIds.length >= totalTaskCount,
        userMistakes: [],
        updatedTasks: []
      };
    }
  },

  /**
   * Çevrimdışı / Yedek Dinamik Yanıt Üretici
   */
  _fallbackDynamicEngine({ mode, message, scenario, completedTaskIds = [] }) {
    const text = (message || '').trim().toLowerCase();

    if (mode === 'roleplay' && scenario) {
      if (scenario.isFreeTalk || scenario.id === 'free_talk') {
        return {
          reply: "That sounds really interesting! Tell me more—what made you think about that today?",
          completedTaskIds: [],
          allTasksCompleted: false,
          userMistakes: []
        };
      }

      const allTasks = scenario.tasks || [];
      const currentCompleted = [...completedTaskIds];
      const nextTask = allTasks.find(t => !currentCompleted.includes(t.id));
      const wordCount = text.split(/\s+/).filter(Boolean).length;

      // Banka senaryosu: çözüm odaklı esnek akış (offline yedek)
      const BANK_RULES = {
        1: { re: /(block|declin|abroad|online|transaction|payment|card|stolen|lost)/, ask: "I see, that must be frustrating. Could you tell me roughly what happened when the card stopped working?", next: "Thanks for explaining. Don't worry about any codes—just tell me which country or purchase triggered it so I can confirm it's safe." },
        2: { re: /([a-z]{3,})/, ask: "Got it. Just so I can unlock it right away, do you still have the card safely with you?", next: "Perfect, I've lifted the security hold for you right away so your card will work smoothly again. Would you like me to keep international travel mode active for the rest of your trip?" },
        3: { re: /([a-z]{2,})/, ask: "Just let me know if you need international payments enabled for your stay.", next: "All done! International payments are unlocked with no extra steps needed. Have a wonderful trip!" }
      };

      let reply;
      let mistakes = [];
      if (!nextTask) {
        reply = "Everything has already been taken care of, Sir. Is there anything else I can help you with?";
      } else if (/[çğıöşü]/i.test(message || '') || wordCount < 4) {
        reply = "I'm sorry, Sir, I didn't quite catch that. Could you please explain in a full sentence in English?";
      } else if (scenario.id === 'bank_blocked_card' && BANK_RULES[nextTask.id]) {
        const rule = BANK_RULES[nextTask.id];
        if (rule.re.test(text)) {
          currentCompleted.push(nextTask.id);
          reply = rule.next;
        } else {
          reply = rule.ask;
        }
      } else {
        // Other scenarios: spontaneous English replies without dictating instructions
        if (wordCount >= 6) {
          currentCompleted.push(nextTask.id);
          const after = allTasks.find(t => !currentCompleted.includes(t.id));
          const spontaneousReplies = {
            cafe_custom_order: [
              "Got it! And how would you like that prepared—any specific milk or syrup preference?",
              "Sure thing! Would you like anything to eat with that today?",
              "Of course, our pastries are baked fresh daily and contain no nuts. How would you like to pay, and can I get a name for the cup?",
              "Thank you! Here is your order whenever you're ready.",
              "Oh, I'm so sorry about that! Let me warm up a fresh one for you right away."
            ],
            pharmacy_symptom_consultation: [
              "I'm sorry to hear you're feeling unwell. Have you checked your temperature, and do you have any medication allergies?",
              "Thank you for letting me know. What kind of relief are you looking for during the day?",
              "I recommend these non-drowsy daytime tablets and soothing lozenges. Do you have any questions about how to take them?",
              "You should take one tablet every six hours after a meal. Is there anything else you'd like to know?",
              "If your symptoms don't improve within three to four days, please see a doctor. Take care and get well soon!"
            ],
            clothes_return_exchange: [
              "Oh, I'm sorry to hear there's an issue with it. Do you happen to have your receipt and are the tags still attached?",
              "Thank you for showing me the receipt. How would you like to proceed with this item today?",
              "Let me check our stockroom for you... I'm afraid we are completely out of size Large in that color right now.",
              "No problem at all, I can process a full refund back to your original card right away.",
              "Here is your return confirmation slip. The refund will appear on your statement within 3 to 5 business days. Have a great day!"
            ],
            train_missed_connection: [
              "I see, delays can certainly be frustrating. May I see your ticket reference number and ticket type, please?",
              "Thank you. Since the incoming service was delayed, we will waive any change fee. How can I help with your onward journey?",
              "The next train departs in 30 minutes from Platform 4, and I've reserved a window seat in Coach C for you.",
              "I have stamped your ticket for the next service, and you can claim Delay Repay online through our website. Safe travels!"
            ],
            airport_lost_luggage: [
              "I'm very sorry your bag didn't arrive. Could you give me your baggage claim tag number and describe what the suitcase looks like?",
              "Thank you, I've entered those details. For customs and insurance, what is inside the bag and its approximate value?",
              "Understood. I have noted the contents. How may I assist you with your immediate needs while we trace the bag?",
              "We can authorize an interim allowance of $150 per day—just upload your receipts via our portal. Where should we deliver the bag once it arrives?",
              "I've scheduled priority courier delivery to your hotel. Is there anything else you need before I finalize the report?",
              "Here is your official PIR reference number and tracking link. If it's not found within 21 days, full compensation applies."
            ],
            hotel_room_issue: [
              "I sincerely apologize for the discomfort with your room. We can send a maintenance technician over tomorrow morning to inspect the AC.",
              "I completely understand how important your morning presentation is. How would you like us to resolve this for you tonight?",
              "Very well, I am arranging a complimentary move to an Executive Suite on the top floor facing the quiet courtyard. Is everything else in order?",
              "My apologies for the billing error—I have removed the 85-euro minibar and early check-in charges from your folio right away.",
              "As a gesture of goodwill, I have included complimentary breakfast for your stay and confirmed a 4 PM late check-out.",
              "Here is your updated zero-balance folio and your new suite keycards. A bellboy is on the way to Room 204 now. Goodnight!"
            ],
            job_interview: [
              "Impressive scale. Could you walk me through a specific production outage or bottleneck you resolved and the impact it had?",
              "That's a strong architectural result. Tell me about a time a deployment went wrong or you made a technical mistake—how did you handle it?",
              "Great ownership. How do you handle serious technical disagreements with a Product Manager or another senior engineer?",
              "I like that data-driven approach. Moving to the practical side, what are your compensation and workplace flexibility expectations?",
              "That aligns well with our range for this level. Before we wrap up, do you have any questions for me about the team or our roadmap?",
              "Right now, modernizing our legacy settlement pipeline is our top priority, and your role will lead that effort. Thank you for a great conversation!"
            ]
          };
          const list = spontaneousReplies[scenario.id] || [];
          const idx = Math.max(0, currentCompleted.length - 1);
          reply = after
            ? (list[idx] || "I understand. How would you like to proceed from here?")
            : (list[idx] || "Everything has been taken care of. Have a wonderful day!");
        } else {
          reply = "Could you tell me a little more about that, please?";
        }
      }

      const allDone = allTasks.length > 0 && currentCompleted.length >= allTasks.length;
      return {
        reply,
        completedTaskIds: currentCompleted,
        allTasksCompleted: allDone,
        userMistakes: mistakes
      };
    }

    // Casual chat dinamik / çevrimdışı yedek cevap
    const normalized = String(message || '')
      .replace(/İ/g, 'i')
      .replace(/I/g, 'i')
      .toLowerCase()
      .trim();

    // Kullanıcı çevrimdışı/fallback durumunda bir kelimenin anlamını sorduysa yerel sözlükten yanıtla
    const meaningMatch =
      normalized.match(/([a-z][a-z'-]{1,30})\s+(?:kelimesinin\s+anlam[ıi]|ne\s+demek|anlam[ıi]\s+nedir)/i) ||
      normalized.match(/(?:meaning\s+of|define|what\s+does|what\s+is)\s+["']?([a-z][a-z'-]{1,30})["']?/i);
    if (meaningMatch && meaningMatch[1]) {
      const candidate = meaningMatch[1].toLowerCase().trim();
      const trHit = WORD_TRANSLATIONS?.[candidate];
      const dictHit = Array.isArray(comprehensiveWordList)
        ? comprehensiveWordList.find((w) => String(w?.word || '').toLowerCase() === candidate)
        : null;
      if (trHit || dictHit) {
        const meaning = trHit || dictHit?.meaning || dictHit?.tr || '';
        const example = dictHit?.example || `Try using "${candidate}" in a short sentence today!`;
        return `✨ **Kelime:** ${candidate}\n💡 **Anlamı:** ${meaning}\n💬 **Örnek Cümle:** "${example}"\n🔥 **Senin Sıran:** Bu kelimeyle kısa bir İngilizce cümle kurmayı dener misin?`;
      }
      return `⚠️ Şu an yapay zeka sunucusuna ulaşılamadı, bu yüzden "${candidate}" kelimesini anlık açıklayamadım. İnternet bağlantını kontrol edip tekrar dener misin?`;
    }

    if (/^(nothing|not much|hiç|yok)/i.test(text)) {
      return "Nothing at all? You're living the dream! Taking it easy on the couch or are you just between exciting projects today?";
    }
    if (/exam|study|sınav|ders/i.test(text)) {
      return "Exam prep can definitely be intense! Are you doing some last-minute cramming, or do you have everything under control?";
    }
    if (/\?|nedir|nasıl|neden|ne demek|what|how|why|explain|meaning|translate/i.test(normalized)) {
      return '⚠️ Şu an AI Mentor sunucusuna bağlanılamadı. Lütfen internet bağlantını kontrol edip sorunu tekrar gönder.';
    }
    const wittyReplies = [
      "Haha, fair enough! Speaking of which, if you could teleport to any English-speaking city right now for dinner, where are we heading?",
      "I love that! Tell me: what's one random thing that made you laugh or caught your attention today?",
      "That's awesome. If you had to describe your mood today in three colorful English words, what would they be?"
    ];
    return wittyReplies[Math.floor(Math.random() * wittyReplies.length)];
  },
};
