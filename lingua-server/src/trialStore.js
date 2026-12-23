// server/trialStore.js - Per-UID Lifetime Shared Practice Trial Store (Firestore + Memory Fallback)
const logger = require('./logger');

const DEFAULT_TRIAL_LIMIT = Number(process.env.FREE_PRACTICE_TRIAL_LIMIT || 4);

function createTrialStore({ getFirestore, trialLimit = DEFAULT_TRIAL_LIMIT } = {}) {
  const memCounts = new Map();
  const limit = Math.max(1, Number(trialLimit) || 4);

  function normalizeCount(val) {
    const num = Number(val);
    return Number.isFinite(num) && num >= 0 ? Math.floor(num) : 0;
  }

  function buildStatus(used) {
    const safeUsed = Math.min(limit, normalizeCount(used));
    return {
      used: safeUsed,
      limit,
      remaining: Math.max(0, limit - safeUsed),
      exhausted: safeUsed >= limit,
    };
  }

  async function getTrialStatus(uid) {
    const cleanUid = String(uid || '').trim();
    if (!cleanUid) return buildStatus(0);

    const db = typeof getFirestore === 'function' ? getFirestore() : null;
    if (!db) {
      return buildStatus(memCounts.get(cleanUid) || 0);
    }

    try {
      const snap = await db.collection('ai_trials').doc(cleanUid).get();
      if (!snap.exists) {
        return buildStatus(memCounts.get(cleanUid) || 0);
      }
      const data = snap.data() || {};
      const used = normalizeCount(data.used);
      memCounts.set(cleanUid, used);
      return buildStatus(used);
    } catch (err) {
      logger.warn('trial_status_read_failed', { uid: cleanUid, error: err?.message });
      return buildStatus(memCounts.get(cleanUid) || 0);
    }
  }

  async function consumeTrial(uid) {
    const cleanUid = String(uid || '').trim();
    if (!cleanUid) return { allowed: false, ...buildStatus(limit) };

    const db = typeof getFirestore === 'function' ? getFirestore() : null;
    if (!db) {
      const current = normalizeCount(memCounts.get(cleanUid) || 0);
      if (current >= limit) {
        return { allowed: false, ...buildStatus(current) };
      }
      const next = current + 1;
      memCounts.set(cleanUid, next);
      return { allowed: true, ...buildStatus(next) };
    }

    const docRef = db.collection('ai_trials').doc(cleanUid);
    try {
      const txRes = await db.runTransaction(async (tx) => {
        const snap = await tx.get(docRef);
        const current = snap.exists ? normalizeCount(snap.data()?.used) : 0;
        if (current >= limit) {
          return { allowed: false, used: current };
        }
        const next = current + 1;
        tx.set(
          docRef,
          {
            uid: cleanUid,
            used: next,
            limit,
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );
        return { allowed: true, used: next };
      });
      memCounts.set(cleanUid, txRes.used);
      return { allowed: txRes.allowed, ...buildStatus(txRes.used) };
    } catch (err) {
      logger.warn('trial_consume_failed', { uid: cleanUid, error: err?.message });
      const current = normalizeCount(memCounts.get(cleanUid) || 0);
      if (current >= limit) {
        return { allowed: false, ...buildStatus(current) };
      }
      const next = current + 1;
      memCounts.set(cleanUid, next);
      return { allowed: true, ...buildStatus(next) };
    }
  }

  return {
    limit,
    getTrialStatus,
    consumeTrial,
  };
}

module.exports = {
  DEFAULT_TRIAL_LIMIT,
  createTrialStore,
};
