// [web] Sign-in for the public site. The mobile flow falls back to a local session when
// Firebase rejects the password or is unreachable; in a browser that would let anyone
// open any username, so here a session exists only after Firebase accepts the password.
import { signInWithEmailAndPassword, signOut } from 'firebase/auth';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { auth } from './firebase';
import { getMyEmail, loginEmail } from './accountApi';
import FirebaseService from './firebaseService';
import Storage from './storage';
import { restRunQuery } from './firestoreRest';

const MSG = {
  missing: 'Kullanıcı adı ve şifre giriniz.',
  wrong: 'Kullanıcı adı/e-posta veya şifre hatalı.',
  network: 'Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.',
  tooMany: 'Çok fazla deneme yapıldı. Lütfen biraz sonra tekrar deneyin.',
  noProfile: 'Hesabınız doğrulandı ancak profiliniz şu anda yüklenemedi. Lütfen biraz sonra tekrar deneyin.',
};

const fail = (message) => ({ success: false, message });

// Short legacy passwords are stored in Firebase in this padded form by the mobile app.
const firebasePassword = (raw) => (raw.length >= 6 ? raw : `lingua_${raw}_auth`);

async function findSignedInProfile(user) {
  const rows = await restRunQuery({ collectionId: 'users', filters: [{ field: 'firebaseUid', value: user.uid }], limit: 1, timeoutMs: 5000 });
  if (Array.isArray(rows) && rows[0]) return { ...rows[0], username: rows[0].username || rows[0].id };
  // Firestore quota exhausted: the server's list still knows uid -> username.
  const cached = await FirebaseService.getAllUsers().catch(() => []);
  return (cached || []).find((u) => u?.firebaseUid && u.firebaseUid === user.uid) || null;
}

async function signIn(email, password) {
  try {
    return { user: (await signInWithEmailAndPassword(auth, email, firebasePassword(password))).user };
  } catch (err) {
    return { code: String(err?.code || 'auth/network-request-failed') };
  }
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

    let email = input.toLowerCase();
    if (!input.includes('@')) {
      // Profiles contain no e-mail; the server gives it out only for the right password.
      const found = await loginEmail(input, pass);
      if (!found.success) return fail(found.message);
      email = found.email;
    }
    const { user, code } = await signIn(email, pass);
    if (!user) return fail(messageFor(code));
    if (!user.emailVerified) {
      return { success: false, needsVerification: true, email: user.email, message: 'Lütfen önce e-posta adresinizi doğrulayın.' };
    }
    const profile = await findSignedInProfile(user);
    if (!profile?.username) {
      await signOut(auth).catch(() => {});
      return fail(MSG.noProfile);
    }
    await Storage.remove('@lingua_fb_cred_v1'); // older versions kept the password here
    const { username } = profile;
    const data = { ...profile, ...(await getMyEmail()) };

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
