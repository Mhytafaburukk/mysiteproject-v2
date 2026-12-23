// Sign-up: e-mail -> proof -> username and password -> account. Nothing but the hashed challenge
// exists before the proof; the password arrives only in the last step and goes straight to Firebase Auth.
const express = require('express');
const logger = require('./logger');
const { ApiError, clientIp, nameKey, route, text } = require('./http');
const { hmac, randomId } = require('./hash');

const GRANT_TTL_MS = 10 * 60_000;
const STALE_MS = 60_000; // a sign-up that was interrupted (server restart) may be resumed after this
const HOUR = 3_600_000;
const RESERVED = new Set(['englishmentor', 'englishai', 'sarahtutor', 'davidtutor', 'admin', 'administrator', 'lingua', 'moderator', 'support', 'destek', 'yonetici', 'user']);
const LANGS = new Set(['tr', 'en', 'de', 'es', 'fr', 'it', 'ru', 'pt', 'ar']);

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// Letters and digits of any alphabet; spaces, dots, dashes and single underscores inside.
const USERNAME = /^[\p{L}\p{N}](?:[\p{L}\p{N} .-]|_(?!_))*[\p{L}\p{N}]$/u;

function checkUsername(raw) {
  const username = String(typeof raw === 'string' ? raw : '').normalize('NFC').trim();
  if (username.length < 2 || username.length > 40 || !USERNAME.test(username)) {
    throw new ApiError(400, 'INVALID_USERNAME', 'Kullanıcı adı 2-40 karakter olmalı; harf, rakam, boşluk, nokta, tire ve alt çizgi içerebilir.');
  }
  if (RESERVED.has(nameKey(username))) throw new ApiError(409, 'USERNAME_TAKEN', 'Bu kullanıcı adı kullanılamaz. Lütfen başka bir ad deneyin.');
  return username;
}

