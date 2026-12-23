// server/reportStore.js - Server-Only Report Persistence, Deduplication & 3-Reporter Auto-Hide
const logger = require('./logger');

const REPORT_REASONS = Object.freeze([
  'spam',
  'harassment',
  'hate_speech',
  'sexual_content',
  'scam',
  'impersonation',
  'inappropriate',
  'other',
]);

const REPORT_REASON_SET = new Set(REPORT_REASONS);
const AUTO_HIDE_THRESHOLD = 3;
const DEFAULT_REPORT_COOLDOWN_MS = 2 * 60 * 1000;

function normalizeReason(rawReason) {
  const clean = String(rawReason || '').trim().toLowerCase();
  if (REPORT_REASON_SET.has(clean)) return clean;

  // Map legacy UI labels gracefully to strict enum
  if (clean.includes('spam')) return 'spam';
  if (clean.includes('harass') || clean.includes('bully') || clean.includes('taciz')) return 'harassment';
  if (clean.includes('hate') || clean.includes('nefret')) return 'hate_speech';
  if (clean.includes('sex') || clean.includes('cinsel')) return 'sexual_content';
  if (clean.includes('scam') || clean.includes('doland')) return 'scam';
  if (clean.includes('imperson') || clean.includes('fake') || clean.includes('sahte')) return 'impersonation';
  if (clean.includes('inappropriate') || clean.includes('uygunsuz') || clean.includes('rude')) return 'inappropriate';
  return null;
}

