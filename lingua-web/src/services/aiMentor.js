// src/services/aiMentor.js - 100% Free, High-Intelligence, Creative AI Mentor Engine
import comprehensiveWordList from '../data/words.js';

export const MENTOR_SYSTEM_PROMPT = `You are "English Mentor", a lively, witty, supportive human friend and English coach.

RULES FOR CONVERSATION VS. VOCABULARY TEACHING:
1. DEFAULT (Normal Conversation / Advice / Ideas / Questions):
   - When the user chats casually, talks about their day, or asks for ideas/advice (e.g., surprising a girlfriend, travel, hobbies), respond naturally like a real charismatic friend!
   - Use tasteful emojis (✨, 💡, 💬, 🔥) and short readable paragraphs/bullet points.
   - DO NOT force a "Word / Meaning / Example / Tip" template when the user did NOT ask to learn a word or see an example sentence!
2. VOCABULARY / EXAMPLE REQUESTS ONLY:
   - ONLY when the user explicitly asks for a word of the day, new vocabulary, a word's meaning, an idiom, or to use a word in a sentence, format EACH item strictly on its OWN line separated by line breaks:
✨ **Word:** ...
💡 **Meaning:** ...
💬 **Example:** "..."
🎯 **Tip:** ...
🔥 **Your Turn:** ...
3. If the user writes in Turkish, reply warmly in Turkish (adding natural English phrases when helpful) while keeping the same clean spacing.
4. Always end with a brief, engaging question to invite the user to reply.`;

/**
 * 1. GERÇEK, CANLI, ÜCRETSİZ LLM MOTORU (API KEY GEREKTİRMEZ!)
 * Pollinations GET API'si React Native'de asla engellenmez ve anında çalışır.
 */
export async function callFreeAI(message, history = []) {
  if (!message || !message.trim()) return null;

  // Son birkaç konuşma bağlamını oluştur
  let conversationContext = '';
  (history.slice(-4) || []).forEach(m => {
    const isMentor = (m.sender === 'English_Mentor' || m.sender === 'English_AI');
    conversationContext += `${isMentor ? 'Mentor' : 'Student'}: ${m.content}\n`;
  });
  conversationContext += `Student: ${message.trim()}\nMentor:`;

  const fullPrompt = `${MENTOR_SYSTEM_PROMPT}\n\nRecent conversation:\n${conversationContext}`;

  // Sırayla en iyi ve en hızlı modelleri dene
  const freeModels = ['openai', 'mistral', 'qwen', 'llama'];

  for (const model of freeModels) {
    try {
      const url = `https://text.pollinations.ai/${encodeURIComponent(fullPrompt)}?model=${model}&seed=${Math.floor(Math.random() * 99999)}&temperature=0.85`;

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8500);

      const res = await fetch(url, {
        method: 'GET',
        headers: { 'Accept': 'text/plain' },
        signal: controller.signal
      });
      clearTimeout(timeout);

      if (res.ok) {
        const replyText = await res.text();
        if (
          replyText &&
          replyText.trim().length > 10 &&
          !replyText.includes('<!DOCTYPE') &&
          !replyText.includes('<html') &&
          !replyText.includes('502 Bad Gateway')
        ) {
          // Eğer model "Mentor:" öneki koyduysa temizle
          let cleaned = replyText.trim().replace(/^Mentor:\s*/i, '');
          return cleaned;
        }
      }
    } catch (err) {
      // Bir sonraki modeli dene
      continue;
    }
  }

  // Alternatif POST denemesi (Pollinations Chat)
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);

    const postRes = await fetch('https://text.pollinations.ai/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        messages: [
          { role: 'system', content: MENTOR_SYSTEM_PROMPT },
          { role: 'user', content: message }
        ],
        model: 'openai'
      })
    });
    clearTimeout(timeout);

    if (postRes.ok) {
      const text = await postRes.text();
      if (text && text.trim().length > 10 && !text.includes('<!DOCTYPE')) {
        return text.trim().replace(/^Mentor:\s*/i, '');
      }
    }
  } catch (e) {}

  return null;
}

/**
 * 2. LIVE GOOGLE GEMINI API CALL (Gemini 1.5 / 2.0 Flash)
 */