function createSignupRouter({ db, adminAuth, config, challenges, limits, validateEmail, onNewProfile, now }) {
  const router = express.Router();
  const grants = db.collection('signup_grants');
  const grantRef = (grant) => grants.doc(hmac(config.hashSecret, 'grant', String(grant)));

  async function hasAccount(email) {
    try {
      await adminAuth.getUserByEmail(email);
      return true;
    } catch (err) {
      if (err?.code === 'auth/user-not-found') return false;
      throw err;
    }
  }

  // 1. E-mail. The answer is the same whether or not the address already has an account.
  router.post('/start', route(async (req, res) => {
    const email = text(req.body?.email, 254).toLowerCase();
    if (!EMAIL.test(email)) throw new ApiError(400, 'INVALID_EMAIL', 'Geçerli bir e-posta adresi giriniz.');
    const check = await validateEmail(email);
    if (!check.valid) throw new ApiError(400, check.code, check.error);
    const isTr = req.body?.lang !== 'en';
    const ip = clientIp(req);
    const sent = (await hasAccount(email))
      ? await challenges.notifyExisting({ email, isTr, ip })
      : await challenges.create({ purpose: 'signup', email, isTr, ip });
    challenges.cleanUp().catch((err) => logger.warn('cleanup_failed', { error: err?.message }));
    res.json({ ok: true, ...sent });
  }));

  // 2. Code or link -> a permit for this e-mail only, valid once and for 10 minutes.
  router.post('/verify', route(async (req, res) => {
    const grant = randomId();
    const { email } = await challenges.consume(
      { purpose: 'signup', id: req.body?.challengeId, code: text(req.body?.code, 12).replace(/\s/g, ''), token: text(req.body?.token, 100), ip: clientIp(req) },
      (tx, ch) => tx.create(grantRef(grant), { email: ch.email, state: 'open', expiresAtMs: now() + GRANT_TTL_MS })
    );
    res.json({ ok: true, grant, email, expiresInSec: GRANT_TTL_MS / 1000 });
  }));

  // 3. Username and password -> account and profile, or nothing at all.
  router.post('/complete', route(async (req, res) => {
    await limits.require('complete-ip', clientIp(req), { max: 60, windowMs: HOUR });
    const { grant, password } = req.body || {};
    const email = text(req.body?.email, 254).toLowerCase();
    const username = checkUsername(req.body?.username);
    if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
      throw new ApiError(400, 'INVALID_PASSWORD', 'Şifre en az 6, en fazla 128 karakter olmalıdır.');
    }
    const lang = (value, fallback) => (LANGS.has(value) ? value : fallback);
    const gRef = grantRef(grant);
    const nameRef = db.collection('usernames').doc(nameKey(username));
    const profileRef = db.collection('users').doc(username);

    // Reserve the permit and the name together: of two simultaneous requests only one gets through.
    const { uid, resumed } = await db.runTransaction(async (tx) => {
      const [g, n, p] = await Promise.all([tx.get(gRef), tx.get(nameRef), tx.get(profileRef)]);
      const permit = g.exists ? g.data() : null;
      const stale = permit?.state === 'busy' && now() - permit.busyAtMs > STALE_MS;
      if (!permit || permit.email !== email || permit.expiresAtMs <= now() || !(permit.state === 'open' || stale)) {
        throw new ApiError(400, 'GRANT_INVALID', 'Doğrulama süresi doldu veya daha önce kullanıldı. Lütfen e-postanızı yeniden doğrulayın.');
      }
      const mine = stale && n.exists && n.data().uid === permit.uid;
      const abandoned = n.exists && n.data().state === 'pending' && now() - n.data().reservedAtMs > GRANT_TTL_MS;
      if (p.exists || (n.exists && !mine && !abandoned)) throw new ApiError(409, 'USERNAME_TAKEN', 'Bu kullanıcı adı zaten alınmış. Lütfen başka bir ad deneyin.');
      const id = stale ? permit.uid : randomId(21);
      tx.update(gRef, { state: 'busy', busyAtMs: now(), uid: id });
      tx.set(nameRef, { uid: id, username, state: 'pending', reservedAtMs: now() });
      return { uid: id, resumed: stale };
    });

    let created = false;
    try {
      try {
        await adminAuth.createUser({ uid, email, password, emailVerified: true });
      } catch (err) {
        // The interrupted attempt had already created this very account.
        const own = resumed ? await adminAuth.getUser(uid).catch(() => null) : null;
        if (own?.email !== email) throw err;
        await adminAuth.updateUser(uid, { password });
      }
      created = true;
      const createdAt = new Date(now()).toISOString();
      const batch = db.batch();
      batch.create(profileRef, {
        username, firebaseUid: uid, uid: `uid_${username.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
        knownWords: 0, profilePic: null, bio: '', isAI: false, isVerified: false, showInCommunity: true, practiceTrialUsed: 0,
        nativeLang: lang(req.body?.nativeLang, 'tr'), learningLang: lang(req.body?.learningLang, 'en'),
        followers: ['English_Mentor'], following: ['English_Mentor'], favorites: [], createdAt,
      });
      batch.set(db.collection('users_private').doc(uid), { uid, username, email, pendingEmail: null, createdAt });
      batch.set(nameRef, { uid, username, state: 'active' });
      batch.update(gRef, { state: 'used' });
      await batch.commit();
    } catch (err) {
      // Undo everything; the permit stays usable until it expires.
      if (created) await adminAuth.deleteUser(uid).catch((e) => logger.error('signup_undo_failed', { uid, error: e?.code || e?.message }));
      await Promise.allSettled([nameRef.delete(), gRef.update({ state: 'open' })]);
      if (err?.code === 'auth/email-already-exists') {
        throw new ApiError(409, 'EMAIL_TAKEN', 'Bu e-posta adresiyle zaten bir hesap var. Lütfen giriş yapın.');
      }
      if (/password/.test(err?.code || '')) throw new ApiError(400, 'INVALID_PASSWORD', 'Bu şifre kabul edilmedi. Lütfen daha güçlü bir şifre seçin.');
      logger.error('signup_failed', { reason: err?.code || 'unknown' });
      throw new ApiError(500, 'SIGNUP_FAILED', 'Hesap oluşturulamadı. Lütfen tekrar deneyin.');
    }
    onNewProfile();
    logger.info('account_created', { uid });
    res.status(201).json({ ok: true, username, email });
  }));

  return router;
}

module.exports = { GRANT_TTL_MS, checkUsername, createSignupRouter };
