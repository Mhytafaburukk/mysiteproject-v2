// [web] Sign-up, e-mail verification and username sign-in, all done by our own server.
import { signInWithCustomToken } from 'firebase/auth';
import { auth } from './firebase';
import { restGetDoc } from './firestoreRest';

const SERVER = String(process.env.EXPO_PUBLIC_AI_PROXY_URL || 'https://linguaweb.onrender.com').trim().replace(/\/$/, '');
const TIMEOUT_MS = 70000; // the server may have to wake up first

/** Resolves to { success, message, code, ...answer }; never throws. */
async function call(path, body, { session = false, method = 'POST' } = {}) {
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (session) {
      await auth.authStateReady();
      if (!auth.currentUser) return { success: false, code: 'NO_SESSION', message: 'Oturumunuz kapanmış. Lütfen tekrar giriş yapın.' };
      headers.Authorization = `Bearer ${await auth.currentUser.getIdToken()}`;
    }
    const res = await fetch(`${SERVER}/api${path}`, { method, headers, body: JSON.stringify(body || {}), signal: AbortSignal.timeout(TIMEOUT_MS) });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) return { ...data, success: true };
    return { ...data, success: false, code: data.code || `HTTP_${res.status}`, message: data.error || `Sunucu yanıt vermedi. Lütfen tekrar deneyin. (Hata kodu: HTTP_${res.status})` };
  } catch (_) {
    return { success: false, code: 'NETWORK', message: 'Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin. (Hata kodu: NETWORK)' };
  }
}

export const startSignup = (email, lang) => call('/signup/start', { email, lang });
export const verifySignup = ({ challengeId, code, token }) => call('/signup/verify', { challengeId, code, token });
export const completeSignup = (details) => call('/signup/complete', details);

export const loginEmail = (username, password) => call('/auth/login-email', { username, password });

export const sendVerification = (targetEmail, lang) => call('/auth/send-verification', { targetEmail, lang }, { session: true });
export const verifyAccountLink = ({ challengeId, token }) => call('/auth/verify-link', { challengeId, token });
export const deleteMyAccount = () => call('/account', {}, { session: true, method: 'DELETE' });

/** With a code: checks it. Without: asks whether the link has been used. */
export async function verifyAccountCode(code = '') {
  const res = await call('/auth/verify-email-code', { code }, { session: true });
  const { sessionToken, ...answer } = res;
  const verified = Boolean(res.success && res.verified);
  if (verified) {
    // Changing the address ends all Firebase sessions; after a code the server renews this one.
    if (sessionToken) await signInWithCustomToken(auth, sessionToken).catch(() => {});
    // The token must say "verified" before Firestore and the AI routes accept it.
    await auth.currentUser?.reload().catch(() => {});
    await auth.currentUser?.getIdToken(true).catch(() => {});
  }
  return { ...answer, verified, sessionEnded: verified && !auth.currentUser };
}

/** The signed-in person's own address. Profiles, which others can read, do not contain it. */
export async function getMyEmail() {
  await auth.authStateReady();
  const me = auth.currentUser;
  if (!me) return null;
  const res = await restGetDoc('users_private', me.uid, 4000);
  const pending = res?.exists ? res.data.pendingEmail : '';
  return { email: pending || me.email || '', emailVerified: !pending && me.emailVerified };
}
