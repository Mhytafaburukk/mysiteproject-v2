// [web] Sign-in for the public site. The mobile flow falls back to a local session when
// Firebase rejects the password or is unreachable; in a browser that would let anyone
// open any username, so here a session exists only after Firebase accepts the password.
import {
  deleteUser,
  reload,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { doc, setDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import FirebaseService from './firebaseService';
import Storage from './storage';
import { isFirestoreQuotaExhausted, restGetDoc, restRunQuery } from './firestoreRest';

const MSG = {
  missing: 'Kullanıcı adı ve şifre giriniz.',
  wrong: 'Kullanıcı adı/e-posta veya şifre hatalı.',
  network: 'Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.',
  busy: 'Sunucu şu anda yoğun. Lütfen e-posta adresinizle giriş yapmayı deneyin veya daha sonra tekrar deneyin.',
  tooMany: 'Çok fazla deneme yapıldı. Lütfen biraz sonra tekrar deneyin.',
  noProfile: 'Hesabınız doğrulandı ancak profiliniz şu anda yüklenemedi. Lütfen biraz sonra tekrar deneyin.',
};

const fail = (message) => ({ success: false, message });

// Short legacy passwords are stored in Firebase in this padded form by the mobile app.
const firebasePassword = (raw) => (raw.length >= 6 ? raw : `lingua_${raw}_auth`);

async function queryUser(field, value) {
  const rows = await restRunQuery({ collectionId: 'users', filters: [{ field, value }], limit: 1, timeoutMs: 5000 });
  if (!Array.isArray(rows)) return null;
  return rows[0] ? { ...rows[0], username: rows[0].username || rows[0].id } : undefined;
}

// undefined: no such user, null: could not be read
async function readByUsername(name) {
  const res = await restGetDoc('users', name, 5000);
  if (res?.exists) return { ...res.data, username: res.data.username || name };
  return res === null ? null : undefined; // the document id is the username
}

async function findByUsername(name) {
  const direct = await readByUsername(name);
  if (direct !== null || auth.currentUser || isFirestoreQuotaExhausted()) return direct;
  // Rules allow profile reads to signed-in users only: borrow a throwaway identity.
  let guest = null;
  try {
    guest = (await signInAnonymously(auth)).user;
    return await readByUsername(name);
  } catch (_) {
    return null;
  } finally {
    if (guest) await deleteUser(guest).catch(() => signOut(auth).catch(() => {}));
  }
}

async function findSignedInProfile(user, email) {
  const byUid = await queryUser('firebaseUid', user.uid);
  if (byUid) return byUid;
  const byEmail = await queryUser('email', email);
  if (byEmail) return byEmail;
  // Firestore quota exhausted: the Render RAM cache still knows uid -> username.
  const cached = await FirebaseService.getAllUsers().catch(() => []);
  return (cached || []).find((u) => u?.firebaseUid && u.firebaseUid === user.uid) || null;
}

async function signIn(emails, password) {
  let lastCode = 'auth/invalid-credential';
  for (const email of emails) {
    try {
      return { user: (await signInWithEmailAndPassword(auth, email, firebasePassword(password))).user };
    } catch (err) {
      lastCode = String(err?.code || 'auth/network-request-failed');
      if (lastCode === 'auth/network-request-failed' || lastCode === 'auth/too-many-requests') break;
    }
  }
  return { code: lastCode };
}

function messageFor(code) {
  if (code === 'auth/network-request-failed') return MSG.network;
  if (code === 'auth/too-many-requests') return MSG.tooMany;
  return MSG.wrong;
}

export async function webLogin(identifier, password) {
  const input = String(identifier || '').trim();
  const pass = String(password || '');
  if (!input || !pass) return fail(MSG.missing);

  try {
    await auth.authStateReady();
    if (auth.currentUser) await signOut(auth);

    let profile = null;
    let user = null;
    if (input.includes('@')) {
      const email = input.toLowerCase();
      const res = await signIn([email], pass);
      if (!res.user) return fail(messageFor(res.code));
      user = res.user;
      profile = await findSignedInProfile(user, email);
      if (!profile?.username) {
        await signOut(auth).catch(() => {});
        return fail(MSG.noProfile);
      }
    } else {
      profile = await findByUsername(input);
      if (profile === undefined) return fail(MSG.wrong);
      if (profile === null) return fail(isFirestoreQuotaExhausted() ? MSG.busy : MSG.network);
      const emails = [profile.email, profile.firebaseAuthEmail]
        .map((e) => String(e || '').trim().toLowerCase())
        .filter((e, i, all) => e && all.indexOf(e) === i);
      const res = emails.length ? await signIn(emails, pass) : { code: 'auth/invalid-credential' };
      user = res.user || null;
      if (!user && profile.password && profile.password === pass) {
        // Legacy account whose Firebase identity is created on first sign-in.
        user = await FirebaseService.ensureSignedInFirebaseAuth(profile, pass);
        if (user?.isAnonymous) {
          await signOut(auth).catch(() => {});
          user = null;
        }
      }
      if (!user) return fail(messageFor(res.code));
    }

    const { password: _legacyPassword, ...data } = profile;
    const username = data.username;
    if (data.email && data.emailVerified === false) {
      await reload(user).catch(() => {});
      if (!user.emailVerified) {
        return {
          success: false,
          needsVerification: true,
          username,
          email: data.email,
          message: 'Lütfen önce e-posta adresinizi doğrulayın.',
        };
      }
      data.emailVerified = true;
      await user.getIdToken(true).catch(() => {}); // rules check the verified claim
      setDoc(doc(db, 'users', username), { username, emailVerified: true }, { merge: true }).catch(() => {});
    }

    const uid = data.uid || `uid_${username.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
    await Storage.set(Storage.KEYS.AUTH_USER, username);
    await Storage.set('USER_UID', uid);
    return { success: true, username, uid, user: data };
  } catch (err) {
    console.warn('Web login error:', err?.code || err?.message || err);
    return fail(MSG.network);
  }
}

/** True when the browser still holds a real Firebase session for the saved profile. */
export async function hasWebSession() {
  await auth.authStateReady();
  return Boolean(auth.currentUser && !auth.currentUser.isAnonymous);
}

/** Decrypted chats and the personal AI key must not outlive the session on shared computers. */
export async function clearWebPrivateData(username) {
  const keyName = Storage.getGroqKeyStorageName(username);
  const keys = (await AsyncStorage.getAllKeys()).filter(
    (k) => k.startsWith(Storage.KEYS.CHAT_CACHE) || k.startsWith('CONVLIST_') || k === keyName
  );
  await AsyncStorage.multiRemove(keys);
}
