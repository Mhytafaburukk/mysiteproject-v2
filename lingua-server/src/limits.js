// Counters kept in Firestore, so a restart does not reset them. Names and addresses are stored hashed.
const { hmac } = require('./hash');
const { ApiError } = require('./http');

function createLimits({ db, secret, now }) {
  const ref = (name, id) => db.collection('rate_limits').doc(hmac(secret, 'limit', name, id));

  /** Counts one use. Returns { ok, used, retryAfterSec }. */
  async function hit(name, id, { max, windowMs }) {
    return db.runTransaction(async (tx) => {
      const snap = await tx.get(ref(name, id));
      const at = now();
      const old = snap.exists && snap.data().expiresAtMs > at ? snap.data() : { count: 0, expiresAtMs: at + windowMs };
      if (old.count >= max) return { ok: false, used: old.count, retryAfterSec: Math.max(1, Math.ceil((old.expiresAtMs - at) / 1000)) };
      tx.set(ref(name, id), { count: old.count + 1, expiresAtMs: old.expiresAtMs });
      return { ok: true, used: old.count + 1, retryAfterSec: 0 };
    });
  }

  async function require(name, id, rule, message) {
    const res = await hit(name, id, rule);
    if (!res.ok) throw new ApiError(429, 'TOO_MANY_REQUESTS', message || 'Çok fazla deneme yapıldı. Lütfen daha sonra tekrar deneyin.', { retryAfterSec: res.retryAfterSec });
    return res;
  }

  const clear = (name, id) => ref(name, id).delete();

  return { clear, hit, require };
}

module.exports = { createLimits };
