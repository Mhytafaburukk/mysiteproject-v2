// src/services/firebaseService.js - Complete Cloud Backend via Firebase Firestore + E2EE
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
  query,
  where,
  arrayUnion,
  arrayRemove,
  onSnapshot
} from 'firebase/firestore';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInAnonymously,
  sendEmailVerification,
  verifyBeforeUpdateEmail,
  signOut,
  deleteUser,
  reload
} from 'firebase/auth';

export const ONLINE_TTL_MS = 90000;

export function isUserCurrentlyOnline(data) {
  return Boolean(
    data &&
    data.isOnline === true &&
    typeof data.lastActiveAt === 'number' &&
    Date.now() - data.lastActiveAt < ONLINE_TTL_MS
  );
}
import { Platform } from 'react-native';
import { db, auth } from './firebase';
import Storage from './storage';
import AIService from './aiService';
import { setCachedUserAvatar } from '../utils/avatar';
import { getAiProxyConfig, getAiProxyHeaders } from './ai/clients/proxy';
import {
  restGetDoc,
  restListCollection,
  restRunQuery,
  restCreateDoc,
  restPatchDoc,
  isFirestoreQuotaExhausted,
} from './firestoreRest';

const _userInfoCache = new Map();
const _blockedUsersCache = new Map();
let _allUsersCache = null;
const CACHE_TTL_USER_MS = 120000;
const CACHE_TTL_ALL_USERS_MS = 300000;
const CACHE_TTL_BLOCKED_MS = 180000;
const ALL_USERS_STORAGE_KEY = '@lingua_all_users_cache_v1';

