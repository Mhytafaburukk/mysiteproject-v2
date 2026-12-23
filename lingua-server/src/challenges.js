// Proof that somebody can read a mailbox: a 6-digit code or a link, whichever is used first.
// One challenge works once, for 15 minutes, with at most 5 wrong codes. Only keyed hashes are stored.
const { ApiError } = require('./http');
const { hmac, randomCode, randomId, sameHash } = require('./hash');

const TTL_MS = 15 * 60_000;
const MAX_ATTEMPTS = 5;
const MINUTE = 60_000;

function createChallenges({ db, config, limits, mailer, now }) {
  const col = db.collection('email_challenges');
  const hash = (kind, id, value) => hmac(config.hashSecret, kind, id, value);

  /** Limits for every e-mail this server sends. */
  async function countMail(email, ip) {
    await limits.require('mail-ip', ip, { max: 30, windowMs: 60 * MINUTE });
    await limits.require('mail-pause', email, { max: 1, windowMs: MINUTE }, 'Yeni bir e-posta istemeden önce 1 dakika bekleyin.');
    await limits.require('mail-hour', email, { max: 5, windowMs: 60 * MINUTE }, 'Bu adrese çok fazla e-posta gönderildi. Lütfen 1 saat sonra tekrar deneyin.');
    await limits.require('mail-day', 'all', { max: config.mailDailyLimit, windowMs: 24 * 60 * MINUTE }, 'Günlük e-posta sınırına ulaşıldı. Lütfen yarın tekrar deneyin.');
  }

  async function create({ purpose, email, uid = null, username = '', isTr, ip }) {
    await countMail(email, ip);
    const id = randomId(18);
    const code = randomCode();
    const token = randomId();
    await col.doc(id).set({
      purpose, email, uid, attempts: 0, used: false,
      codeHash: hash('code', id, code), linkHash: hash('link', id, token), expiresAtMs: now() + TTL_MS,
    });
    // After '#': the browser never sends this part to a server, so it reaches no access log.
    const link = `${config.webAppUrl}#/verify?p=${purpose}&id=${id}&t=${token}`;
    try {
      await mailer.sendCode(email, { isTr, username, code, link });
    } catch (err) {
      await col.doc(id).delete().catch(() => {});
      await limits.clear('mail-pause', email).catch(() => {}); // nothing was sent, so allow a retry
      throw err;
    }
    return { challengeId: id, expiresInSec: TTL_MS / 1000, resendAfterSec: 60 };
  }

  /** Same answer and timing rules for an address that already has an account. */
  async function notifyExisting({ email, isTr, ip }) {
    await countMail(email, ip);
    try {
      await mailer.sendExistingAccount(email, { isTr });
    } catch (err) {
      await limits.clear('mail-pause', email).catch(() => {});
      throw err;
    }
    // A record no code can match, so that even wrong guesses are answered the same way.
    const id = randomId(18);
    await col.doc(id).set({
      purpose: 'signup', email, uid: null, attempts: 0, used: false,
      codeHash: hash('code', id, randomId()), linkHash: hash('link', id, randomId()), expiresAtMs: now() + TTL_MS,
    });
    return { challengeId: id, expiresInSec: TTL_MS / 1000, resendAfterSec: 60 };
  }

  /** Uses a challenge up. onSuccess may add writes to the same transaction. */
  async function consume({ purpose, id, code = '', token = '', uid, ip }, onSuccess = () => {}) {
    await limits.require('verify-ip', ip, { max: 60, windowMs: 60 * MINUTE });
    const cleanId = String(id || '');
    if (!/^[\w-]{10,64}$/.test(cleanId)) throw invalid();
    const result = await db.runTransaction(async (tx) => {
      const ref = col.doc(cleanId);
      const snap = await tx.get(ref);
      const ch = snap.exists ? snap.data() : null;
      if (!ch || ch.used || ch.purpose !== purpose || (uid && ch.uid !== uid)) return { error: 'invalid' };
      if (ch.expiresAtMs <= now()) return { error: 'expired' };
      if (ch.attempts >= MAX_ATTEMPTS) return { error: 'attempts' };
      const good = token ? sameHash(ch.linkHash, hash('link', cleanId, token)) : sameHash(ch.codeHash, hash('code', cleanId, code));
      if (!good) {
        tx.update(ref, { attempts: ch.attempts + 1 });
        return { error: ch.attempts + 1 >= MAX_ATTEMPTS ? 'attempts' : 'invalid' };
      }
      tx.update(ref, { used: true });
      onSuccess(tx, ch);
      return { email: ch.email, uid: ch.uid };
    });
    if (result.error === 'expired') throw new ApiError(400, 'CODE_EXPIRED', 'Kodun veya bağlantının süresi doldu. Lütfen yeni bir e-posta isteyin.');
    if (result.error === 'attempts') throw new ApiError(429, 'TOO_MANY_ATTEMPTS', 'Çok fazla hatalı deneme yapıldı. Lütfen yeni bir kod isteyin.');
    if (result.error) throw invalid();
    return result;
  }

  const invalid = () => new ApiError(400, 'INVALID_CODE', 'Kod veya bağlantı geçersiz ya da daha önce kullanılmış.');

  /** Removes a few expired records on each sign-up, so no scheduled job is needed. */
  async function cleanUp() {
    for (const name of ['email_challenges', 'signup_grants', 'rate_limits', 'ai_usage']) {
      const old = await db.collection(name).where('expiresAtMs', '<', now() - 24 * 60 * MINUTE).limit(20).get();
      await Promise.all(old.docs.map((d) => d.ref.delete()));
    }
  }

  return { cleanUp, consume, create, notifyExisting };
}

module.exports = { MAX_ATTEMPTS, TTL_MS, createChallenges };
