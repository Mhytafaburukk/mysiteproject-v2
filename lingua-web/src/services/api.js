// src/services/api.js - Cloud-Powered API with Firebase Firestore & AI Mentor
import Storage from './storage';
import FirebaseService from './firebaseService';
import comprehensiveWordList from '../data/words';
import { TUTORS } from '../data/tutors';
import AIService from './aiService';
import { readAnswer } from './ai/prompts/conversation.v2.js';
import { getAiProxyConfig } from './ai/clients/proxy';
import { Platform } from 'react-native';
import { auth } from './firebase';
import { webLogin } from './webAuth';
import { getMyEmail, sendVerification, verifyAccountCode } from './accountApi';

const IS_WEB = Platform.OS === 'web';

let BASE_URL = 'http://localhost:5001';

export const Api = {
  async getBaseUrl() {
    const saved = await Storage.get(Storage.KEYS.SERVER_URL);
    if (saved) BASE_URL = saved;
    return BASE_URL;
  },

  async setBaseUrl(url) {
    BASE_URL = url.trim().replace(/\/$/, '');
    await Storage.set(Storage.KEYS.SERVER_URL, BASE_URL);
    return BASE_URL;
  },

  async request(endpoint, options = {}) {
    // [web] The legacy Express API on this origin has unrelated accounts and data.
    if (IS_WEB) return { _offline: true, error: 'legacy_api_disabled' };
    const baseUrl = await this.getBaseUrl();
    const url = `${baseUrl}${endpoint}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2500);

    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          ...(options.headers || {})
        }
      });
      clearTimeout(timeout);
      return await response.json();
    } catch (err) {
      clearTimeout(timeout);
      return { _offline: true, error: err.message };
    }
  },

  // --- AUTHENTICATION ---
  login: (username, password) => webLogin(username, password), // [web] no local fallback session

  // --- USER INFO ---
  async getUserInfo(username) {
    // 1. Try Firebase Cloud
    try {
      const fbUser = await FirebaseService.getUserInfo(username);
      if (fbUser && fbUser.username) return fbUser;
    } catch (e) { }

    // 2. Try Node.js server
    const res = await this.request(`/get-user-info/${username}`);
    if (!res._offline && res.success) {
      return res.user;
    }

    const localKnown = (await Storage.get(Storage.KEYS.KNOWN_WORDS)) || 0;
    const localFavs = (await Storage.get(Storage.KEYS.FAVORITES)) || [];
    return {
      username,
      knownWords: localKnown,
      profilePic: null,
      followers: [],
      following: [],
      isAI: false,
      isVerified: false,
      nativeLang: 'tr',
      learningLang: 'en',
      favorites: localFavs
    };
  },

  async updateProfilePic(username, profilePicUrl) {
    try {
      await FirebaseService.updateProfilePic(username, profilePicUrl);
    } catch (e) { }

    try {
      await this.request('/update-profile-pic', {
        method: 'POST',
        body: JSON.stringify({ username, profilePic: profilePicUrl })
      });
    } catch (e) { }

    return { success: true };
  },

  async updateBio(username, bioText) {
    try {
      await FirebaseService.updateBio(username, bioText);
    } catch (e) { }

    try {
      await this.request('/update-bio', {
        method: 'POST',
        body: JSON.stringify({ username, bio: bioText })
      });
    } catch (e) { }

    return { success: true };
  },

  // [web] The server keeps the address in a document only its owner can read.
  async updateEmail(newEmail) {
    const res = await sendVerification(newEmail);
    return { ...res, emailVerified: Boolean(res.alreadyVerified), verificationSent: Boolean(res.sent) };
  },

  verifyProfileEmail: (otpCode = '') => verifyAccountCode(otpCode),
  resendProfileEmailVerification: () => sendVerification(''),
  getMyEmail,

  async acknowledgeAdminWarning(username, warnId = '') {
    return await FirebaseService.acknowledgeAdminWarning(username, warnId);
  },

  async fetchNotificationInbox() {
    try {
      const proxy = getAiProxyConfig();
      const baseUrl = (proxy.enabled && proxy.url ? proxy.url : 'https://linguaweb.onrender.com').replace(/\/$/, '');
      const token = await auth?.currentUser?.getIdToken?.().catch(() => '');
      if (!token) return { ok: false, items: [] };
      const controller = new AbortController();
      const tId = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(`${baseUrl}/api/notifications/inbox`, {
        method: 'GET',
        signal: controller.signal,
        headers: {
          ...proxy.headers,
          Authorization: `Bearer ${token}`,
        },
      });
      clearTimeout(tId);
      if (!res.ok) return { ok: false, items: [] };
      const data = await res.json();
      return { ok: true, items: Array.isArray(data?.items) ? data.items : [] };
    } catch (_) {
      return { ok: false, items: [] };
    }
  },

  async updateProStatus(username, payload = {}) {
    try {
      return await FirebaseService.updateProStatus(username, payload);
    } catch (e) {
      return { success: false };
    }
  },

  async updatePrivacyPreferences(username, payload = {}) {
    try {
      return await FirebaseService.updatePrivacyPreferences(username, payload);
    } catch (e) {
      return { success: false };
    }
  },

  async getSubscriptionStatus(uid) {
    try {
      return await FirebaseService.getSubscriptionStatus(uid);
    } catch (e) {
      return null;
    }
  },

  async getCurrentIdToken(forceRefresh = false) {
    try {
      return await FirebaseService.getCurrentIdToken(forceRefresh);
    } catch (e) {
      return '';
    }
  },

  async deleteAccount(username) {
    const clean = (username || '').trim();
    if (!clean) return { success: false };

    const deleted = await FirebaseService.deleteAccount(clean); // [web] never report success for a failed deletion
    if (!deleted.success) return deleted;

    try {
      await this.request('/delete-account', {
        method: 'DELETE',
        body: JSON.stringify({ username: clean })
      });
    } catch (_) { }

    return { success: true };
  },

  // --- PRESENCE ---
  async setUserPresence(username, isOnline) {
    try {
      return await FirebaseService.setUserPresence(username, isOnline);
    } catch (e) {
      return { success: false };
    }
  },

  subscribeUserPresence(username, onUpdate) {
    try {
      return FirebaseService.subscribeUserPresence(username, onUpdate);
    } catch (e) {
      return () => { };
    }
  },

  // --- STREAK ---
  async updateStreak(username, streakPayload) {
    try {
      return await FirebaseService.updateStreak(username, streakPayload);
    } catch (e) {
      return { success: false };
    }
  },

  // --- ALL USERS (COMMUNITY) ---
  async getAllUsers() {
    // 1. Always fetch from Firebase Cloud so all real registered users appear!
    try {
      const fbUsers = await FirebaseService.getAllUsers();
      if (fbUsers && fbUsers.length > 0) {
        return fbUsers;
      }
    } catch (e) {
      console.warn("Firebase getAllUsers error:", e);
    }

    // 2. Try Node.js server
    const res = await this.request('/users');
    if (!res._offline && Array.isArray(res)) {
      return res;
    }

    return [
      {
        username: 'English_Mentor',
        knownWords: 5000,
        profilePic: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=80',
        isAI: true,
        isVerified: true,
        nativeLang: 'tr',
        learningLang: 'en'
      },
      {
        username: 'Sarah_Tutor',
        knownWords: 4500,
        profilePic: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=300&q=80',
        isAI: true,
        isVerified: true,
        nativeLang: 'en',
        learningLang: 'tr'
      }
    ];
  },

  // --- SCORE & STATS ---
  async updateScore(username, score) {
    await Storage.set(Storage.KEYS.KNOWN_WORDS, score);
    FirebaseService.updateScore(username, score);
    return this.request('/update-score', {
      method: 'POST',
      body: JSON.stringify({ username, score })
    });
  },

  async updateMasteredWords(username, score, masteredWords = [], masteredWordDetails = null) {
    await Storage.set(Storage.KEYS.KNOWN_WORDS, score);
    if (username) {
      await Storage.setMasteredWords(username, masteredWords);
      if (masteredWordDetails && typeof masteredWordDetails === 'object') {
        await Storage.setMasteredWordDetails(username, masteredWordDetails);
      }
      FirebaseService.updateMasteredWords(username, score, masteredWords, masteredWordDetails);
    }
    return this.request('/update-score', {
      method: 'POST',
      body: JSON.stringify({ username, score })
    });
  },

  async updateDismissedLearnedWords(username, dismissedList = []) {
    if (username) {
      await Storage.setDismissedLearnedWords(username, dismissedList);
      FirebaseService.updateDismissedLearnedWords(username, dismissedList);
    }
    return { success: true };
  },

  // --- FAVORITE WORDS ---
  async getFavorites(username) {
    try {
      const fbFavs = await FirebaseService.getFavorites(username);
      if (fbFavs && fbFavs.length > 0) return fbFavs;
    } catch (e) { }

    const res = await this.request(`/get-favorites/${username}`);
    if (!res._offline && res.success) {
      return res.favorikelimeler || [];
    }
    return (await Storage.get(Storage.KEYS.FAVORITES)) || [];
  },

  async addFavorite(username, word) {
    FirebaseService.addFavorite(username, word);
    const local = (await Storage.get(Storage.KEYS.FAVORITES)) || [];
    if (!local.includes(word)) {
      local.push(word);
      await Storage.set(Storage.KEYS.FAVORITES, local);
    }

    return this.request('/add-favorite', {
      method: 'POST',
      body: JSON.stringify({ username, word })
    });
  },

  async removeFavorite(username, word) {
    FirebaseService.removeFavorite(username, word);
    const local = (await Storage.get(Storage.KEYS.FAVORITES)) || [];
    const updated = local.filter(w => w !== word);
    await Storage.set(Storage.KEYS.FAVORITES, updated);

    return this.request('/remove-favorite', {
      method: 'POST',
      body: JSON.stringify({ username, word })
    });
  },

  // --- CHAT & MESSAGES ---
  async getMessages(user1, user2, opts = {}) {
    const u1 = (user1 || 'User').trim();
    const u2 = (user2 || 'English_Mentor').trim();
    const isAiPartner =
      u2 === 'English_Mentor' ||
      u2 === 'English_AI' ||
      u2 === 'Sarah_Tutor' ||
      u2 === 'David_Tutor';

    // Fetch real-time cloud messages from Firebase
    try {
      const fbMsgs = await FirebaseService.getMessages(u1, u2, opts);
      if (fbMsgs && fbMsgs.length > 0) {
        return isAiPartner
          ? fbMsgs
          : fbMsgs.filter(
            (m) =>
              m.id !== 'welcome' &&
              !String(m.content || '').includes('Welcome to our English learning session')
          );
      }
    } catch (e) { }

    const chatKey = `${Storage.KEYS.CHAT_CACHE}_${[u1, u2].sort().join('___')}`;
    const cached = await Storage.get(chatKey);
    if (Array.isArray(cached) && cached.length > 0) {
      return isAiPartner
        ? cached
        : cached.filter(
          (m) =>
            m.id !== 'welcome' &&
            !String(m.content || '').includes('Welcome to our English learning session')
        );
    }

    const baseUrl = await this.getBaseUrl();
    if (baseUrl && !baseUrl.includes('localhost:5001')) {
      const res = await this.request(`/get-messages/${u1}/${u2}`);
      if (!res._offline && res.messages) {
        return isAiPartner
          ? res.messages
          : res.messages.filter(
            (m) =>
              m.id !== 'welcome' &&
              !String(m.content || '').includes('Welcome to our English learning session')
          );
      }
    }

    const legacyChatKey = `${Storage.KEYS.CHAT_CACHE}_${[u1, u2].sort().join('_')}`;
    const legacyCached = await Storage.get(legacyChatKey);
    if (!legacyCached || legacyCached.length === 0) {
      if (!isAiPartner) {
        return [];
      }
      return [
        {
          id: 'welcome',
          sender: u2,
          receiver: u1,
          content: `Hello! Welcome to our English learning session. Ask me questions, practice speaking, or ask for word explanations!`,
          created_at: new Date().toISOString()
        }
      ];
    }
    return isAiPartner
      ? legacyCached
      : legacyCached.filter(
        (m) =>
          m.id !== 'welcome' &&
          !String(m.content || '').includes('Welcome to our English learning session')
      );
  },

  async deleteConversation(user1, user2) {
    const u1 = (user1 || 'User').trim();
    const u2 = (user2 || '').trim();
    if (!u1 || !u2) return { success: false };
    try {
      await FirebaseService.deleteConversation(u1, u2);
    } catch (_) { }
    const pairId = [u1, u2].sort().join('___');
    await Storage.remove(`${Storage.KEYS.CHAT_CACHE}_${pairId}`);
    await Storage.remove(`${Storage.KEYS.CHAT_CACHE}_${[u1, u2].sort().join('_')}`);
    return { success: true };
  },

  async reportUser(params = {}) {
    try {
      return await FirebaseService.reportUser(params);
    } catch (err) {
      return { success: false, error: err?.message || 'Şikayet gönderilemedi.' };
    }
  },

  async blockUser(params = {}) {
    try {
      return await FirebaseService.blockUser(params);
    } catch (_) {
      return { success: false };
    }
  },

  async unblockUser(params = {}) {
    try {
      return await FirebaseService.unblockUser(params);
    } catch (_) {
      return { success: false };
    }
  },

  async getBlockedUsers(uid = '') {
    try {
      return await FirebaseService.getBlockedUsers(uid);
    } catch (_) {
      return { list: [], usernames: new Set(), uids: new Set() };
    }
  },

  async sendMessage(sender, receiver, content, extras = {}) {
    const s = (sender || 'User').trim();
    const r = (receiver || 'English_Mentor').trim();

    // 1. Send via Firebase (and generate intelligent dynamic AI reply)
    try {
      const fbRes = await FirebaseService.sendMessage(s, r, content, extras);
      if (fbRes.success || fbRes.error) return fbRes;
    } catch (e) {
      console.warn("Firebase sendMessage error:", e);
    }
    if (['English_Mentor', 'English_AI', 'Sarah_Tutor', 'David_Tutor'].includes(r)) return { success: false, error: 'AI_UNAVAILABLE' };

    // 2. Try Node.js server
    const res = await this.request('/send-message', {
      method: 'POST',
      body: JSON.stringify({
        sender: s,
        receiver: r,
        content,
        apiKey: extras.apiKey,
        model: extras.model
      })
    });

    if (!res._offline) return res;

    // 3. Dynamic Local Engine (NEVER repeats!)
    const chatKey = `${Storage.KEYS.CHAT_CACHE}_${[s, r].sort().join('_')}`;
    const cached = (await Storage.get(chatKey)) || [];
    cached.push({
      id: Date.now().toString(),
      sender: s,
      receiver: r,
      messageType: extras.messageType || 'text',
      content,
      ...(extras.mediaData ? { mediaData: extras.mediaData } : {}),
      ...(extras.audioDurationSec ? { audioDurationSec: Number(extras.audioDurationSec) } : {}),
      created_at: new Date().toISOString()
    });

    await Storage.set(chatKey, cached);
    return { success: true };
  },

  // --- MOCK INTERVIEW ---
  async interviewChat({ mode, message, history, apiKey = '', isDebrief = false, isPro = false, care = false }) {
    // [web] Answered by the AI service; without an answer the caller shows an error instead of canned text or scores.
    const system = isDebrief
      ? `You evaluated a job interview practice: ${mode}. Using ONLY the conversation, write an honest evaluation in simple English: overall impression, technical content, English (with corrected sentences), what went well, what to improve next. Do not invent answers. If there is little to judge, say so. Under 280 words, with short headings.`
      : `You are an AI playing the lead technical interviewer in this practice interview: ${mode}. Talk like a friendly, experienced colleague, not like a questionnaire. First react to what the candidate really said: pick up one concrete detail, say honestly what is strong or unclear, and answer their question if they asked one. If they sound nervous or stuck, take the pressure off for a moment. Refer back to earlier answers when it fits. Then ask at most one follow-up question that grows out of their answer. Never repeat stock phrases such as "Great answer". Do not correct their English. Natural spoken English, 2 to 4 sentences, no lists. Never claim to be a real human. If they sound as if they may hurt themselves, do not want to live or are in danger, leave the interview and set "needsSupport" to true.
Answer with one valid JSON object and nothing else: {"reply": "what you say", "needsSupport": false}`;
    const past = (history || []).slice(-20);
    const res = await AIService._callGroqChatRaw({
      feature: 'talk', care, apiKey, jsonMode: !isDebrief, temperature: isDebrief ? 0.3 : 0.7, timeoutMs: 40000, practiceTrialAction: isPro ? '' : 'consume',
      messages: [{ role: 'system', content: system }, ...past, ...(isDebrief ? [{ role: 'user', content: message }] : [])],
    });
    const answer = !res?.ok ? null : isDebrief ? { reply: res.content } : readAnswer(res.content);
    if (answer?.reply) return { success: true, reply: answer.reply, isDebrief: Boolean(isDebrief), needsSupport: Boolean(res.support || answer.needsSupport), practiceTrial: res.practiceTrial || null };
    return { success: false, needsSupport: Boolean(res?.support), quotaExceeded: Boolean(res?.quotaExceeded), practiceTrial: res?.practiceTrial || null, error: res?.detail || '' };
  },

};

export default Api;