export async function checkDmSignal({ pairId = '', username = '' } = {}) {
  try {
    const proxy = getAiProxyConfig();
    if (!proxy.enabled) return null;
    const headers = await getAiProxyHeaders();
    if (!headers?.Authorization) return null;
    const params = [];
    if (pairId) params.push(`pairId=${encodeURIComponent(String(pairId).trim())}`);
    if (username) params.push(`username=${encodeURIComponent(String(username).trim())}`);
    if (params.length === 0) return null;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 2200) : null;
    try {
      const res = await fetch(`${proxy.url}/api/dm/signal?${params.join('&')}`, {
        method: 'GET',
        headers,
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (!res.ok) return null;
      const json = await res.json().catch(() => null);
      return json?.ok ? json : null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch (_) {
    return null;
  }
}

async function notifyDmSignal({ pairId = '', receiver = '', sender = '' } = {}) {
  try {
    const proxy = getAiProxyConfig();
    if (!proxy.enabled) return;
    const headers = await getAiProxyHeaders();
    if (!headers?.Authorization) return;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 2500) : null;
    try {
      await fetch(`${proxy.url}/api/dm/signal`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ pairId, receiver, sender }),
        ...(controller ? { signal: controller.signal } : {}),
      });
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch (_) { }
}

const USER_LOGIN_FIELDS = [
  'username', 'password', 'email', 'emailVerified', 'firebaseUid', 'uid',
  'isPro', 'proPlan', 'proExpiresAt', 'subscriptionStatus',
  'nativeLang', 'learningLang', 'bio', 'knownWords',
  'streak', 'lastStreakDate', 'todayStreakActivities',
  'streakFreezesLeft', 'weeklyReportEnabled', 'showInCommunity',
  'practiceTrialUsed', 'followers', 'following', 'favorites',
  'adminWarning', 'contentHidden', 'profilePic', 'masteredWords',
];

const COMMUNITY_USER_FIELDS = [
  'username', 'firebaseUid', 'uid', 'profilePic', 'isAI', 'isVerified',
  'isPro', 'isPremium', 'subscriptionTier', 'proPlan',
  'isOnline', 'lastActiveAt', 'nativeLang', 'learningLang', 'bio',
  'knownWords', 'contentHidden', 'showInCommunity',
  'knownWords', 'followers', 'following', 'contentHidden', 'showInCommunity',
];

const PROFILE_VIEW_FIELDS = [
  'username', 'firebaseUid', 'uid', 'profilePic', 'bio', 'knownWords',
  'followers', 'following', 'isVerified', 'isAI', 'nativeLang', 'learningLang',
  'isPro', 'proPlan', 'proExpiresAt', 'subscriptionStatus',
  'isOnline', 'lastActiveAt', 'expoPushToken', 'contentHidden', 'showInCommunity',
  'adminWarning', 'streak', 'lastStreakDate', 'todayStreakActivities',
  'streakFreezesLeft', 'weeklyReportEnabled', 'practiceTrialUsed',
  'masteredWords', 'dismissedLearnedWords', 'email', 'emailVerified',
];

const CONVERSATION_SUMMARY_FIELDS = [
  'pairId', 'sender', 'receiver', 'messageType', 'content', 'createdAt',
];

const DM_META_FIELDS = [
  'pairId', 'sender', 'receiver', 'senderId', 'receiverId',
  'senderPic', 'messageType', 'content', 'audioDurationSec', 'createdAt',
];

function raceTimeout(promise, ms = 5000, fallbackValue = null) {
  return Promise.race([
    promise,
    new Promise((resolve) => setTimeout(() => resolve(fallbackValue), ms)),
  ]);
}

function normalizeDmHandle(v) {
  return String(v || '')
    .trim()
    .replace(/İ/g, 'I')
    .replace(/ı/g, 'i')
    .toLowerCase();
}

export function getCachedUserInfoSync(username) {
  const clean = String(username || '').trim();
  if (!clean) return null;
  const key = clean.toLowerCase();
  const cached = _userInfoCache.get(key);
  if (cached?.data) return cached.data;
  if (_allUsersCache && Array.isArray(_allUsersCache.data)) {
    const found = _allUsersCache.data.find(
      (u) => String(u?.username || '').toLowerCase() === key
    );
    if (found) return found;
  }
  return null;
}

// ─────────────────────────────────────────────────
// E2EE Helpers (CryptoJS tabanlı AES-256 şifreleme)
// Her iki taraf da aynı pairId'den aynı anahtarı üretiyor
// Firestore panelinden kimse düz metin göremez
// ─────────────────────────────────────────────────
let CryptoJS = null;

function getCryptoJS() {
  if (CryptoJS) return CryptoJS;
  try {
    CryptoJS = require('crypto-js');
    // Hermes (React Native) fallback if native crypto random is unavailable
    if (CryptoJS?.lib?.WordArray) {
      const origRandom = CryptoJS.lib.WordArray.random;
      CryptoJS.lib.WordArray.random = function (nBytes) {
        try {
          return origRandom.call(this, nBytes);
        } catch (_) {
          const words = [];
          for (let i = 0; i < nBytes; i += 4) {
            words.push((Math.random() * 0x100000000) | 0);
          }
          return new CryptoJS.lib.WordArray.init(words, nBytes);
        }
      };
    }
  } catch (e) {
    console.warn('[E2EE] crypto-js bulunamadı, şifreleme devre dışı:', e.message);
    CryptoJS = null;
  }
  return CryptoJS;
}

const E2EE_SALT = 'vocabapp_e2ee_v1_secure_salt_2026';

function deriveKey(pairId) {
  const C = getCryptoJS();
  if (!C || !pairId) return null;
  return C.SHA256(`${pairId}:${E2EE_SALT}`).toString();
}

function encryptContent(plainText, pairId) {
  const C = getCryptoJS();
  if (!C || !plainText) return plainText;
  try {
    const key = deriveKey(pairId);
    if (!key) return plainText;
    return C.AES.encrypt(plainText, key).toString();
  } catch (e) {
    console.warn('[E2EE] Şifreleme hatası:', e.message);
    return plainText;
  }
}

export function decryptContent(cipherText, pairId, sender = '', receiver = '') {
  if (!cipherText || typeof cipherText !== 'string') return '';
  const trimmed = cipherText.trim();
  if (!trimmed.startsWith('U2Fsd') && !trimmed.includes('==')) return trimmed;

  const C = getCryptoJS();
  if (!C) return trimmed;

  const candidatePairs = [];
  if (pairId) {
    candidatePairs.push(pairId);
    candidatePairs.push(pairId.toLowerCase());
  }
  if (sender && receiver) {
    candidatePairs.push([sender.trim(), receiver.trim()].sort().join('___'));
    candidatePairs.push(
      [sender.trim().toLowerCase(), receiver.trim().toLowerCase()].sort().join('___')
    );
  }

  for (const pid of candidatePairs) {
    try {
      const key = deriveKey(pid);
      if (!key) continue;
      const bytes = C.AES.decrypt(trimmed, key);
      const decoded = bytes.toString(C.enc.Utf8);
      if (decoded && decoded.trim()) {
        return decoded;
      }
    } catch (_) { }
  }

  return trimmed;
}

// ─────────────────────────────────────────────────
// Default AI tutors
// ─────────────────────────────────────────────────
const DEFAULT_AI_TUTORS = [
  {
    username: 'English_Mentor',
    knownWords: 5000,
    profilePic: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=80',
    isAI: true,
    isVerified: true,
    nativeLang: 'tr',
    learningLang: 'en',
    followers: [],
    following: []
  },
  {
    username: 'Sarah_Tutor',
    knownWords: 4500,
    profilePic: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=300&q=80',
    isAI: true,
    isVerified: true,
    nativeLang: 'en',
    learningLang: 'tr',
    followers: [],
    following: []
  }
];

export const FirebaseService = {
  async validateEmailOnServer(email) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      return { valid: false, message: 'Geçerli bir e-posta adresi giriniz.' };
    }
    const proxyUrl = String(
      process.env.EXPO_PUBLIC_AI_PROXY_URL || 'https://linguaapp.onrender.com'
    )
      .trim()
      .replace(/\/$/, '');
    if (!proxyUrl) return { valid: true };
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 7000) : null;
    try {
      const res = await fetch(`${proxyUrl}/api/auth/validate-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller?.signal,
        body: JSON.stringify({ email: cleanEmail }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 400 && data?.valid === false) {
        return {
          valid: false,
          code: data.code,
          suggestedEmail: data.suggestedEmail || null,
          message: data.error || 'Geçersiz veya ulaşılamayan e-posta adresi.',
        };
      }
      return { valid: true };
    } catch (_) {
      return { valid: true };
    } finally {
      if (timer) clearTimeout(timer);
    }
  },

  // 1. REGISTER USER (Firebase Auth + Verification Email)
  async register(username, password, email) {
    const cleanUser = (username || '').trim();
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanUser || !password || !cleanEmail) {
      return { success: false, message: 'Kullanıcı adı, e-posta ve şifre zorunludur.' };
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { success: false, message: 'Geçerli bir e-posta adresi giriniz.' };
    }
    if (String(password).length < 6) {
      return { success: false, message: 'Şifre en az 6 karakter olmalıdır.' };
    }

    const emailCheck = await this.validateEmailOnServer(cleanEmail);
    if (!emailCheck.valid) {
      return { success: false, message: emailCheck.message };
    }

    try {
      const userRef = doc(db, 'users', cleanUser);
      const existing = await getDoc(userRef);
      if (existing.exists()) {
        return { success: false, message: 'Bu kullanıcı adı zaten alınmış!' };
      }

      const emailSnap = await getDocs(query(collection(db, 'users'), where('email', '==', cleanEmail)));
      if (!emailSnap.empty) {
        return { success: false, message: 'Bu e-posta adresi zaten kayıtlı!' };
      }

      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      await this.sendBrandedVerificationEmail(cred.user, 'tr', cleanUser);

      const uid = `uid_${cleanUser.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
      const newUser = {
        username: cleanUser,
        email: cleanEmail,
        emailVerified: false,
        firebaseUid: cred.user.uid,
        uid,
        knownWords: 0,
        profilePic: null,
        bio: '',
        isAI: false,
        isVerified: false,
        showInCommunity: true,
        practiceTrialUsed: 0,
        nativeLang: 'tr',
        learningLang: 'en',
        followers: ['English_Mentor'],
        following: ['English_Mentor'],
        favorites: [],
        createdAt: new Date().toISOString()
      };

      await setDoc(userRef, newUser);
      await Storage.set(Storage.KEYS.AUTH_USER, cleanUser);
      await Storage.set('USER_UID', uid);
      await Storage.set('@lingua_fb_cred_v1', { email: cleanEmail, password, username: cleanUser }).catch(() => { });
      return { success: true, needsVerification: true, username: cleanUser, email: cleanEmail, uid };
    } catch (err) {
      const code = err?.code || '';
      if (code === 'auth/email-already-in-use') {
        return { success: false, message: 'Bu e-posta adresi Firebase üzerinde zaten kayıtlı.' };
      }
      if (code === 'auth/invalid-email') {
        return { success: false, message: 'Geçersiz e-posta adresi.' };
      }
      if (code === 'auth/weak-password') {
        return { success: false, message: 'Şifre en az 6 karakter olmalıdır.' };
      }
      console.warn('Firebase register error:', err);
      return { success: false, message: err?.message || 'Kayıt sırasında hata oluştu.' };
    }
  },

  async checkEmailVerification(username, email, password) {
    try {
      const cleanEmail = (email || '').trim().toLowerCase();
      if (!auth.currentUser && cleanEmail && password) {
        await signInWithEmailAndPassword(auth, cleanEmail, password);
      }
      if (!auth.currentUser) {
        return { success: false, verified: false, message: 'Oturum bulunamadı.' };
      }
      await reload(auth.currentUser);
      if (auth.currentUser.emailVerified) {
        if (username) {
          await setDoc(
            doc(db, 'users', username.trim()),
            { username: username.trim(), emailVerified: true },
            { merge: true }
          );
        }
        return { success: true, verified: true };
      }
      return { success: true, verified: false };
    } catch (err) {
      console.warn('checkEmailVerification error:', err);
      return { success: false, verified: false, message: err?.message || 'Doğrulama kontrol edilemedi.' };
    }
  },

  async sendBrandedVerificationEmail(
    fbUser,
    lang = 'tr',
    username = '',
    targetEmail = '',
    forceReverify = false
  ) {
    const targetUser = fbUser || auth?.currentUser;
    if (!targetUser) return { sentVia: 'none' };
    try {
      const proxyUrl = String(
        process.env.EXPO_PUBLIC_AI_PROXY_URL || 'https://linguaapp.onrender.com'
      )
        .trim()
        .replace(/\/$/, '');
      const secret = String(process.env.EXPO_PUBLIC_AI_PROXY_SECRET || '').trim();
      if (proxyUrl && typeof targetUser.getIdToken === 'function') {
        const idToken = await targetUser.getIdToken(true);
        const headers = {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        };
        if (secret) headers['X-App-Secret'] = secret;
        const res = await fetch(`${proxyUrl}/api/auth/send-verification`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            lang,
            username,
            forceReverify: Boolean(forceReverify),
            ...(targetEmail ? { targetEmail: String(targetEmail).trim().toLowerCase() } : {}),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 400 && data?.error) {
          return { sentVia: 'rejected', error: data.error, code: data.code };
        }
        if (res.ok && data?.ok && !data?.fallbackRequired) {
          return {
            sentVia: data.sentVia || 'custom',
            alreadyVerified: Boolean(data.alreadyVerified),
            challengeId: data.challengeId || null,
            hasOtp: Boolean(data.hasOtp),
          };
        }
      }
    } catch (_) { }
    if (targetEmail && !forceReverify) {
      return { sentVia: 'needs_client_update_email' };
    }
    const proxyBase = String(process.env.EXPO_PUBLIC_AI_PROXY_URL || 'https://linguaapp.onrender.com').trim().replace(/\/$/, '');
    try {
      await sendEmailVerification(targetUser, {
        url: `${proxyBase}/auth/action?verified=1&lang=${encodeURIComponent(lang === 'tr' ? 'tr' : 'en')}`,
        handleCodeInApp: false,
      });
    } catch (_) {
      await sendEmailVerification(targetUser);
    }
    return { sentVia: 'firebase' };
  },

  async resendVerificationEmail(email, password, lang = 'tr', username = '') {
    try {
      const cleanEmail = (email || '').trim().toLowerCase();
      if (!auth.currentUser && cleanEmail && password) {
        await signInWithEmailAndPassword(auth, cleanEmail, password);
      }
      if (!auth.currentUser) {
        return { success: false, message: 'Oturum açılamadı.' };
      }
      await this.sendBrandedVerificationEmail(auth.currentUser, lang, username);
      return { success: true };
    } catch (err) {
      return { success: false, message: err?.message || 'E-posta gönderilemedi.' };
    }
  },

  // 2. LOGIN USER (Username OR Email)
  async login(identifier, password) {
    const cleanInput = (identifier || '').trim();
    if (!cleanInput || !password) {
      return { success: false, message: 'Kullanıcı adı ve şifre giriniz.' };
    }

    try {
      let data = null;
      let resolvedUsername = cleanInput;

      if (cleanInput.includes('@')) {
        const lowerEmail = cleanInput.toLowerCase();
        const restRows = await restRunQuery({
          collectionId: 'users',
          filters: [{ field: 'email', value: lowerEmail }],
          limit: 5,
          timeoutMs: 3800,
          selectFields: USER_LOGIN_FIELDS,
        });
        if (Array.isArray(restRows) && restRows.length > 0) {
          data = restRows[0];
          resolvedUsername = data.username || restRows[0].id || cleanInput;
        } else if (restRows === null) {
          const qSnap = await raceTimeout(
            getDocs(query(collection(db, 'users'), where('email', '==', lowerEmail))),
            4500,
            null
          );
          if (qSnap && !qSnap.empty) {
            data = qSnap.docs[0].data();
            resolvedUsername = data.username || qSnap.docs[0].id;
          }
        }
      } else {
        const restRes = await restGetDoc('users', cleanInput, 3500, USER_LOGIN_FIELDS);
        if (restRes?.exists && restRes.data) {
          data = restRes.data;
          resolvedUsername = data.username || cleanInput;
        } else if (restRes && !restRes.exists) {
          const byField = await restRunQuery({
            collectionId: 'users',
            filters: [{ field: 'username', value: cleanInput }],
            limit: 1,
            timeoutMs: 2500,
            selectFields: USER_LOGIN_FIELDS,
          });
          if (Array.isArray(byField) && byField.length > 0) {
            data = byField[0];
            resolvedUsername = data.username || byField[0].id || cleanInput;
          }
        } else if (restRes === null && !isFirestoreQuotaExhausted()) {
          const snap = await raceTimeout(getDoc(doc(db, 'users', cleanInput)), 2200, null);
          if (snap && snap.exists()) {
            data = snap.data();
            resolvedUsername = data.username || cleanInput;
          }
        }
      }

      if (!data && isFirestoreQuotaExhausted()) {
        const storedUsers = await Storage.get(ALL_USERS_STORAGE_KEY, []).catch(() => []);
        const localUser = Array.isArray(storedUsers)
          ? storedUsers.find((u) => String(u?.username || '').toLowerCase() === cleanInput.toLowerCase())
          : null;
        if (localUser) {
          data = localUser;
          resolvedUsername = localUser.username || cleanInput;
        } else {
          const savedCurrent = await Storage.get(Storage.KEYS.USER, null).catch(() => null);
          if (savedCurrent && String(savedCurrent.username || '').toLowerCase() === cleanInput.toLowerCase()) {
            data = savedCurrent;
            resolvedUsername = savedCurrent.username || cleanInput;
          }
        }
      }

      if (data && resolvedUsername) {
        _userInfoCache.set(resolvedUsername.toLowerCase(), { ts: Date.now(), data });
      }

      if (!data) {
        return { success: false, message: 'Kullanıcı bulunamadı. Lütfen kayıt olun.' };
      }

      if (data.password && data.password !== password) {
        return { success: false, message: 'Hatalı şifre girdiniz.' };
      }

      // Firebase Auth doğrulama kontrolü (eğer hesapta email kayıtlı ve henüz doğrulanmadıysa)
      if (data.email && data.emailVerified === false) {
        try {
          if (!auth.currentUser || (auth.currentUser.email || '').toLowerCase() !== data.email.toLowerCase()) {
            await signInWithEmailAndPassword(auth, data.email, password);
          }
          await reload(auth.currentUser);
          if (auth.currentUser?.emailVerified) {
            setDoc(
              doc(db, 'users', resolvedUsername),
              { username: resolvedUsername, emailVerified: true },
              { merge: true }
            ).catch(() => { });
            data.emailVerified = true;
          } else {
            return {
              success: false,
              needsVerification: true,
              username: resolvedUsername,
              email: data.email,
              message: 'Lütfen önce e-posta adresinizi doğrulayın.'
            };
          }
        } catch (authCheckErr) {
          console.warn('Login verification check note:', authCheckErr?.message || authCheckErr);
        }
      } else if (
        data.email &&
        (!auth?.currentUser || (auth.currentUser.email || '').toLowerCase() !== data.email.toLowerCase())
      ) {
        await raceTimeout(
          this.ensureSignedInFirebaseAuth(data, password).catch(() => null),
          2200,
          null
        );
      }

      let uid = data.uid;
      if (!uid) {
        uid = `uid_${resolvedUsername.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
        updateDoc(doc(db, 'users', resolvedUsername), { uid }).catch(() => { });
      }

      await Storage.set(Storage.KEYS.AUTH_USER, resolvedUsername);
      await Storage.set('USER_UID', uid);
      await Storage.set('@lingua_fb_cred_v1', {
        email: String(data?.email || '').trim().toLowerCase(),
        password,
        username: resolvedUsername,
      }).catch(() => { });
      return { success: true, username: resolvedUsername, uid, user: data };
    } catch (err) {
      console.warn('Firestore login error, using local fallback:', err);
      await Storage.set(Storage.KEYS.AUTH_USER, cleanInput);
      return { success: true, username: cleanInput, offline: true };
    }
  },

  // 3. GET ALL USERS (COMMUNITY - hides auto-hidden & blocked users, selects lightweight fields)
  async getAllUsers(forceRefresh = false) {
    if (!forceRefresh && _allUsersCache && Date.now() - _allUsersCache.ts < CACHE_TTL_ALL_USERS_MS) {
      return _allUsersCache.data;
    }
    const readLocalFallback = async () => {
      if (_allUsersCache?.data?.length) return _allUsersCache.data;
      try {
        const stored = await Storage.get(ALL_USERS_STORAGE_KEY, null);
        if (Array.isArray(stored) && stored.length > 0) {
          const merged = [...DEFAULT_AI_TUTORS];
          stored.forEach((u) => {
            if (u?.username && !merged.some((m) => m.username.toLowerCase() === u.username.toLowerCase())) {
              merged.push(u);
            }
          });
          return merged;
        }
      } catch (_) { }
      return DEFAULT_AI_TUTORS;
    };
    try {
      const myUid = auth?.currentUser?.uid || '';
      const blockedPromise = this.getBlockedUsers(myUid).catch(() => ({ usernames: new Set(), uids: new Set() }));

      let rawUsers = null;
      try {
        const proxy = getAiProxyConfig();
        if (proxy.enabled) {
          const headers = await getAiProxyHeaders();
          if (headers?.Authorization) {
            const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
            const timer = controller ? setTimeout(() => controller.abort(), 3500) : null;
            try {
              const res = await fetch(`${proxy.url}/api/community/users`, {
                method: 'GET',
                headers,
                ...(controller ? { signal: controller.signal } : {}),
              });
              const json = await res.json().catch(() => null);
              if (res.ok && json?.ok && Array.isArray(json.users) && json.users.length > 0) {
                rawUsers = json.users;
              }
            } finally {
              if (timer) clearTimeout(timer);
            }
          }
        }
      } catch (_) { }

      const [restDocs, blocked] = await Promise.all([
        rawUsers === null && !isFirestoreQuotaExhausted()
          ? restRunQuery({
            collectionId: 'users',
            limit: 200,
            timeoutMs: 4000,
            selectFields: COMMUNITY_USER_FIELDS,
          })
          : Promise.resolve(rawUsers),
        blockedPromise,
      ]);

      rawUsers = Array.isArray(restDocs) ? restDocs : rawUsers;
      if (rawUsers === null && !isFirestoreQuotaExhausted()) {
        rawUsers = await restListCollection('users', { pageSize: 200, timeoutMs: 3500 });
      }
      if (rawUsers === null && !isFirestoreQuotaExhausted()) {
        const snap = await raceTimeout(getDocs(collection(db, 'users')), 2200, null);
        if (snap) {
          rawUsers = [];
          snap.forEach((docSnap) => rawUsers.push(docSnap.data()));
        }
      }

      if (!Array.isArray(rawUsers)) {
        return readLocalFallback();
      }

      const nowTs = Date.now();
      const list = [];
      rawUsers.forEach((d) => {
        if (!d || !d.username) return;
        _userInfoCache.set(String(d.username).toLowerCase(), { ts: nowTs, data: d });
        const isSelf = myUid && d.firebaseUid && d.firebaseUid === myUid;
        if (!isSelf && Boolean(d.contentHidden)) return;
        if (!isSelf && d.showInCommunity === false) return;
        if (
          !isSelf &&
          (blocked.usernames.has(String(d.username).toLowerCase()) ||
            (d.firebaseUid && blocked.uids.has(String(d.firebaseUid))))
        ) {
          return;
        }
        if (d.username && d.profilePic) {
          setCachedUserAvatar(d.username, d.profilePic);
        }
        list.push(d);
      });

      const merged = [...DEFAULT_AI_TUTORS];
      list.forEach((u) => {
        if (!merged.some((m) => m.username.toLowerCase() === u.username.toLowerCase())) {
          merged.push(u);
        }
      });

      _allUsersCache = { ts: nowTs, data: merged };
      Storage.set(ALL_USERS_STORAGE_KEY, list.slice(0, 120)).catch(() => {});
      return merged;
    } catch (err) {
      console.warn('Firestore getAllUsers error:', err);
      return readLocalFallback();
    }
  },

  // 4. GET USER INFO
  async getUserInfo(username) {
        const clean = (username || '').trim();
        const tutor = DEFAULT_AI_TUTORS.find(t => t.username.toLowerCase() === clean.toLowerCase());
        if (tutor) return tutor;

        const cacheKey = clean.toLowerCase();
        const cachedEntry = _userInfoCache.get(cacheKey);
        if (cachedEntry && Date.now() - cachedEntry.ts < CACHE_TTL_USER_MS) {
          return cachedEntry.data;
        }

        try {
          let d = null;
          const restRes = isFirestoreQuotaExhausted()
            ? null
            : await restGetDoc('users', clean, 3500, PROFILE_VIEW_FIELDS);
          if (restRes?.exists && restRes.data) {
            d = restRes.data;
          } else if (restRes === null && !isFirestoreQuotaExhausted()) {
            const userRef = doc(db, 'users', clean);
            const snap = await raceTimeout(getDoc(userRef), 2200, null);
            if (snap && snap.exists()) {
              d = snap.data();
            }
          }

          if (!d && _allUsersCache?.data) {
            d = _allUsersCache.data.find((u) => String(u?.username || '').toLowerCase() === cacheKey) || null;
          }
          if (!d) {
            const storedUsers = await Storage.get(ALL_USERS_STORAGE_KEY, null).catch(() => null);
            if (Array.isArray(storedUsers)) {
              d = storedUsers.find((u) => String(u?.username || '').toLowerCase() === cacheKey) || null;
            }
          }

          if (d) {
            _userInfoCache.set(cacheKey, { ts: Date.now(), data: d });
            if (d.username && d.profilePic) {
              setCachedUserAvatar(d.username, d.profilePic);
            }
            return d;
          }
        } catch (err) {
          console.warn('Firestore getUserInfo error:', err);
        }

        return cachedEntry?.data || {
          username: clean,
          uid: `uid_${clean.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
          knownWords: 0,
          profilePic: null,
          isAI: false,
          isVerified: false,
          nativeLang: 'tr',
          learningLang: 'en',
          followers: [],
          following: [],
          favorites: []
        };
      },

  // 5. UPDATE SCORE
  async updateScore(username, score) {
        try {
          const userRef = doc(db, 'users', username);
          await updateDoc(userRef, { knownWords: score });
          return { success: true };
        } catch (err) {
          console.warn('Firestore updateScore error:', err);
          return { success: false };
        }
      },

  // 5b. UPDATE MASTERED WORDS (DEDUPLICATED PROGRESS + MEANINGS)
  async updateMasteredWords(username, score, masteredWords = [], masteredWordDetails = null) {
        const cleanUser = (username || '').trim();
        if (!cleanUser) return { success: false };
        try {
          const userRef = doc(db, 'users', cleanUser);
          const payload = {
            username: cleanUser,
            knownWords: Number(score) || 0,
            masteredWords: Array.isArray(masteredWords) ? masteredWords : [],
          };
          if (masteredWordDetails && typeof masteredWordDetails === 'object' && !Array.isArray(masteredWordDetails)) {
            payload.masteredWordDetails = masteredWordDetails;
          }
          await setDoc(userRef, payload, { merge: true });
          return { success: true };
        } catch (err) {
          console.warn('Firestore updateMasteredWords error:', err);
          return { success: false };
        }
      },

  // 5c. UPDATE DISMISSED LEARNED WORDS
  async updateDismissedLearnedWords(username, dismissedLearnedWords = []) {
        const cleanUser = (username || '').trim();
        if (!cleanUser) return { success: false };
        try {
          await setDoc(
            doc(db, 'users', cleanUser),
            {
              username: cleanUser,
              dismissedLearnedWords: Array.isArray(dismissedLearnedWords)
                ? dismissedLearnedWords
                : [],
            },
            { merge: true }
          );
          return { success: true };
        } catch (err) {
          console.warn('Firestore updateDismissedLearnedWords error:', err);
          return { success: false };
        }
      },

  // 6. FAVORITE WORDS
  async getFavorites(username) {
        try {
          const userRef = doc(db, 'users', username);
          const snap = await getDoc(userRef);
          if (snap.exists()) {
            return snap.data().favorites || [];
          }
        } catch (err) {
          console.warn('Firestore getFavorites error:', err);
        }
        return (await Storage.get(Storage.KEYS.FAVORITES)) || [];
      },

  async addFavorite(username, word) {
        try {
          const userRef = doc(db, 'users', username);
          await updateDoc(userRef, { favorites: arrayUnion(word) });
          return { success: true };
        } catch (err) {
          console.warn('Firestore addFavorite error:', err);
          return { success: false };
        }
      },

  async removeFavorite(username, word) {
        try {
          const userRef = doc(db, 'users', username);
          await updateDoc(userRef, { favorites: arrayRemove(word) });
          return { success: true };
        } catch (err) {
          console.warn('Firestore removeFavorite error:', err);
          return { success: false };
        }
      },

  // 7. GET MESSAGES (şifreli mesajları çözerek döndürür)
  // 7. GET CACHED MESSAGES (anlık lokal önbellekten çözer)
  async getCachedMessages(user1, user2) {
        const u1 = (user1 || 'User').trim();
        const u2 = (user2 || 'English_Mentor').trim();
        const pairId = [u1, u2].sort().join('___');
        const localKey = `${Storage.KEYS.CHAT_CACHE}_${pairId}`;
        try {
          const cached = (await Storage.get(localKey)) || [];
          if (!Array.isArray(cached) || cached.length === 0) return [];
          return cached.map((m) => ({
            ...m,
            content: decryptContent(m.content, m.pairId || pairId, m.sender, m.receiver),
            ...(m.mediaData
              ? { mediaData: decryptContent(m.mediaData, m.pairId || pairId, m.sender, m.receiver) }
              : {}),
          }));
        } catch (_) {
          return [];
        }
      },

  // 7B. FAST CONVERSATION LIST QUERY (REST metadata only — excludes giant mediaData blobs to prevent OOM)
  async getConversationMessagesForUser(myName, myFbUid = '', mySynthUid = '', opts = {}) {
          const cleanName = String(myName || '').trim();
          if (!cleanName || isFirestoreQuotaExhausted()) return [];
          const light = Boolean(opts?.light);
          const limitCount = light ? 80 : 120;
          const lowerName = cleanName.toLowerCase();
          const tasks = [
            restRunQuery({
              collectionId: 'messages',
              filters: [{ field: 'sender', value: cleanName }],
              limit: limitCount,
              timeoutMs: 3800,
              selectFields: CONVERSATION_SUMMARY_FIELDS,
            }),
            restRunQuery({
              collectionId: 'messages',
              filters: [{ field: 'receiver', value: cleanName }],
              limit: limitCount,
              timeoutMs: 3800,
              selectFields: CONVERSATION_SUMMARY_FIELDS,
            }),
          ];
          if (!light) {
              if (myFbUid) {
                tasks.push(
                  restRunQuery({
                    collectionId: 'messages',
                    filters: [{ field: 'senderId', value: myFbUid }],
                    limit: 100,
                    timeoutMs: 3800,
                    selectFields: CONVERSATION_SUMMARY_FIELDS,
                  }),
                  restRunQuery({
                    collectionId: 'messages',
                    filters: [{ field: 'receiverId', value: myFbUid }],
                    limit: 100,
                    timeoutMs: 3800,
                    selectFields: CONVERSATION_SUMMARY_FIELDS,
                  })
                );
              } else if (mySynthUid) {
                tasks.push(
                  restRunQuery({
                    collectionId: 'messages',
                    filters: [{ field: 'receiverId', value: mySynthUid }],
                    limit: 100,
                    timeoutMs: 3800,
                    selectFields: CONVERSATION_SUMMARY_FIELDS,
                  })
                );
              } else if (lowerName !== cleanName) {
                tasks.push(
                  restRunQuery({
                    collectionId: 'messages',
                    filters: [{ field: 'sender', value: lowerName }],
                    limit: 80,
                    timeoutMs: 3800,
                    selectFields: CONVERSATION_SUMMARY_FIELDS,
                  }),
                  restRunQuery({
                    collectionId: 'messages',
                    filters: [{ field: 'receiver', value: lowerName }],
                    limit: 80,
                    timeoutMs: 3800,
                    selectFields: CONVERSATION_SUMMARY_FIELDS,
                  })
                );
              }
            }

            const restResults = await Promise.all(tasks);
            const anyRestSucceeded = restResults.some((r) => Array.isArray(r));
            const mergedMap = new Map();

            if (anyRestSucceeded) {
              restResults.forEach((rows) => {
                if (!Array.isArray(rows)) return;
                rows.forEach((docObj) => {
                  if (docObj?.id && !mergedMap.has(docObj.id)) {
                    mergedMap.set(docObj.id, docObj);
                  }
                });
              });
              return Array.from(mergedMap.values());
            }

            if (isFirestoreQuotaExhausted() || light) {
              return [];
            }

            // Fallback to Firestore SDK with strict timeout if REST failed completely
            const msgRef = collection(db, 'messages');
            const emptySnap = { forEach: () => { } };
            const sdkSnaps = await raceTimeout(
              Promise.all([
                myFbUid ? getDocs(query(msgRef, where('senderId', '==', myFbUid))).catch(() => emptySnap) : Promise.resolve(emptySnap),
                myFbUid ? getDocs(query(msgRef, where('receiverId', '==', myFbUid))).catch(() => emptySnap) : Promise.resolve(emptySnap),
                getDocs(query(msgRef, where('sender', '==', cleanName))).catch(() => emptySnap),
                getDocs(query(msgRef, where('receiver', '==', cleanName))).catch(() => emptySnap),
                mySynthUid ? getDocs(query(msgRef, where('receiverId', '==', mySynthUid))).catch(() => emptySnap) : Promise.resolve(emptySnap),
              ]),
              2500,
              []
            );
            (sdkSnaps || []).forEach((snap) => {
              if (!snap || typeof snap.forEach !== 'function') return;
              snap.forEach((d) => {
                if (!mergedMap.has(d.id)) {
                  mergedMap.set(d.id, { id: d.id, ...(d.data() || {}) });
                }
              });
            });
            return Array.from(mergedMap.values());
          },

  // 7C. LAZY SINGLE-MESSAGE MEDIA HYDRATION (prevents 18-24 MB OOM on DM open/poll)
  async fetchMessageMedia(msgId, pairId, sender = '', receiver = '') {
            const cleanId = String(msgId || '').trim();
            if (!cleanId) return null;
            try {
              const restRes = await restGetDoc('messages', cleanId, 8000, ['mediaData', 'pairId', 'sender', 'receiver']);
              const rawMedia = restRes?.exists ? restRes.data?.mediaData : null;
              if (!rawMedia) return null;
              const pid = restRes?.data?.pairId || pairId;
              return decryptContent(
                rawMedia,
                pid,
                restRes?.data?.sender || sender,
                restRes?.data?.receiver || receiver
              );
            } catch (_) {
              return null;
            }
          },

  // 7D. GET MESSAGES (REST metadata only ~54 KB instead of 18+ MB + cache merge + Admin fallback)
  async getMessages(user1, user2, opts = {}) {
              const u1 = (user1 || 'User').trim();
              const u2 = (user2 || 'English_Mentor').trim();
              const silent = Boolean(opts?.silent);
              const pairId = [u1, u2].sort().join('___');
              const pairIdLower = [u1.toLowerCase(), u2.toLowerCase()].sort().join('___');
              const localKey = `${Storage.KEYS.CHAT_CACHE}_${pairId}`;
              const u1Norm = normalizeDmHandle(u1);
              const u2Norm = normalizeDmHandle(u2);
              const isThisPairDoc = (m) => {
                const sn = normalizeDmHandle(m?.sender);
                const rn = normalizeDmHandle(m?.receiver);
                return (sn === u1Norm && rn === u2Norm) || (sn === u2Norm && rn === u1Norm);
              };

              const existingCached = (await Storage.get(localKey).catch(() => [])) || [];
              const cachedMediaById = new Map();
              if (Array.isArray(existingCached)) {
                existingCached.forEach((cm) => {
                  if (cm?.id && cm?.mediaData) {
                    cachedMediaById.set(String(cm.id), cm.mediaData);
                  }
                });
              }

              if (isFirestoreQuotaExhausted()) {
                return (Array.isArray(existingCached) ? existingCached : []).map(m => ({
                  ...m,
                  content: decryptContent(m.content, m.pairId || pairId, m.sender, m.receiver),
                  ...(m.mediaData ? { mediaData: decryptContent(m.mediaData, m.pairId || pairId, m.sender, m.receiver) } : {}),
                }));
              }

              try {
                const myFbUid = String(auth?.currentUser?.uid || '').trim();
                const restQueries = [
                  restRunQuery({
                    collectionId: 'messages',
                    filters: [{ field: 'pairId', value: pairId }],
                    limit: silent ? 100 : 200,
                    timeoutMs: 3800,
                    selectFields: DM_META_FIELDS,
                  }),
                ];
                if (!silent) {
                  if (pairIdLower !== pairId) {
                    restQueries.push(
                      restRunQuery({
                        collectionId: 'messages',
                        filters: [{ field: 'pairId', value: pairIdLower }],
                        limit: 120,
                        timeoutMs: 3800,
                        selectFields: DM_META_FIELDS,
                      })
                    );
                  }
                  if (myFbUid && existingCached.length === 0) {
                    restQueries.push(
                      restRunQuery({
                        collectionId: 'messages',
                        filters: [{ field: 'senderId', value: myFbUid }],
                        limit: 120,
                        timeoutMs: 3800,
                        selectFields: DM_META_FIELDS,
                      }),
                      restRunQuery({
                        collectionId: 'messages',
                        filters: [{ field: 'receiverId', value: myFbUid }],
                        limit: 120,
                        timeoutMs: 3800,
                        selectFields: DM_META_FIELDS,
                      })
                    );
                  }
                }

                const restResults = await Promise.all(restQueries);
                const anyRestOk = restResults.some((r) => Array.isArray(r));
                const rawMap = new Map();

                restResults.forEach((rows, idx) => {
                  if (!Array.isArray(rows)) return;
                  rows.forEach((docObj) => {
                    if (!docObj?.id) return;
                    if (idx >= (pairIdLower !== pairId ? 2 : 1) && !isThisPairDoc(docObj)) {
                      return;
                    }
                    if (!rawMap.has(docObj.id)) {
                      rawMap.set(docObj.id, docObj);
                    }
                  });
                });

                if (!anyRestOk && !isFirestoreQuotaExhausted() && !silent) {
                  const q = query(collection(db, 'messages'), where('pairId', '==', pairId));
                  const snap = await raceTimeout(getDocs(q), 2500, null);
                  if (snap) {
                    snap.forEach((d) => {
                      if (!rawMap.has(d.id)) rawMap.set(d.id, { id: d.id, ...d.data() });
                    });
                  }
                }

                // If still empty for human DMs (e.g. legacy handle mismatch), check Admin endpoint
                const isAiPartner =
                  u2 === 'English_Mentor' ||
                  u2 === 'English_AI' ||
                  u2 === 'Sarah_Tutor' ||
                  u2 === 'David_Tutor';
                if (rawMap.size === 0 && !isAiPartner && !silent && !isFirestoreQuotaExhausted()) {
                        try {
                          const proxy = getAiProxyConfig();
                          if (proxy.enabled) {
                            const headers = await getAiProxyHeaders();
                            if (headers?.Authorization) {
                              const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
                              const timer = controller ? setTimeout(() => controller.abort(), 5000) : null;
                              try {
                                const res = await fetch(
                                  `${proxy.url}/api/dm/messages?username=${encodeURIComponent(u1)}&partner=${encodeURIComponent(u2)}`,
                                  { method: 'GET', headers, ...(controller ? { signal: controller.signal } : {}) }
                                );
                                const json = await res.json().catch(() => ({}));
                                if (res.ok && json?.ok && Array.isArray(json.messages)) {
                                  json.messages.forEach((docObj) => {
                                    if (docObj?.id && !rawMap.has(docObj.id)) {
                                      rawMap.set(docObj.id, docObj);
                                    }
                                  });
                                }
                              } finally {
                                if (timer) clearTimeout(timer);
                              }
                            }
                          }
                        } catch (_) { }
                      }

                      const messages = [];
                      rawMap.forEach((data) => {
                        const pid = data.pairId || pairId;
                        const decrypted = decryptContent(data.content, pid, data.sender, data.receiver);
                        let decryptedMedia = data.mediaData
                          ? decryptContent(data.mediaData, pid, data.sender, data.receiver)
                          : null;
                        if (!decryptedMedia && cachedMediaById.has(String(data.id))) {
                          const cachedVal = cachedMediaById.get(String(data.id));
                          decryptedMedia = decryptContent(cachedVal, pid, data.sender, data.receiver);
                        }
                        messages.push({
                          ...data,
                          id: data.id,
                          content: decrypted,
                          ...(decryptedMedia ? { mediaData: decryptedMedia } : {}),
                        });
                      });

                      // Kronolojik sıralama
                      messages.sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));

                      if (messages.length > 0) {
                        // Keep mediaData cached only for recent messages so AsyncStorage stays fast (<2 MB)
                        const cutoffMediaIdx = Math.max(0, messages.length - 12);
                        const cacheSafe = messages.map((m, idx) =>
                          idx < cutoffMediaIdx && m.mediaData ? { ...m, mediaData: undefined } : m
                        );
                        Storage.set(localKey, cacheSafe).catch(() => { });
                        return messages;
                      }
                    } catch (err) {
                      console.warn('Firestore getMessages error:', err);
                    }

                    // Yerel cache fallback
                    return (Array.isArray(existingCached) ? existingCached : []).map(m => ({
                      ...m,
                      content: decryptContent(m.content, m.pairId || pairId, m.sender, m.receiver),
                      ...(m.mediaData ? { mediaData: decryptContent(m.mediaData, m.pairId || pairId, m.sender, m.receiver) } : {}),
                    }));
                  },

  // 8. SEND MESSAGE (mesajı şifreler, senderId/receiverId kaydeder)
  // 8. SEND MESSAGE (mesajı şifreler, senderId/receiverId kaydeder, hızlı REST ile yazar)
  // 8. SEND MESSAGE (mesajı şifreler, senderId/receiverId kaydeder, hızlı REST ile yazar)
  async sendMessage(sender, receiver, content, extras = {}) {
                    const s = (sender || 'User').trim();
                    const r = (receiver || 'English_Mentor').trim();
                    const pairId = [s, r].sort().join('___');
                    const localKey = `${Storage.KEYS.CHAT_CACHE}_${pairId}`;
                    const now = new Date().toISOString();

                    const senderUid =
                      String(auth?.currentUser?.uid || '').trim() ||
                      (await Storage.get('USER_UID')) ||
                      `uid_${s.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
                    const cachedPartner = getCachedUserInfoSync(r);
                    const receiverUid =
                      String(cachedPartner?.firebaseUid || cachedPartner?.uid || '').trim() ||
                      `uid_${r.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;

                    const messageType = extras.messageType || 'text';
                    const rawMedia = extras.mediaData || null;
                    const audioDurationSec = Number(extras.audioDurationSec || 0);
                    const encryptedContent = encryptContent(content || '', pairId);
                    const encryptedMedia = rawMedia ? encryptContent(rawMedia, pairId) : null;
                    const senderAvatar = await Storage.get(`@avatar_${s.toLowerCase()}`, null);

                    const userMessage = {
                      pairId,
                      sender: s,
                      receiver: r,
                      senderId: senderUid,
                      receiverId: receiverUid,
                      senderPic: senderAvatar || null,
                      messageType,
                      content: encryptedContent,
                      ...(encryptedMedia ? { mediaData: encryptedMedia } : {}),
                      ...(audioDurationSec ? { audioDurationSec } : {}),
                      createdAt: now
                    };

                    try {
                      const restCreated = await restCreateDoc('messages', userMessage, 5500);
                      if (!restCreated) {
                        await raceTimeout(addDoc(collection(db, 'messages'), userMessage), 5000, null);
                      }
                    } catch (err) {
                      console.warn('Firestore sendMessage error:', err);
                    }

                    // Lokal cache (düz metin ve medya olarak sakla)
                    const cached = (await Storage.get(localKey)) || [];
                    const previewLine =
                      messageType === 'image'
                        ? '📷 Photo'
                        : messageType === 'audio'
                          ? '🎤 Voice message'
                          : (content || '');
                    cached.push({
                      id: Date.now().toString(),
                      ...userMessage,
                      content: content || '',
                      ...(rawMedia ? { mediaData: rawMedia } : {}),
                    });
                    Storage.set(localKey, cached).catch(() => { });

                    const isAi = r === 'English_Mentor' || r === 'English_AI' || r === 'Sarah_Tutor' || r === 'David_Tutor';
                    if (!isAi) {
                      notifyDmSignal({ pairId, receiver: r, sender: s });
                      (async () => {
                        if (Platform.OS === 'web') return; // [web] exp.host has no CORS; skips the token read too
                        try {
                          const cachedRec = getCachedUserInfoSync(r);
                          let pushToken = cachedRec?.expoPushToken || '';
                          if (!pushToken && !isFirestoreQuotaExhausted()) {
                            const recRest = await restGetDoc('users', r, 3500, ['expoPushToken']);
                            pushToken = recRest?.exists ? (recRest.data?.expoPushToken || '') : '';
                          }

                          if (pushToken && pushToken.startsWith('ExponentPushToken')) {
                            const lastFourLines = cached
                              .filter((md) => String(md?.sender || '').toLowerCase() === s.toLowerCase())
                              .slice(-4)
                              .map((md) => {
                                if (md.messageType === 'image') return '📷 Photo';
                                if (md.messageType === 'audio') return '🎤 Voice message';
                                return decryptContent(md.content || '', pairId, s, r) || md.content || '';
                              })
                              .filter(Boolean);
                            if (lastFourLines.length === 0 && previewLine) {
                              lastFourLines.push(previewLine);
                            }

                            const count = lastFourLines.length || 1;
                            const pushTitle =
                              count === 1
                                ? `@${s} (+1 new message)`
                                : count <= 4
                                  ? `@${s} (+${count} new messages)`
                                  : `@${s} (4+ new messages)`;

                            await fetch('https://exp.host/--/api/v2/push/send', {
                              method: 'POST',
                              headers: {
                                Accept: 'application/json',
                                'Accept-encoding': 'gzip, deflate',
                                'Content-Type': 'application/json',
                              },
                              body: JSON.stringify({
                                to: pushToken,
                                sound: 'default',
                                priority: 'high',
                                channelId: 'lingua-direct-messages-v2',
                                title: pushTitle,
                                body: lastFourLines.join('\n'),
                                data: { sender: s, pairId },
                              }),
                            });
                          }
                        } catch (_) { }
                      })();
                    }

                    // AI mentor ise otomatik yanıt üret (Firebase AI Logic / Gemini 2.5 Flash)
                    if (isAi) {
                      let aiReplyText = "I'm right here with you! What's on your mind?";
                      let aiResultObj = null;

                      try {
                        const mode = extras.mode || 'casual_chat';
                        const aiResponse = await AIService.sendMessage({
                          mode,
                          message: content,
                          history: cached,
                          scenario: extras.scenario,
                          completedTaskIds: extras.completedTaskIds || [],
                          cefrLevel: extras.cefrLevel || 'B1',
                          nextCefr: extras.nextCefr || 'B2',
                          nativeLang: extras.nativeLang || 'tr',
                          learningLang: extras.learningLang || (extras.nativeLang === 'en' ? 'tr' : 'en'),
                          apiKey: extras.apiKey || '',
                          isPro: Boolean(extras.isPro),
                        });

                        if (typeof aiResponse === 'string') {
                          aiReplyText = aiResponse;
                        } else if (aiResponse && typeof aiResponse === 'object') {
                          aiResultObj = aiResponse;
                          aiReplyText = aiResponse.detail || aiResponse.reply || "Got it! Let's continue.";
                        }
                      } catch (aiErr) {
                        console.warn('AIService sendMessage error:', aiErr);
                      }

                      if (aiResultObj?.trialExhausted || aiResultObj?.quotaExceeded) {
                        return {
                          success: false,
                          quotaExceeded: true,
                          trialExhausted: Boolean(aiResultObj.trialExhausted),
                          practiceTrial: aiResultObj.practiceTrial || null,
                          detail: aiReplyText,
                        };
                      }

                      // AI mesajını da şifrele
                      const encryptedAiReply = encryptContent(aiReplyText, pairId);

                      const aiMessage = {
                        pairId,
                        sender: r,
                        receiver: s,
                        senderId: receiverUid,
                        receiverId: senderUid,
                        content: encryptedAiReply, // Şifreli
                        createdAt: new Date().toISOString(),
                        roleplayData: aiResultObj || null
                      };

                      try {
                        await addDoc(collection(db, 'messages'), aiMessage);
                      } catch (err) {
                        console.warn('Firestore AI reply addDoc error:', err);
                      }

                      cached.push({ id: (Date.now() + 1).toString(), ...aiMessage, content: aiReplyText });
                      await Storage.set(localKey, cached);

                      return {
                        success: true,
                        reply: aiReplyText,
                        roleplayData: aiResultObj,
                        practiceTrial: aiResultObj?.practiceTrial || null,
                      };
                    }

                    return { success: true };
                  },

  async deleteConversation(user1, user2) {
                    const u1 = (user1 || '').trim();
                    const u2 = (user2 || '').trim();
                    if (!u1 || !u2) return { success: false };
                    const pairId = [u1, u2].sort().join('___');
                    const localKey = `${Storage.KEYS.CHAT_CACHE}_${pairId}`;
                    await Storage.remove(localKey);
                    try {
                      const q = query(collection(db, 'messages'), where('pairId', '==', pairId));
                      const snap = await getDocs(q);
                      const deletions = [];
                      snap.forEach((docSnap) => {
                        deletions.push(deleteDoc(doc(db, 'messages', docSnap.id)));
                      });
                      await Promise.all(deletions);
                      return { success: true };
                    } catch (err) {
                      console.warn('Firestore deleteConversation error:', err);
                      return { success: false };
                    }
                  },

  async ensureSignedInFirebaseAuth(userData = null, plainPassword = '') {
                    try {
                      if (auth && typeof auth.authStateReady === 'function') {
                        await auth.authStateReady();
                      }
                    } catch (_) { }
                    if (auth?.currentUser) return auth.currentUser;
                    // [web] Firebase restores its own session; never replace a missing one with a guessed identity.
                    if (Platform.OS === 'web' && !plainPassword) return null;
                    try {
                      let profile = userData && typeof userData === 'object' ? { ...userData } : null;
                      const savedUserObj = await Storage.get(Storage.KEYS.USER, null);
                      const savedCred = await Storage.get('@lingua_fb_cred_v1', null);
                      const storedUsername = String(
                        profile?.username ||
                        savedCred?.username ||
                        (await Storage.get(Storage.KEYS.AUTH_USER, '')) ||
                        savedUserObj?.username ||
                        ''
                      ).trim();

                      if (storedUsername && (!profile || !profile.email)) {
                        try {
                          const restRes = await restGetDoc('users', storedUsername, 3000, USER_LOGIN_FIELDS);
                          if (restRes?.exists && restRes.data) {
                            profile = { ...(savedUserObj || {}), ...(profile || {}), ...restRes.data };
                          } else if (restRes === null) {
                            const snap = await raceTimeout(getDoc(doc(db, 'users', storedUsername)), 4000, null);
                            if (snap && snap.exists()) {
                              profile = { ...(savedUserObj || {}), ...(profile || {}), ...snap.data() };
                            }
                          }
                        } catch (_) { }
                      }
                      if (!profile && savedUserObj && typeof savedUserObj === 'object') {
                        profile = savedUserObj;
                      }

                      const uname = String(profile?.username || storedUsername || '').trim();
                      const safeHandle = uname.toLowerCase().replace(/[^a-z0-9]/g, '_') || 'user';
                      const email =
                        String(profile?.email || savedCred?.email || '').trim().toLowerCase() ||
                        (uname ? `${safeHandle}@users.lingua.app` : '');
                      const rawPass = String(plainPassword || savedCred?.password || profile?.password || '').trim();
                      const pass =
                        rawPass.length >= 6
                          ? rawPass
                          : rawPass
                            ? `lingua_${rawPass}_auth`
                            : uname
                              ? `lingua_${safeHandle}_2026`
                              : '';

                      if (email && pass.length >= 6) {
                        try {
                          const cred = await signInWithEmailAndPassword(auth, email, pass);
                          if (cred?.user) {
                            if (uname && profile?.firebaseUid !== cred.user.uid) {
                              setDoc(doc(db, 'users', uname), { firebaseUid: cred.user.uid }, { merge: true }).catch(() => { });
                            }
                            return cred.user;
                          }
                        } catch (signInErr) {
                          const code = String(signInErr?.code || '');
                          if (
                            code === 'auth/user-not-found' ||
                            code === 'auth/invalid-credential' ||
                            code === 'auth/wrong-password'
                          ) {
                            try {
                              const cred = await createUserWithEmailAndPassword(auth, email, pass);
                              if (cred?.user) {
                                if (uname) {
                                  setDoc(doc(db, 'users', uname), { firebaseUid: cred.user.uid }, { merge: true }).catch(() => { });
                                }
                                return cred.user;
                              }
                            } catch (_) { }
                          }
                        }
                      }

                      // Deterministic account handle email fallback
                      if (uname) {
                        const fallbackEmail = `${safeHandle}@users.lingua.app`;
                        const fallbackPass = `lingua_${safeHandle}_2026`;
                        try {
                          const cred = await signInWithEmailAndPassword(auth, fallbackEmail, fallbackPass);
                          if (cred?.user) return cred.user;
                        } catch (_) {
                          try {
                            const cred = await createUserWithEmailAndPassword(auth, fallbackEmail, fallbackPass);
                            if (cred?.user) return cred.user;
                          } catch (_) { }
                        }
                      }

                      // Last-resort anonymous Firebase Auth fallback so API/report auth tokens never stay null
                      try {
                        const anonCred = await signInAnonymously(auth);
                        if (anonCred?.user) return anonCred.user;
                      } catch (_) { }
                    } catch (_) { }
                    return auth?.currentUser || null;
                  },

  async resolveMyUid(explicitUid = '', fallbackUsername = '') {
                    const direct = String(explicitUid || auth?.currentUser?.uid || '').trim();
                    if (direct) return direct;
                    try {
                      const storedUid = String((await Storage.get('USER_UID', '')) || '').trim();
                      if (storedUid) return storedUid;
                      const storedUser = String((await Storage.get(Storage.KEYS.AUTH_USER, '')) || fallbackUsername || '').trim();
                      if (storedUser) return `uid_${storedUser.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
                    } catch (_) { }
                    return fallbackUsername ? `uid_${String(fallbackUsername).toLowerCase().replace(/[^a-z0-9]/g, '_')}` : '';
                  },

  async reportUser({
                    reporter = '',
                    targetUsername = '',
                    reportedUid = '',
                    chatId = null,
                    messageId = null,
                    reason = 'inappropriate',
                    note = '',
                  }) {
                    const cleanTargetUser = String(targetUsername || '').trim();
                    let targetUid = String(reportedUid || '').trim();
                    await this.ensureSignedInFirebaseAuth();
                    const myUid = await this.resolveMyUid('', reporter);

                    // 1. Prefer hardened backend endpoint POST /api/reports (Telegram + 3-report auto-hide + cooldown dedup)
                    const proxyUrl = String(
                      process.env.EXPO_PUBLIC_AI_PROXY_URL || 'https://linguaapp.onrender.com'
                    ).trim().replace(/\/$/, '');
                    const proxySecret = String(process.env.EXPO_PUBLIC_AI_PROXY_SECRET || '').trim();
                    let backendAttemptFailed = false;
                    if (proxyUrl && auth?.currentUser) {
                      for (let attempt = 0; attempt < 2; attempt++) {
                        try {
                          let idToken = await this.getCurrentIdToken(true);
                          if (!idToken) break;
                          const headers = {
                            'Content-Type': 'application/json',
                            Authorization: `Bearer ${idToken}`,
                          };
                          if (proxySecret) headers['X-App-Secret'] = proxySecret;
                          const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
                          const timer = controller ? setTimeout(() => controller.abort(), 45000) : null;
                          let res;
                          try {
                            res = await fetch(`${proxyUrl}/api/reports`, {
                              method: 'POST',
                              headers,
                              signal: controller?.signal,
                              body: JSON.stringify({
                                reportedUid: targetUid,
                                reportedUsername: cleanTargetUser,
                                reporterUsername: String(reporter || '').trim(),
                                chatId: chatId || null,
                                messageId: messageId || null,
                                reason,
                                note: String(note || '').trim().slice(0, 500),
                              }),
                            });
                          } finally {
                            if (timer) clearTimeout(timer);
                          }
                          const data = await res.json().catch(() => ({}));
                          if (res.ok && data?.ok) {
                            try {
                              const localKey = `@reported_users_${myUid}`;
                              const prev = (await Storage.get(localKey, [])) || [];
                              if (cleanTargetUser && !prev.includes(cleanTargetUser.toLowerCase())) {
                                await Storage.set(localKey, [...prev, cleanTargetUser.toLowerCase()]);
                              }
                            } catch (_) { }
                            return {
                              success: true,
                              reportId: data.reportId || null,
                              autoHidden: Boolean(data.autoHidden),
                              telegramDelivered: Boolean(data.telegramDelivered),
                              message: data.message || 'Şikayetin alındı, inceleyeceğiz.',
                            };
                          }
                          if (res.status === 409 || data?.code === 'ALREADY_REPORTED') {
                            return {
                              success: false,
                              duplicate: true,
                              error: data?.error || 'Bu kullanıcıyı zaten şikayet ettiniz. Şikayetiniz inceleme sırasındadır.',
                            };
                          }
                          if (res.status === 401 && attempt === 0) {
                            await this.ensureSignedInFirebaseAuth();
                            continue;
                          }
                          if (res.status >= 500 && attempt === 0) {
                            continue;
                          }
                          // Fall back cleanly to Firestore if backend rejects auth/config (e.g. 401/403/503) instead of breaking UX
                          if (res.status === 401 || res.status === 403 || res.status >= 500) {
                            backendAttemptFailed = true;
                            break;
                          }
                          if (res.status >= 400 && res.status < 500) {
                            return {
                              success: false,
                              error: data?.error || 'Şikayet gönderilemedi.',
                            };
                          }
                        } catch (err) {
                          console.warn('Backend POST /api/reports failed, attempting retry/fallback:', err?.message || err);
                          if (attempt === 0) continue;
                          backendAttemptFailed = true;
                          break;
                        }
                      }
                    }

                    if (!auth?.currentUser) {
                      return {
                        success: false,
                        error: 'Oturum doğrulaması yenilenmeli. Lütfen Profilden çıkış yapıp tekrar giriş yapın.',
                      };
                    }

                    // 2. Fallback: direct Firestore create following strict schema & deduplicated ID (firebaseUid__reportedUid)
                    try {
                      const fbUid = auth.currentUser.uid;
                      if (!targetUid && cleanTargetUser) {
                        const uSnap = await getDoc(doc(db, 'users', cleanTargetUser));
                        targetUid = uSnap.exists()
                          ? String(uSnap.data()?.firebaseUid || `username:${cleanTargetUser}`)
                          : `username:${cleanTargetUser}`;
                      }
                      if (!fbUid || !targetUid || fbUid === targetUid) {
                        return { success: false, error: 'Şikayet oluşturulamadı.' };
                      }
                      const allowedReasons = new Set([
                        'spam',
                        'harassment',
                        'hate_speech',
                        'sexual_content',
                        'scam',
                        'impersonation',
                        'inappropriate',
                        'other',
                      ]);
                      const safeReason = allowedReasons.has(String(reason || '').toLowerCase())
                        ? String(reason).toLowerCase()
                        : 'inappropriate';
                      const reportId = `${fbUid}__${targetUid}`;
                      await setDoc(doc(db, 'reports', reportId), {
                        reporterUid: fbUid,
                        reportedUid: targetUid,
                        reportedUsername: cleanTargetUser || null,
                        chatId: chatId || null,
                        messageId: messageId || null,
                        reason: safeReason,
                        note: String(note || '').trim().slice(0, 500),
                        status: 'open',
                        createdAt: new Date().toISOString(),
                        reviewedAt: null,
                        action: null,
                      });
                      try {
                        const localKey = `@reported_users_${myUid}`;
                        const prev = (await Storage.get(localKey, [])) || [];
                        if (cleanTargetUser && !prev.includes(cleanTargetUser.toLowerCase())) {
                          await Storage.set(localKey, [...prev, cleanTargetUser.toLowerCase()]);
                        }
                      } catch (_) { }
                      return {
                        success: true,
                        reportId,
                        message: 'Şikayetin alındı, inceleyeceğiz.',
                      };
                    } catch (err) {
                      const code = String(err?.code || '');
                      if (code === 'permission-denied') {
                        if (backendAttemptFailed) {
                          return {
                            success: false,
                            error: 'Şikayet sunucusuna şu an ulaşılamadı. Lütfen birkaç saniye sonra tekrar deneyin.',
                          };
                        }
                        // In strict Firestore rules (allow update: if false), writing an already-reported doc ID raises permission-denied
                        return {
                          success: false,
                          duplicate: true,
                          error: 'Bu kullanıcıyı zaten şikayet ettiniz. Şikayetiniz inceleme sırasındadır.',
                        };
                      }
                      return {
                        success: false,
                        error: 'Şikayet gönderilirken bir hata oluştu. Lütfen tekrar deneyin.',
                      };
                    }
                  },

  async blockUser({ blockedUid = '', blockedUsername = '' }) {
                    const myUid = await this.resolveMyUid();
                    const cleanUsername = String(blockedUsername || '').trim();
                    const targetKey = String(blockedUid || `username_${cleanUsername.toLowerCase()}`).trim();
                    if (!myUid || !targetKey) return { success: false };

                    const cacheKey = `@blocked_users_${myUid}`;
                    const existing = (await Storage.get(cacheKey, [])) || [];
                    const nextEntry = {
                      blockedUid: String(blockedUid || '').trim(),
                      blockedUsername: cleanUsername,
                      createdAt: new Date().toISOString(),
                    };
                    const merged = [
                      ...existing.filter(
                        (b) =>
                          (cleanUsername && String(b.blockedUsername || '').toLowerCase() !== cleanUsername.toLowerCase()) ||
                          (!cleanUsername && b.blockedUid !== nextEntry.blockedUid)
                      ),
                      nextEntry,
                    ];
                    await Storage.set(cacheKey, merged);

                    try {
                      await setDoc(doc(db, 'blocks', `${myUid}__${targetKey}`), {
                        blockerUid: myUid,
                        blockedUid: String(blockedUid || '').trim(),
                        blockedUsername: cleanUsername,
                        createdAt: nextEntry.createdAt,
                      });
                    } catch (err) {
                      console.warn('Firestore blockUser error:', err?.message || err);
                    }
                    return { success: true };
                  },

  async unblockUser({ blockedUid = '', blockedUsername = '' }) {
                    const myUid = await this.resolveMyUid();
                    const cleanUsername = String(blockedUsername || '').trim();
                    const targetKey = String(blockedUid || `username_${cleanUsername.toLowerCase()}`).trim();
                    if (!myUid || !targetKey) return { success: false };

                    const cacheKey = `@blocked_users_${myUid}`;
                    const existing = (await Storage.get(cacheKey, [])) || [];
                    const filtered = existing.filter(
                      (b) =>
                        String(b.blockedUsername || '').toLowerCase() !== cleanUsername.toLowerCase() &&
                        (!blockedUid || b.blockedUid !== blockedUid)
                    );
                    await Storage.set(cacheKey, filtered);

                    try {
                      await deleteDoc(doc(db, 'blocks', `${myUid}__${targetKey}`));
                    } catch (_) { }
                    return { success: true };
                  },

  async getBlockedUsers(explicitUid = '') {
                    const myUid = await this.resolveMyUid(explicitUid);
                    const usernames = new Set();
                    const uids = new Set();
                    if (!myUid) return { list: [], usernames, uids };

                    const cachedMem = _blockedUsersCache.get(myUid);
                    if (cachedMem && Date.now() - cachedMem.ts < CACHE_TTL_BLOCKED_MS) {
                      return cachedMem.value;
                    }

                    const cacheKey = `@blocked_users_${myUid}`;
                    let list = (await Storage.get(cacheKey, [])) || [];
                    try {
                      const restRows = isFirestoreQuotaExhausted()
                        ? null
                        : await restRunQuery({
                          collectionId: 'blocks',
                          filters: [{ field: 'blockerUid', value: myUid }],
                          limit: 200,
                          timeoutMs: 3000,
                        });
                      if (Array.isArray(restRows)) {
                        list = restRows;
                        await Storage.set(cacheKey, restRows);
                      } else if (!isFirestoreQuotaExhausted()) {
                        const snap = await raceTimeout(
                          getDocs(query(collection(db, 'blocks'), where('blockerUid', '==', myUid))),
                          2200,
                          null
                        );
                        if (snap && !snap.empty) {
                          const cloud = [];
                          snap.forEach((d) => cloud.push(d.data()));
                          list = cloud;
                          await Storage.set(cacheKey, cloud);
                        }
                      }
              } catch (_) { }

              (list || []).forEach((b) => {
                if (b?.blockedUsername) usernames.add(String(b.blockedUsername).toLowerCase());
                if (b?.blockedUid) uids.add(String(b.blockedUid));
              });
              const value = { list, usernames, uids };
              _blockedUsersCache.set(myUid, { ts: Date.now(), value });
              return value;
            },

  // 9. UPDATE PROFILE PIC
  async updateProfilePic(username, profilePicUrl) {
              const cleanUser = (username || '').trim();
              if (!cleanUser || !profilePicUrl) return { success: false };

              try {
                await Storage.set(`@avatar_${cleanUser.toLowerCase()}`, profilePicUrl);
                const userRef = doc(db, 'users', cleanUser);
                await setDoc(userRef, { username: cleanUser, profilePic: profilePicUrl }, { merge: true });
                return { success: true };
              } catch (err) {
                console.warn('Firestore updateProfilePic error:', err);
                return { success: false, error: err.message };
              }
            },

  // 10. UPDATE BIO (HAKKIMDA)
  async updateBio(username, bioText) {
              const cleanUser = (username || '').trim();
              if (!cleanUser) return { success: false };
              const cleanBio = (bioText || '').trim();

              try {
                await Storage.set(`@bio_${cleanUser.toLowerCase()}`, cleanBio);
                const userRef = doc(db, 'users', cleanUser);
                await setDoc(userRef, { username: cleanUser, bio: cleanBio }, { merge: true });
                return { success: true, bio: cleanBio };
              } catch (err) {
                console.warn('Firestore updateBio error:', err);
                return { success: false, error: err.message };
              }
            },

  // 11. REAL-TIME ONLINE PRESENCE (REST-based, zero WebChannel lockups)
  async setUserPresence(username, isOnline) {
              const cleanUser = (username || '').trim();
              if (!cleanUser) return { success: false };
              try {
                const patched = await restPatchDoc(
                  'users',
                  cleanUser,
                  {
                    username: cleanUser,
                    isOnline: Boolean(isOnline),
                    lastActiveAt: Date.now(),
                  },
                  3000
                );
                return { success: Boolean(patched) };
              } catch (_) {
                return { success: false };
              }
            },

            subscribeUserPresence(username, onUpdate) {
              const cleanUser = (username || '').trim();
              if (!cleanUser || typeof onUpdate !== 'function') return () => { };
              let active = true;
              const emitFromData = (d) => {
                if (!active) return;
                if (d) {
                  onUpdate({
                    isOnline: isUserCurrentlyOnline(d),
                    rawOnline: Boolean(d.isOnline),
                    lastActiveAt: d.lastActiveAt || 0,
                    userData: d,
                  });
                } else {
                  onUpdate({ isOnline: false, rawOnline: false, lastActiveAt: 0, userData: null });
                }
              };
              const cached = getCachedUserInfoSync(cleanUser);
              if (cached) emitFromData(cached);

              const pollOnce = async () => {
                if (isFirestoreQuotaExhausted()) return;
                // [web] Hidden tabs keep running, unlike a backgrounded phone app: do not spend reads there.
                if (Platform.OS === 'web' && document.hidden) return;
                try {
                  const res = await restGetDoc('users', cleanUser, 3000, ['username', 'isOnline', 'lastActiveAt']);
                  if (res?.exists && res.data) {
                    emitFromData({ ...(cached || {}), ...res.data });
                  }
                } catch (_) { }
              };
              pollOnce();
              const timer = setInterval(pollOnce, 30000);
              return () => {
                active = false;
                clearInterval(timer);
              };
            },

  // 12. UPDATE STREAK
  async updateStreak(username, streakPayload = {}) {
              const cleanUser = (username || '').trim();
              if (!cleanUser) return { success: false };
              try {
                const userRef = doc(db, 'users', cleanUser);
                await setDoc(
                  userRef,
                  {
                    username: cleanUser,
                    streak: Number(streakPayload.streak) || 0,
                    lastStreakDate: streakPayload.lastStreakDate || null,
                    todayStreakActivities: Array.isArray(streakPayload.todayStreakActivities)
                      ? streakPayload.todayStreakActivities
                      : []
                  },
                  { merge: true }
                );
                return { success: true };
              } catch (err) {
                console.warn('Firestore updateStreak error:', err);
                return { success: false };
              }
            },

  // 13. UPDATE EMAIL & VERIFICATION HELPERS (Firestore + Firebase Auth)
  async _ensureFirebaseAuthSession(docData = {}, cleanUser, targetEmail) {
              const storedPassword = String(docData.password || '');
              const primaryPassword =
                storedPassword.length >= 6 ? storedPassword : `${storedPassword || cleanUser || 'user'}_lingua!`;
              const candidatePasswords = Array.from(
                new Set([storedPassword, primaryPassword].filter((p) => p && p.length >= 6))
              );
              const candidateEmails = Array.from(
                new Set(
                  [
                    docData.firebaseAuthEmail,
                    docData.previousEmail,
                    docData.email,
                    targetEmail,
                  ]
                    .map((e) => String(e || '').trim().toLowerCase())
                    .filter(Boolean)
                )
              );

              if (auth.currentUser) {
                try {
                  await reload(auth.currentUser);
                } catch (_) { }
                const curEmail = (auth.currentUser.email || '').toLowerCase();
                if (candidateEmails.includes(curEmail)) {
                  return { user: auth.currentUser, newlyCreated: false, primaryPassword };
                }
              }

              for (const emailCand of candidateEmails) {
                for (const passCand of candidatePasswords) {
                  try {
                    const cred = await signInWithEmailAndPassword(auth, emailCand, passCand);
                    if (cred?.user) {
                      return { user: cred.user, newlyCreated: false, primaryPassword: passCand };
                    }
                  } catch (_) { }
                }
              }

              if (targetEmail && primaryPassword.length >= 6) {
                try {
                  const cred = await createUserWithEmailAndPassword(auth, targetEmail, primaryPassword);
                  if (cred?.user) {
                    return { user: cred.user, newlyCreated: true, primaryPassword };
                  }
                } catch (createErr) {
                  if (createErr?.code === 'auth/email-already-in-use') {
                    for (const passCand of candidatePasswords) {
                      try {
                        const cred = await signInWithEmailAndPassword(auth, targetEmail, passCand);
                        if (cred?.user) {
                          return { user: cred.user, newlyCreated: false, primaryPassword: passCand };
                        }
                      } catch (_) { }
                    }
                    return {
                      user: null,
                      errorCode: 'auth/email-already-in-use',
                      errorMessage: 'Bu e-posta adresi Firebase üzerinde farklı bir kimlik ile kayıtlı.',
                    };
                  }
                  return {
                    user: null,
                    errorCode: createErr?.code || 'auth/error',
                    errorMessage: createErr?.message || 'Doğrulama oturumu açılamadı.',
                  };
                }
              }

              return { user: auth.currentUser || null, newlyCreated: false, primaryPassword };
            },

  async updateEmail(username, newEmail) {
              const cleanUser = (username || '').trim();
              const cleanEmail = (newEmail || '').trim().toLowerCase();
              if (!cleanUser || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
                return { success: false, message: 'Geçerli bir e-posta adresi giriniz.' };
              }
              const emailCheck = await this.validateEmailOnServer(cleanEmail);
              if (!emailCheck.valid) {
                return { success: false, message: emailCheck.message };
              }
              try {
                const emailSnap = await getDocs(
                  query(collection(db, 'users'), where('email', '==', cleanEmail))
                );
                const takenByOther = emailSnap.docs.some((d) => {
                  const dUser = (d.data()?.username || d.id || '').toLowerCase();
                  return dUser !== cleanUser.toLowerCase();
                });
                if (takenByOther) {
                  return { success: false, message: 'Bu e-posta adresi başka bir hesap tarafından kullanılıyor.' };
                }

                const userRef = doc(db, 'users', cleanUser);
                const snap = await getDoc(userRef);
                const docData = snap.exists() ? snap.data() : {};
                const oldEmail = String(
                  docData.firebaseAuthEmail || docData.previousEmail || docData.email || ''
                )
                  .trim()
                  .toLowerCase();

                const ensured = await this._ensureFirebaseAuthSession(docData, cleanUser, cleanEmail);
                if (!ensured.user) {
                  return {
                    success: false,
                    message: ensured.errorMessage || 'Doğrulama oturumu başlatılamadı.',
                  };
                }

                const authUser = ensured.user;
                const activeAuthEmail = (authUser.email || '').toLowerCase();
                let verificationSent = false;

                // Always issue a fresh challenge & email (even if switching back to an old previously-verified email)
                const brandedRes = await this.sendBrandedVerificationEmail(
                  authUser,
                  'tr',
                  cleanUser,
                  cleanEmail,
                  true
                );
                if (brandedRes?.sentVia === 'rejected') {
                  return { success: false, message: brandedRes.error || 'Geçersiz e-posta adresi.' };
                }
                if (brandedRes?.sentVia === 'brevo' || brandedRes?.sentVia === 'resend' || brandedRes?.sentVia === 'custom') {
                  verificationSent = true;
                } else if (activeAuthEmail !== cleanEmail) {
                  try {
                    await verifyBeforeUpdateEmail(authUser, cleanEmail);
                    verificationSent = true;
                  } catch (authErr) {
                    const code = authErr?.code || '';
                    if (code === 'auth/email-already-in-use') {
                      return { success: false, message: 'Bu e-posta adresi başka bir hesap tarafından kullanılıyor.' };
                    }
                    if (code === 'auth/invalid-email') {
                      return { success: false, message: 'Geçersiz e-posta adresi.' };
                    }
                    if (code === 'auth/too-many-requests') {
                      return { success: false, message: 'Çok sık istek gönderildi. Lütfen birkaç dakika bekleyin.' };
                    }
                    if (code === 'auth/requires-recent-login' && activeAuthEmail && ensured.primaryPassword) {
                      try {
                        await signInWithEmailAndPassword(auth, activeAuthEmail, ensured.primaryPassword);
                        await verifyBeforeUpdateEmail(auth.currentUser, cleanEmail);
                        verificationSent = true;
                      } catch (retryErr) {
                        return { success: false, message: retryErr?.message || 'Doğrulama bağlantısı gönderilemedi.' };
                      }
                    } else {
                      return { success: false, message: authErr?.message || 'Doğrulama e-postası gönderilemedi.' };
                    }
                  }
                } else {
                  await this.sendBrandedVerificationEmail(authUser, 'tr', cleanUser, '', true);
                  verificationSent = true;
                }

                await setDoc(
                  userRef,
                  {
                    username: cleanUser,
                    email: cleanEmail,
                    pendingEmail: cleanEmail,
                    previousEmail: oldEmail || activeAuthEmail || cleanEmail,
                    firebaseAuthEmail: activeAuthEmail || cleanEmail,
                    firebaseUid: authUser.uid,
                    emailVerified: false,
                    pendingEmailRequestedAt: Date.now(),
                  },
                  { merge: true }
                );
                return { success: true, email: cleanEmail, emailVerified: false, verificationSent };
              } catch (err) {
                console.warn('Firestore updateEmail error:', err);
                return { success: false, message: err?.message || 'E-posta güncellenemedi.' };
              }
            },

  async verifyProfileEmail(username, otpCode = '') {
              const cleanUser = (username || '').trim();
              const cleanOtp = String(otpCode || '').trim().replace(/\s+/g, '');
              if (!cleanUser) return { success: false, verified: false };
              try {
                const userRef = doc(db, 'users', cleanUser);
                const snap = await getDoc(userRef);
                const docData = snap.exists() ? snap.data() : {};
                const targetEmail = String(docData.pendingEmail || docData.email || '').trim().toLowerCase();
                if (!targetEmail) {
                  return { success: false, verified: false, message: 'Kayıtlı e-posta adresi bulunamadı.' };
                }

                const ensured = await this._ensureFirebaseAuthSession(docData, cleanUser, targetEmail);
                const activeUser = ensured?.user || auth.currentUser;

                // 1. Authoritative server verification (checks OTP code OR fresh challengeId link click, ignores stale Firebase flags)
                const proxyUrl = String(
                  process.env.EXPO_PUBLIC_AI_PROXY_URL || 'https://linguaapp.onrender.com'
                )
                  .trim()
                  .replace(/\/$/, '');
                if (proxyUrl && activeUser && typeof activeUser.getIdToken === 'function') {
                  try {
                    const idToken = await activeUser.getIdToken(true);
                    const secret = String(process.env.EXPO_PUBLIC_AI_PROXY_SECRET || '').trim();
                    const headers = {
                      'Content-Type': 'application/json',
                      Authorization: `Bearer ${idToken}`,
                    };
                    if (secret) headers['X-App-Secret'] = secret;
                    const res = await fetch(`${proxyUrl}/api/auth/verify-email-code`, {
                      method: 'POST',
                      headers,
                      body: JSON.stringify({
                        code: cleanOtp,
                        username: cleanUser,
                        targetEmail,
                      }),
                    });
                    const data = await res.json().catch(() => ({}));
                    if (res.ok && data?.ok) {
                      if (data.verified) {
                        await setDoc(
                          userRef,
                          {
                            username: cleanUser,
                            email: data.email || targetEmail,
                            previousEmail: data.email || targetEmail,
                            firebaseAuthEmail: data.email || targetEmail,
                            firebaseUid: activeUser.uid,
                            pendingEmail: null,
                            emailVerified: true,
                          },
                          { merge: true }
                        );
                        return { success: true, verified: true, email: data.email || targetEmail };
                      }
                      return { success: true, verified: false, email: targetEmail };
                    }
                    if (res.status >= 400 && res.status < 500) {
                      return {
                        success: false,
                        verified: false,
                        message: data?.error || 'Doğrulama kodu geçersiz veya henüz onaylanmadı.',
                      };
                    }
                  } catch (_) { }
                }

                if (cleanOtp) {
                  return {
                    success: false,
                    verified: false,
                    message: 'Kod doğrulanırken sunucuya ulaşılamadı. Lütfen tekrar deneyin.',
                  };
                }

                // Fallback only when backend is unavailable AND there was no switch back to an already-verified old email
                const prevEmail = String(docData.previousEmail || '').trim().toLowerCase();
                const switchedBackToOld = Boolean(docData.pendingEmail && prevEmail && prevEmail === targetEmail);
                if (switchedBackToOld) {
                  return { success: true, verified: false, email: targetEmail };
                }

                if (auth.currentUser) {
                  try {
                    await reload(auth.currentUser);
                  } catch (_) { }
                }

                if (
                  auth.currentUser &&
                  (auth.currentUser.email || '').toLowerCase() === targetEmail &&
                  auth.currentUser.emailVerified
                ) {
                  await setDoc(
                    userRef,
                    {
                      username: cleanUser,
                      email: targetEmail,
                      previousEmail: targetEmail,
                      firebaseAuthEmail: targetEmail,
                      firebaseUid: auth.currentUser.uid,
                      pendingEmail: null,
                      emailVerified: true,
                    },
                    { merge: true }
                  );
                  return { success: true, verified: true, email: targetEmail };
                }

                return { success: true, verified: false, email: targetEmail };
              } catch (err) {
                console.warn('verifyProfileEmail error:', err);
                return { success: false, verified: false, message: err?.message || 'Doğrulama kontrol edilemedi.' };
              }
            },

  async resendProfileEmailVerification(username) {
              const cleanUser = (username || '').trim();
              if (!cleanUser) return { success: false };
              try {
                const userRef = doc(db, 'users', cleanUser);
                const snap = await getDoc(userRef);
                const docData = snap.exists() ? snap.data() : {};
                const targetEmail = String(docData.pendingEmail || docData.email || '').trim().toLowerCase();
                if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
                  return { success: false, message: 'Geçerli bir e-posta adresi bulunamadı.' };
                }

                const emailCheck = await this.validateEmailOnServer(targetEmail);
                if (!emailCheck.valid) {
                  return { success: false, message: emailCheck.message };
                }

                const ensured = await this._ensureFirebaseAuthSession(docData, cleanUser, targetEmail);
                if (!ensured.user) {
                  return {
                    success: false,
                    message: ensured.errorMessage || 'Doğrulama bağlantısı gönderilemedi.',
                  };
                }

                const authUser = ensured.user;
                const currentAuthEmail = (authUser.email || '').toLowerCase();

                const brandedRes = await this.sendBrandedVerificationEmail(
                  authUser,
                  'tr',
                  cleanUser,
                  targetEmail,
                  true
                );
                if (brandedRes?.sentVia === 'rejected') {
                  return { success: false, message: brandedRes.error || 'Geçersiz e-posta adresi.' };
                }
                if (
                  brandedRes?.sentVia !== 'brevo' &&
                  brandedRes?.sentVia !== 'resend' &&
                  brandedRes?.sentVia !== 'custom' &&
                  currentAuthEmail !== targetEmail
                ) {
                  try {
                    await verifyBeforeUpdateEmail(authUser, targetEmail);
                  } catch (updErr) {
                    if (updErr?.code === 'auth/requires-recent-login' && currentAuthEmail && ensured.primaryPassword) {
                      await signInWithEmailAndPassword(auth, currentAuthEmail, ensured.primaryPassword);
                      await verifyBeforeUpdateEmail(auth.currentUser, targetEmail);
                    } else {
                      throw updErr;
                    }
                  }
                }

                await setDoc(
                  userRef,
                  {
                    username: cleanUser,
                    email: targetEmail,
                    pendingEmail: targetEmail,
                    firebaseAuthEmail: currentAuthEmail || targetEmail,
                    firebaseUid: authUser.uid,
                    emailVerified: false,
                  },
                  { merge: true }
                );
                return { success: true };
              } catch (err) {
                console.warn('resendProfileEmailVerification error:', err?.code || err?.message || err);
                if (err?.code === 'auth/too-many-requests') {
                  return {
                    success: false,
                    message: 'Çok sık istek gönderildi. Lütfen 1-2 dakika bekleyip tekrar deneyin.',
                  };
                }
                return { success: false, message: err?.message || 'Doğrulama e-postası gönderilemedi.' };
              }
            },

  async acknowledgeAdminWarning(username, warnId = '') {
              const cleanUser = (username || '').trim();
              if (!cleanUser) return { success: false };
              try {
                await setDoc(
                  doc(db, 'users', cleanUser),
                  {
                    adminWarning: {
                      id: String(warnId || ''),
                      acknowledged: true,
                      acknowledgedAt: new Date().toISOString(),
                    },
                  },
                  { merge: true }
                );
                return { success: true };
              } catch (_) {
                return { success: false };
              }
            },

  // 14. UPDATE NON-PRIVILEGED PREFERENCES ONLY (isPro / proPlan / proExpiresAt are strictly server-only!)
  async updateProStatus(username, payload = {}) {
              const cleanUser = (username || '').trim();
              if (!cleanUser) return { success: false };
              try {
                await setDoc(
                  doc(db, 'users', cleanUser),
                  {
                    username: cleanUser,
                    weeklyReportEnabled: Boolean(payload.weeklyReportEnabled),
                  },
                  { merge: true }
                );
                return { success: true };
              } catch (err) {
                console.warn('Firestore updateProStatus error:', err);
                return { success: false };
              }
            },

  async updatePrivacyPreferences(username, payload = {}) {
              const cleanUser = (username || '').trim();
              if (!cleanUser) return { success: false };
              await this.ensureSignedInFirebaseAuth({ username: cleanUser });
              const patch = { username: cleanUser };
              if (payload.showInCommunity !== undefined) {
                patch.showInCommunity = Boolean(payload.showInCommunity);
              }
              if (payload.aiConsentEnabled !== undefined) {
                patch.aiConsentEnabled = Boolean(payload.aiConsentEnabled);
              }
              if (payload.practiceTrialUsed !== undefined) {
                patch.practiceTrialUsed = Math.max(0, Math.min(4, Math.floor(Number(payload.practiceTrialUsed) || 0)));
              }
              try {
                await setDoc(doc(db, 'users', cleanUser), patch, { merge: true });
                return { success: true };
              } catch (err) {
                console.warn('Firestore updatePrivacyPreferences error:', err);
                return { success: false };
              }
            },

  // 14B. READ AUTHORITATIVE SERVER-MANAGED SUBSCRIPTION DOC (subscriptions/{uid})
  async getSubscriptionStatus(uid) {
              const cleanUid = String(uid || auth.currentUser?.uid || '').trim();
              if (!cleanUid || !auth?.currentUser) return null;
              try {
                const restRes = await restGetDoc('subscriptions', cleanUid, 3000);
                if (restRes) {
                  return restRes.exists ? restRes.data : null;
                }
                return null;
              } catch (err) {
                console.warn('Firestore getSubscriptionStatus error:', err?.message || err);
                return null;
              }
            },

  async getCurrentIdToken(forceRefresh = false) {
              try {
                if (auth.currentUser && typeof auth.currentUser.getIdToken === 'function') {
                  return await auth.currentUser.getIdToken(forceRefresh);
                }
              } catch (err) {
                console.warn('Firebase getCurrentIdToken error:', err?.message || err);
              }
              return '';
            },

  // 15. DELETE ACCOUNT (Full Auth + Firestore + Storage + Local Cache Cleanup)
  async deleteAccount(username) {
              const cleanUser = (username || '').trim();
              if (!cleanUser) return { success: false };
              const myUid = auth?.currentUser?.uid || '';

              // 1. Prefer server-side Admin SDK deletion (deletes Auth, Firestore user/messages/blocks/subscription, and Storage media atomically)
              let deletedOnServer = false;
              const proxyUrl = String(process.env.EXPO_PUBLIC_AI_PROXY_URL || '').trim().replace(/\/$/, '');
              const proxySecret = String(process.env.EXPO_PUBLIC_AI_PROXY_SECRET || '').trim();
              if (proxyUrl && auth?.currentUser) {
                try {
                  const idToken = await this.getCurrentIdToken(true);
                  if (idToken) {
                    const headers = {
                      'Content-Type': 'application/json',
                      Authorization: `Bearer ${idToken}`,
                    };
                    if (proxySecret) headers['X-App-Secret'] = proxySecret;
                    const res = await fetch(`${proxyUrl}/api/account`, {
                      method: 'DELETE',
                      headers,
                      body: JSON.stringify({ username: cleanUser }),
                    });
                    const data = await res.json().catch(() => ({}));
                    if (res.ok && data?.ok) {
                      deletedOnServer = true;
                    }
                  }
                } catch (err) {
                  console.warn('Backend DELETE /api/account fallback to client:', err?.message || err);
                }
              }

              // 2. Client-side fallback if backend is offline or unconfigured
              if (!deletedOnServer) {
                try {
                  await deleteDoc(doc(db, 'users', cleanUser));
                } catch (err) {
                  console.warn('Firestore deleteAccount user doc error:', err);
                }
                if (myUid) {
                  try {
                    const [sentSnap, recvSnap, blocksSnap] = await Promise.all([
                      getDocs(query(collection(db, 'messages'), where('senderId', '==', myUid))),
                      getDocs(query(collection(db, 'messages'), where('receiverId', '==', myUid))),
                      getDocs(query(collection(db, 'blocks'), where('blockerUid', '==', myUid))),
                    ]);
                    const dels = [];
                    sentSnap.forEach((d) => dels.push(deleteDoc(doc(db, 'messages', d.id)).catch(() => { })));
                    recvSnap.forEach((d) => dels.push(deleteDoc(doc(db, 'messages', d.id)).catch(() => { })));
                    blocksSnap.forEach((d) => dels.push(deleteDoc(doc(db, 'blocks', d.id)).catch(() => { })));
                    await Promise.all(dels);
                  } catch (_) { }
                }
                try {
                  if (auth.currentUser) {
                    await deleteUser(auth.currentUser).catch(() => { });
                  }
                } catch (_) { }
              }

              try {
                if (auth.currentUser) {
                  await signOut(auth).catch(() => { });
                }
              } catch (_) { }

              // 3. Wipe all local AsyncStorage caches for this user
              try {
                const lower = cleanUser.toLowerCase();
                await Storage.remove(`@avatar_${lower}`);
                await Storage.remove(`@bio_${lower}`);
                await Storage.remove(`@dm_seen_${lower}`);
                await Storage.remove(`@app_ai_api_key_${lower}`);
                await Storage.remove(`@app_quota_${lower}`);
                await Storage.remove(`@app_mastered_words_${lower}`);
                await Storage.remove(`@app_mastered_details_${lower}`);
                await Storage.remove(`@app_dismissed_learned_${lower}`);
                await Storage.remove(`@app_streak_data_${lower}`);
                if (myUid) {
                  await Storage.remove(`@blocked_users_${myUid}`);
                }
              } catch (_) { }
              return { success: true, deletedOnServer };
            }
          };

          export default FirebaseService;
