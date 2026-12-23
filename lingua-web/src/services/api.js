// src/services/api.js - Cloud-Powered API with Firebase Firestore & AI Mentor
import Storage from './storage';
import FirebaseService from './firebaseService';
import comprehensiveWordList from '../data/words';
import { INTERVIEW_MODES, MOCK_EVALUATION_TEMPLATE } from '../data/mockInterviews';
import { TUTORS } from '../data/tutors';
import AIService from './aiService';
import { generateDynamicMentorReply } from './aiMentor';
import { getAiProxyConfig } from './ai/clients/proxy';
import { Platform } from 'react-native';
import { auth } from './firebase';
import { webLogin } from './webAuth';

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
  async login(username, password) {
    if (IS_WEB) return webLogin(username, password); // [web] no local fallback session
    // 1. Try Firebase Cloud first (preserving verification & password errors)
    try {
      const fbRes = await FirebaseService.login(username, password);
      if (fbRes && (fbRes.success || fbRes.needsVerification || !fbRes.offline)) {
        return fbRes;
      }
    } catch (e) {
      console.warn("Firebase login fallback:", e);
    }

    // 2. Try Node.js server
    const res = await this.request('/login', {
      method: 'POST',
      body: JSON.stringify({ username, password })
    });

    if (!res._offline) return res;

    // 3. Local fallback
    if (username && password) {
      await Storage.set(Storage.KEYS.AUTH_USER, username.trim());
      return { success: true, username: username.trim() };
    }
    return { success: false, message: 'Geçersiz kullanıcı adı veya şifre' };
  },

  async register(username, password, email) {
    // 1. Save to Firebase Auth & Firestore
    try {
      const fbRes = await FirebaseService.register(username, password, email);
      return fbRes;
    } catch (e) {
      console.warn("Firebase register fallback:", e);
    }
    if (IS_WEB) return { success: false, message: 'Kayıt tamamlanamadı. Lütfen tekrar deneyin.' }; // [web]

    // 2. Try Node.js server
    const res = await this.request('/register', {
      method: 'POST',
      body: JSON.stringify({ username, password, email })
    });

    if (!res._offline) return res;

    await Storage.set(Storage.KEYS.AUTH_USER, username.trim());
    return { success: true, message: 'Kayıt başarılı (Offline mod)' };
  },

  async checkEmailVerification(username, email, password) {
    try {
      return await FirebaseService.checkEmailVerification(username, email, password);
    } catch (e) {
      return { success: false, verified: false, message: e?.message };
    }
  },

  async resendVerificationEmail(email, password) {
    try {
      return await FirebaseService.resendVerificationEmail(email, password);
    } catch (e) {
      return { success: false, message: e?.message };
    }
  },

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

  async updateEmail(username, newEmail) {
    const cleanUser = (username || '').trim();
    const cleanEmail = (newEmail || '').trim().toLowerCase();
    try {
      return await FirebaseService.updateEmail(cleanUser, cleanEmail);
    } catch (e) {
      return { success: false, message: e?.message || 'E-posta güncellenemedi.' };
    }
  },

  async verifyProfileEmail(username, otpCode = '') {
    try {
      return await FirebaseService.verifyProfileEmail(username, otpCode);
    } catch (e) {
      return { success: false, verified: false, message: e?.message };
    }
  },

  async acknowledgeAdminWarning(username, warnId = '') {
    return await FirebaseService.acknowledgeAdminWarning(username, warnId);
  },

  async fetchNotificationInbox() {
    try {
      const proxy = getAiProxyConfig();
      const baseUrl = (proxy.enabled && proxy.url ? proxy.url : 'https://linguaapp.onrender.com').replace(/\/$/, '');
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

  async resendProfileEmailVerification(username) {
    try {
      return await FirebaseService.resendProfileEmailVerification(username);
    } catch (e) {
      return { success: false, message: e?.message };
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

    try {
      await FirebaseService.deleteAccount(clean);
    } catch (_) { }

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
      if (fbRes.success || fbRes.quotaExceeded || fbRes.trialExhausted) return fbRes;
    } catch (e) {
      console.warn("Firebase sendMessage error:", e);
    }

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

    if (r === 'English_Mentor' || r === 'English_AI' || r === 'Sarah_Tutor') {
      const aiReply = generateDynamicMentorReply(content, cached);
      cached.push({
        id: (Date.now() + 1).toString(),
        sender: r,
        receiver: s,
        content: aiReply,
        created_at: new Date().toISOString()
      });
    }

    await Storage.set(chatKey, cached);
    return { success: true };
  },

  // --- MOCK INTERVIEW ---
  async interviewChat({ username, mode, message, history, apiKey, model, isDebrief }) {
    const res = await this.request('/api/interview/chat', {
      method: 'POST',
      body: JSON.stringify({ username, mode, message, history, apiKey, model, isDebrief })
    });

    if (!res._offline && res.reply) return res;

    if (isDebrief) {
      return {
        success: true,
        reply: `## INTERVIEW DEBRIEF & EVALUATION\n\n### Overall Rating: 90 / 100\n- **Technical Architecture Score**: 89/100\n- **English Fluency & Delivery**: 91/100\n\n### Strengths:\n1. Structured answers using STAR technique.\n2. Precise technical terminology.\n\n### Next Steps:\n- Continue practicing P99 latency discussions and edge case handling!`,
        isDebrief: true
      };
    }

    const prompts = [
      `That's a sound architectural decision. Now, how would you design the fallback strategy if the primary database layer experiences high replication lag?`,
      `Interesting perspective. Can you walk me through the trade-offs between consistency and availability in this specific service?`,
      `Great explanation! How would you measure performance and monitor bottlenecks once this feature is deployed to production?`
    ];
    return {
      success: true,
      reply: prompts[Math.floor(Math.random() * prompts.length)]
    };
  },

  // --- VIDEO & VOICE CALL CHAT (Firebase AI Logic / Gemini 2.5 Flash) ---
  async videoCallChat({
    username,
    message,
    history = [],
    tutorName,
    mode = 'roleplay',
    scenario = null,
    completedTaskIds = [],
    turnsOnCurrentTask = 0,
    freeTalkLevel = 'B1',
    freeTalkLang = 'en',
    learningLang = '',
    nativeLang = 'tr',
    apiKey = '',
    isPro = false
  }) {
    try {
      const result = await AIService.sendMessage({
        mode,
        message,
        history,
        scenario,
        completedTaskIds,
        turnsOnCurrentTask,
        freeTalkLevel,
        freeTalkLang,
        learningLang,
        nativeLang,
        apiKey,
        isPro
      });

      if (typeof result === 'string') {
        return {
          success: true,
          reply: result,
          mode: 'casual_chat',
          tutor: tutorName || 'English_Mentor'
        };
      }

      if (result?.quotaExceeded || result?.trialExhausted) {
        return {
          success: false,
          quotaExceeded: true,
          trialExhausted: Boolean(result.trialExhausted),
          practiceTrial: result.practiceTrial || null,
          detail: result.detail || result.reply || '',
          mode: 'roleplay',
          tutor: tutorName || 'English_Mentor'
        };
      }

      return {
        success: true,
        reply: result?.reply || "I'm listening. Please continue.",
        completedTaskIds: result?.completedTaskIds || completedTaskIds,
        allTasksCompleted: result?.allTasksCompleted || false,
        userMistakes: result?.userMistakes || [],
        updatedTasks: result?.updatedTasks || [],
        practiceTrial: result?.practiceTrial || null,
        mode: 'roleplay',
        tutor: tutorName || 'English_Mentor'
      };
    } catch (err) {
      console.warn('videoCallChat AIService error:', err);
      return {
        success: true,
        reply: "I hear you clearly. Let's move to the next point.",
        completedTaskIds,
        allTasksCompleted: false,
        userMistakes: [],
        updatedTasks: [],
        tutor: tutorName || 'English_Mentor'
      };
    }
  }
};

export default Api;