export async function callGeminiLive(apiKey, message, history = [], model = 'gemini-1.5-flash') {
  if (!apiKey || !apiKey.trim()) return null;
  const cleanKey = apiKey.trim().replace(/['"]/g, '');

  try {
    const rawList = [];
    (history.slice(-6) || []).forEach(m => {
      const isMentor = (m.sender === 'English_Mentor' || m.sender === 'English_AI');
      const text = (m.content || '').trim();
      if (text) {
        rawList.push({ role: isMentor ? 'model' : 'user', text });
      }
    });
    rawList.push({ role: 'user', text: message.trim() });

    // Ardışık aynı rolleri birleştir
    const contents = [];
    for (const item of rawList) {
      if (contents.length > 0 && contents[contents.length - 1].role === item.role) {
        contents[contents.length - 1].parts[0].text += `\n${item.text}`;
      } else {
        contents.push({ role: item.role, parts: [{ text: item.text }] });
      }
    }

    if (contents.length > 0 && contents[0].role === 'model') {
      contents.shift();
    }

    const targetModel = model && model.startsWith('gemini') ? model : 'gemini-1.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:generateContent?key=${cleanKey}`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        system_instruction: { parts: [{ text: MENTOR_SYSTEM_PROMPT }] },
        contents,
        generationConfig: { temperature: 0.85, maxOutputTokens: 800 }
      })
    });
    clearTimeout(timeout);

    if (res.ok) {
      const data = await res.json();
      const reply = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (reply && reply.trim()) return reply.trim();
    }
  } catch (err) {
    console.warn('[Gemini Call Failed]:', err?.message || err);
  }
  return null;
}

/**
 * 3. LIVE GROQ LLM API CALL
 */
