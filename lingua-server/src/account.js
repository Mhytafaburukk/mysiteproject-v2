// Existing accounts: sign-in by username, e-mail verification and change, deletion.
const express = require('express');
const logger = require('./logger');
const { ApiError, clientIp, nameKey, route, text } = require('./http');

const MINUTE = 60_000;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// Short passwords of old accounts are stored in Firebase in this padded form.
const firebasePassword = (raw) => (raw.length >= 6 ? raw : `lingua_${raw}_auth`);

function createAccountRouter({ db, adminAuth, config, challenges, limits, validateEmail, auth, billing, profiles, fetchImpl, now }) {
  const router = express.Router();
  const privateRef = (uid) => db.collection('users_private').doc(uid);

  async function uidOf(username) {
    if (username.includes('/') || !nameKey(username) || /^__.*__$/.test(username)) return null;
    const reserved = await db.collection('usernames').doc(nameKey(username)).get();
    if (reserved.exists && reserved.data().state === 'active') return reserved.data().uid;
    const profile = await db.collection('users').doc(username).get();
    return profile.exists ? profile.data().firebaseUid || null : null;
  }

  // Profiles hold no e-mail, so a username is turned into one here, but only for the right password.
  router.post('/auth/login-email', route(async (req, res) => {
    const username = text(req.body?.username, 60);
    const password = typeof req.body?.password === 'string' ? req.body.password.slice(0, 200) : '';
    const wrong = new ApiError(401, 'WRONG_LOGIN', 'Kullanıcı adı/e-posta veya şifre hatalı.');
    if (!username || !password) throw wrong;
    await limits.require('login-ip', clientIp(req), { max: 60, windowMs: 15 * MINUTE });
    await limits.require('login-name', nameKey(username), { max: 10, windowMs: 15 * MINUTE }, 'Çok fazla deneme yapıldı. 15 dakika sonra tekrar deneyin veya e-posta adresinizle giriş yapın.');
    const uid = await uidOf(username);
    const email = uid ? (await adminAuth.getUser(uid).catch(() => null))?.email : '';
    if (!email) throw wrong;
    let reply;
    try {
      reply = await fetchImpl(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(config.firebaseWebApiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: firebasePassword(password), returnSecureToken: true }),
        signal: AbortSignal.timeout(10000),
      });
    } catch {
      throw new ApiError(503, 'LOGIN_UNAVAILABLE', 'Giriş servisine ulaşılamadı. Lütfen tekrar deneyin veya e-posta adresinizle giriş yapın.');
    }
    if (!reply.ok) {
      const reason = String((await reply.json().catch(() => ({})))?.error?.message || '').split(/\s/)[0];
      if (/^(INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND|USER_DISABLED)$/.test(reason)) throw wrong;
      logger.warn('login_check_failed', { status: reply.status, reason });
      throw new ApiError(503, 'LOGIN_UNAVAILABLE', 'Giriş şu anda yapılamıyor. Lütfen e-posta adresinizle giriş yapmayı deneyin.');
    }
    await limits.clear('login-name', nameKey(username)).catch(() => {});
    res.json({ ok: true, email });
  }));

  // Sends a code to the caller's own address, or to a new one. Any username in the request is ignored:
  // the account and its name come from the session.
  router.post('/auth/send-verification', auth.requireSession, route(async (req, res) => {
    const account = await adminAuth.getUser(req.uid);
    const current = String(account.email || '').toLowerCase();
    const stored = (await privateRef(req.uid).get()).data() || {};
    const target = text(req.body?.targetEmail, 254).toLowerCase() || stored.pendingEmail || current;
    if (!EMAIL.test(target)) throw new ApiError(400, 'INVALID_EMAIL', 'Geçerli bir e-posta adresi giriniz.');
    if (target === current && account.emailVerified) {
      if (stored.pendingEmail) await privateRef(req.uid).set({ pendingEmail: null }, { merge: true });
      return res.json({ ok: true, alreadyVerified: true, email: current });
    }
    const check = await validateEmail(target);
    if (!check.valid) throw new ApiError(400, check.code, check.error);
    if (target !== current) {
      const other = await adminAuth.getUserByEmail(target).catch((err) => {
        if (err?.code === 'auth/user-not-found') return null;
        throw err;
      });
      if (other) throw new ApiError(409, 'EMAIL_TAKEN', 'Bu e-posta adresi kullanılamıyor.');
    }
    const username = await profiles.nameOf(req.uid);
    const sent = await challenges.create({ purpose: 'account', email: target, uid: req.uid, username, isTr: req.body?.lang !== 'en', ip: clientIp(req) });
    await privateRef(req.uid).set({
      uid: req.uid, username, email: current, pendingEmail: target === current ? null : target, challengeId: sent.challengeId,
    }, { merge: true });
    return res.json({ ok: true, sent: true, email: target, expiresInSec: sent.expiresInSec, resendAfterSec: sent.resendAfterSec });
  }));

  async function applyVerified({ uid, email }) {
    try {
      await adminAuth.updateUser(uid, { email, emailVerified: true });
    } catch (err) {
      if (err?.code === 'auth/email-already-exists') throw new ApiError(409, 'EMAIL_TAKEN', 'Bu e-posta adresi kullanılamıyor.');
      throw err;
    }
    await privateRef(uid).set({ uid, email, pendingEmail: null, challengeId: null }, { merge: true });
    return { ok: true, verified: true, email };
  }

  // With a code: checks it. Without: tells whether the link has been used meanwhile.
  router.post('/auth/verify-email-code', auth.requireSession, route(async (req, res) => {
    const stored = (await privateRef(req.uid).get()).data() || {};
    const code = text(req.body?.code, 12).replace(/\s/g, '');
    if (!code) {
      const account = await adminAuth.getUser(req.uid);
      return res.json({ ok: true, verified: account.emailVerified && !stored.pendingEmail, email: stored.pendingEmail || account.email || '' });
    }
    if (!stored.challengeId) throw new ApiError(400, 'NO_ACTIVE_CHALLENGE', 'Önce yeni bir doğrulama kodu istemelisiniz.');
    const before = (await adminAuth.getUser(req.uid)).email;
    const done = await applyVerified(await challenges.consume({ purpose: 'account', id: stored.challengeId, code, uid: req.uid, ip: clientIp(req) }));
    // Firebase ends every session when the address changes; this one has just proved itself, so renew it.
    return res.json({ ...done, ...(done.email !== before ? { sessionToken: await adminAuth.createCustomToken(req.uid) } : {}) });
  }));

  // The link may be opened on another device, so it carries its own proof instead of a session.
  router.post('/auth/verify-link', route(async (req, res) => {
    const token = text(req.body?.token, 100);
    if (!token) throw new ApiError(400, 'INVALID_CODE', 'Bağlantı geçersiz.');
    const done = await applyVerified(await challenges.consume({ purpose: 'account', id: req.body?.challengeId, token, ip: clientIp(req) }));
    res.json({ ok: true, verified: done.verified });
  }));

  async function deleteAll(query) {
    let count = 0;
    for (;;) {
      const snap = await query.limit(400).get();
      if (snap.empty) return count;
      const batch = db.batch();
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
      count += snap.size;
    }
  }

  // Everything is looked up by the caller's uid; a username in the request is ignored.
  router.delete('/account', auth.requireSession, route(async (req, res) => {
    const { uid } = req;
    // First of all: nobody may keep paying for an account that is gone.
    const canceledSubscriptions = await billing.closeAccount(uid);
    const by = (col, field) => db.collection(col).where(field, '==', uid);
    const summary = {
      profiles: await deleteAll(by('users', 'firebaseUid')),
      messages: (await deleteAll(by('messages', 'senderId'))) + (await deleteAll(by('messages', 'receiverId'))),
      blocks: await deleteAll(by('blocks', 'blockerUid')),
    };
    await deleteAll(by('email_challenges', 'uid'));
    await deleteAll(by('usernames', 'uid'));
    await billing.forget(uid);
    for (const col of ['users_private', 'fsrs_decks', 'subscriptions', 'moderation', 'ai_trials']) await db.collection(col).doc(uid).delete();
    await adminAuth.deleteUser(uid).catch((err) => { if (err?.code !== 'auth/user-not-found') throw err; });
    profiles.forget(uid);
    logger.info('account_deleted', { uid, canceledSubscriptions, ...summary });
    res.json({ ok: true, deleted: true, message: 'Hesabınız ve tüm verileriniz kalıcı olarak silindi.' });
  }));

  return router;
}

module.exports = { createAccountRouter };