function buildReportDocId(reporterUid, reportedUid) {
  const safeA = String(reporterUid || '').replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeB = String(reportedUid || '').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${safeA}__${safeB}`;
}

function createFirestoreReportStore({
  getFirestore,
  duplicateCooldownMs = DEFAULT_REPORT_COOLDOWN_MS,
  nowFn = () => Date.now(),
}) {
  async function resolveTargetUser({ reportedUid = '', reportedUsername = '' }) {
    const db = getFirestore();
    let uid = String(reportedUid || '').trim();
    let username = String(reportedUsername || '').trim();
    let alreadyHidden = false;

    if (!db) {
      return { uid, username, alreadyHidden };
    }

    if (!uid && username) {
      const snap = await db.collection('users').doc(username).get();
      if (snap.exists) {
        const data = snap.data() || {};
        uid = String(data.firebaseUid || `username:${username}`);
        alreadyHidden = Boolean(data.contentHidden);
      } else {
        uid = `username:${username}`;
      }
    } else if (uid && !username) {
      const qSnap = await db.collection('users').where('firebaseUid', '==', uid).limit(1).get();
      if (!qSnap.empty) {
        const docSnap = qSnap.docs[0];
        username = docSnap.id;
        alreadyHidden = Boolean(docSnap.data()?.contentHidden);
      }
    } else if (username) {
      const snap = await db.collection('users').doc(username).get();
      if (snap.exists) {
        alreadyHidden = Boolean(snap.data()?.contentHidden);
      }
    }

    return { uid, username, alreadyHidden };
  }

  async function createReport({
    reporterUid,
    reportedUid = '',
    reportedUsername = '',
    chatId = null,
    messageId = null,
    reason,
    note = '',
  }) {
    const db = getFirestore();
    if (!db) {
      throw new Error('Firestore Admin SDK is not initialized.');
    }

    const target = await resolveTargetUser({ reportedUid, reportedUsername });
    if (!target.uid) {
      const err = new Error('Şikayet edilecek kullanıcı bulunamadı.');
      err.httpStatus = 400;
      err.code = 'INVALID_TARGET';
      throw err;
    }

    if (target.uid === reporterUid) {
      const err = new Error('Kendi hesabınızı şikayet edemezsiniz.');
      err.httpStatus = 400;
      err.code = 'SELF_REPORT_NOT_ALLOWED';
      throw err;
    }

    const cleanMsgId = messageId ? String(messageId).trim().slice(0, 128) : null;
    const nowMs = Number(nowFn());
    const nowIso = new Date(nowMs).toISOString();
    const baseReportId = buildReportDocId(reporterUid, target.uid);

    // Inspect existing reports for this target user (single equality filter, no composite index required)
    const reportsSnap = await db
      .collection('reports')
      .where('reportedUid', '==', target.uid)
      .get();

    const distinctReporters = new Set();
    let reporterHasPrior = false;
    reportsSnap.forEach((d) => {
      const data = d.data() || {};
      const rUid = data.reporterUid ? String(data.reporterUid) : '';
      if (rUid) distinctReporters.add(rUid);
      if (rUid !== String(reporterUid)) return;
      reporterHasPrior = true;
    });

    // Dedup only same exact messageId OR rapid re-submissions within cooldown window
    let duplicateId = null;
    reportsSnap.forEach((d) => {
      if (duplicateId) return;
      const data = d.data() || {};
      if (String(data.reporterUid || '') !== String(reporterUid)) return;
      const prevMsgId = data.messageId ? String(data.messageId).trim() : null;
      if (cleanMsgId && prevMsgId && prevMsgId === cleanMsgId) {
        duplicateId = d.id;
        return;
      }
      if (!cleanMsgId) {
        const prevMs = Date.parse(data.createdAt || '');
        if (Number.isFinite(prevMs) && nowMs - prevMs < duplicateCooldownMs) {
          duplicateId = d.id;
        }
      }
    });

    if (duplicateId) {
      return { duplicate: true, reportId: duplicateId };
    }

    const reportId = reporterHasPrior ? `${baseReportId}__${nowMs}` : baseReportId;
    const reportRecord = {
      reporterUid: String(reporterUid),
      reportedUid: target.uid,
      reportedUsername: target.username || null,
      chatId: chatId ? String(chatId).slice(0, 128) : null,
      messageId: cleanMsgId,
      reason,
      note: note ? String(note).trim().slice(0, 500) : '',
      status: 'open',
      createdAt: nowIso,
      reviewedAt: null,
      action: null,
    };

    try {
      await db.collection('reports').doc(reportId).create(reportRecord);
    } catch (err) {
      const msg = String(err?.message || '');
      if (err?.code === 6 || msg.includes('ALREADY_EXISTS')) {
        return { duplicate: true, reportId };
      }
      throw err;
    }

    distinctReporters.add(String(reporterUid));
    const distinctReporterCount = distinctReporters.size;

    let newlyAutoHidden = false;
    if (distinctReporterCount >= AUTO_HIDE_THRESHOLD) {
      const modRef = db.collection('moderation').doc(target.uid);
      const modSnap = await modRef.get();
      const wasHidden = target.alreadyHidden || Boolean(modSnap.exists && modSnap.data()?.hidden);

      await modRef.set(
        {
          uid: target.uid,
          username: target.username || null,
          hidden: true,
          status: 'hidden',
          reason: 'auto_hide_3_distinct_reports',
          distinctReporterCount,
          updatedAt: nowIso,
          ...(wasHidden ? {} : { hiddenAt: nowIso }),
        },
        { merge: true }
      );

      // Sync contentHidden flag to users/{username} so clients immediately hide their content/messages
      const userMatches = [];
      if (target.username) {
        userMatches.push(db.collection('users').doc(target.username));
      } else {
        const uSnap = await db.collection('users').where('firebaseUid', '==', target.uid).limit(3).get();
        uSnap.forEach((d) => userMatches.push(d.ref));
      }
      for (const ref of userMatches) {
        await ref.set(
          {
            contentHidden: true,
            hiddenStatus: 'hidden',
            hiddenReason: 'auto_hide_3_distinct_reports',
            reportCount: distinctReporterCount,
            ...(wasHidden ? {} : { hiddenAt: nowIso }),
          },
          { merge: true }
        );
      }

      if (!wasHidden) {
        newlyAutoHidden = true;
        logger.warn('user_auto_hidden', {
          reportedUid: target.uid,
          reportedUsername: target.username || null,
          distinctReporterCount,
          reportId,
        });
      }
    }

    return {
      duplicate: false,
      report: { id: reportId, ...reportRecord },
      distinctReporterCount,
      autoHidden: distinctReporterCount >= AUTO_HIDE_THRESHOLD,
      newlyAutoHidden,
    };
  }

  return {
    createReport,
  };
}

module.exports = {
  REPORT_REASONS,
  AUTO_HIDE_THRESHOLD,
  DEFAULT_REPORT_COOLDOWN_MS,
  normalizeReason,
  buildReportDocId,
  createFirestoreReportStore,
};