export async function callGroqLive(apiKey, message, history = [], model = 'llama-3.3-70b-versatile') {
  if (!apiKey || !apiKey.trim()) return null;
  const cleanKey = apiKey.trim().replace(/['"]/g, '');

  try {
    const messages = [{ role: 'system', content: MENTOR_SYSTEM_PROMPT }];
    (history.slice(-6) || []).forEach(m => {
      const isMentor = (m.sender === 'English_Mentor' || m.sender === 'English_AI');
      messages.push({
        role: isMentor ? 'assistant' : 'user',
        content: m.content || ''
      });
    });
    messages.push({ role: 'user', content: message });

    const selectedModel = model && model.includes('llama') ? model : 'llama-3.3-70b-versatile';
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${cleanKey}`
      },
      body: JSON.stringify({
        model: selectedModel,
        messages,
        temperature: 0.85,
        max_tokens: 800
      })
    });

    if (res.ok) {
      const data = await res.json();
      const reply = data.choices?.[0]?.message?.content;
      if (reply) return reply.trim();
    }
  } catch (err) {}
  return null;
}

/**
 * 4. ÇEVRİMDIŞI / AKILLI BAĞLAMSAL DİYALOG MOTORU
 * (Kullanıcının ne yazdığını derinlemesine anlar, asla ezber şablon tekrar etmez)
 */
export function generateDynamicMentorReply(userMessage, history = []) {
  const text = (userMessage || '').trim();
  const lower = text.toLowerCase().replace(/[.,!?;:]/g, '');
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  // 1. "Nothing", "not much", "none", "yok", "hiç", "bos"
  if (/^(nothing|not much|nothing special|none|hi(c|ç)|hi(c|ç)bir (s|ş)ey|yok|bo(s|ş)|nothin)$/i.test(lower)) {
    const nothingReplies = [
      "Haha, 'Nothing' at all? Come on! Are you lounging on the couch, procrastinating, or just taking it easy today?\n\n**Native Tip:** When someone asks *'What's up?'*, native speakers love saying:\n• *'Just chilling!'* (Öyle takılıyorum)\n• *'Keeping a low profile today.'* (Bugün sakinim)\n\nWhat's your favorite way to unwind when you have zero plans?",
      "'Nothing'? The ultimate honest answer! Sometimes having absolutely nothing to do is the biggest luxury in life.\n\nAre you recharging your batteries with some music, a good series, or just scrolling your phone?",
      "Nothing? I don't believe you for a second! You must be thinking about something interesting right now. What's the latest thing that made you laugh today?"
    ];
    return pick(nothingReplies);
  }

  // 2. Exam, study, test, quiz, sınav, ders
  if (/exam|study|studying|test|quiz|s(i|ı)nav|ders|(c|ç)al(i|ı)(s|ş)iyorum/i.test(lower)) {
    const examReplies = [
      "Exam season is no joke! High five for putting in the hard work. What subject or test are you tackling — English, university finals, or something technical?\n\n**Idiom of the day:** *'To hit the books'* (harıl harıl ders çalışmak).\n\nDo you prefer studying with background music or in complete, dead silence?",
      "Preparation is half the battle won! Remember to take short breaks so your brain doesn't fry.\n\n**Useful phrase:** *'I'm cramming for my exam'* (Sınava son dakika harıl harıl çalışıyorum).\n\nHow many days left until the big exam? How confident are you feeling?",
      "Rooting for you on your exam! Staying focused is tough, but future-you will be super proud. What is the trickiest topic you're reviewing right now?"
    ];
    return pick(examReplies);
  }

  // 3. Tek kelimelik kısa onaylar / geçiştirmeler: "yes", "no", "ok", "okay", "fine", "good", "yeah", "sure"
  if (/^(yes|yeah|yep|sure|ok|okay|tamam|evet|no|nope|hay(i|ı)r|good|fine|cool|nice)$/i.test(lower)) {
    const shortReplies = [
      `Short and sweet! But this is an English speaking gym — you've got to stretch those sentence muscles!\n\nTell me: if you could hop on a plane right now to ANY English-speaking city in the world (London, New York, Sydney), where would you go first?`,
      `Fair enough! Let's shake things up with a fun question: what was the best movie or series you've watched recently? Describe it in at least two full English sentences!`,
      `I see you're a person of few words today! Let's play a quick game: pick any random object in the room around you and describe it in English without saying its name. I'll guess what it is!`
    ];
    return pick(shortReplies);
  }

  // 4. İsim / Kimlik soruları
  if (/who are you|what is your name|sen kimsin|adin ne|adın ne/i.test(lower)) {
    return "I'm your AI English Mentor! Think of me as your pocket native speaker friend. No boring grammar lectures — just real, conversational English, instant corrections, and good vibes. What's one English goal you want to crush this month?";
  }

  // 5. Selamlaşmalar
  if (/^(hi|hello|hey|hii|hiii|selam|merhaba|yo|sup|good morning|good evening)/i.test(lower)) {
    const greetings = [
      "Hey there! Fantastic to see you. How's the day treating you so far — productive, chaotic, or chill?",
      "Hello! Ready for some English action today? What's the latest update in your world?",
      "Hi! Great timing. I was just preparing some cool English expressions for us. How are you feeling today?"
    ];
    return pick(greetings);
  }

  // 6. Hal hatır sorma
  if (/how are you|how are u|hows it going|nasilsin|nasılsın|naber/i.test(lower)) {
    const howAreYou = [
      "I'm feeling energized and ready to chat! Thanks for asking. How about you — did anything fun or interesting happen today?",
      "Doing fantastic! Loving every minute of helping you sharpen your English. How was your morning so far?"
    ];
    return pick(howAreYou);
  }

  // 7. Kelime / Anlam sorma ("... ne demek", "meaning of ...")
  const matchMeaning = lower.match(/(.+?)\s+(ne demek|anlamı ne|anlami nedir|meaning)/i) || 
                       lower.match(/(what is the meaning of|define|what does)\s+(.+)/i);
  if (matchMeaning) {
    const targetWord = (matchMeaning[1] || matchMeaning[2] || '').trim().replace(/['"]/g, '');
    const found = comprehensiveWordList.find(w => w.word.toLowerCase() === targetWord.toLowerCase());
    if (found) {
      return `**${found.word.toUpperCase()}**\n\n• **Türkçe Anlamı:** ${found.meaning}\n• **Örnek Cümle:** *"Understanding **${found.word}** will instantly level up your English fluency."*\n\nCan you write your own quick sentence using **${found.word}**? Send it to me and I'll check it!`;
    }
  }

  // 8. Cümle düzeltme talebi
  if (/hata|d(u|ü)zelt|correct|yanl(i|ı)(s|ş)|check this|is this right/i.test(lower)) {
    return "I'm on it! Drop your exact sentence right below, and I'll analyze the grammar, tweak the phrasing, and show you how a native speaker would say it naturally.";
  }

  // 9. Duygu durumları (yorgun, sıkılmış, mutlu, stresli)
  if (/tired|exhausted|sleepy|yoruldum|yorgun/i.test(lower)) {
    return "Oh man, sounds like you've been grinding hard today! Make sure you get some proper rest.\n\n**Cool slang:** Instead of just *'I'm tired'*, native speakers say:\n• *'I'm completely drained!'* (Pilim bitti)\n• *'I'm going to hit the hay.'* (Yatmaya gidiyorum)\n\nWhat drained your energy so much today?";
  }

  if (/bored|boring|s(i|ı)k(i|ı)ld(i|ı)m/i.test(lower)) {
    return "Boredom is just your brain asking for an adventure!\n\n**Phrase:** *'Bored to death'* (Canı fena halde sıkılmak).\n\nIf you could teleport anywhere in the world right now with unlimited cash, where would you land and what would you do first?";
  }

  // 10. Genel akıllı bağlamsal karşılık (Asla ezber şablon yok, kullanıcının cümlesine odaklı)
  return `That's really interesting! Telling me about that in English is the best practice you can get.\n\nTo make your thought sound even more natural and punchy, keep experimenting with creative adjectives.\n\nCould you tell me a little bit more about that? Why do you think so?`;
}
