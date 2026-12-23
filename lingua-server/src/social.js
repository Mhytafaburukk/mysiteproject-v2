// Community list, message signals, message history, notifications and reports.
const express = require('express');
const { ApiError, nameKey, route, text } = require('./http');
const { REPORT_REASONS, normalizeReason } = require('./reportStore');

const COMMUNITY_TTL_MS = 600_000;
const COMMUNITY_FIELDS = [
  'username', 'firebaseUid', 'uid', 'profilePic', 'isAI', 'isVerified', 'isPro', 'isPremium', 'subscriptionTier', 'proPlan',
  'isOnline', 'lastActiveAt', 'nativeLang', 'learningLang', 'bio', 'knownWords', 'followers', 'following', 'contentHidden', 'showInCommunity',
];

/** uid -> username, remembered because it never changes. */
function createProfiles({ db }) {
  const names = new Map();
  return {
    forget: (uid) => names.delete(uid),
    async nameOf(uid) {
      if (names.has(uid)) return names.get(uid);
      const snap = await db.collection('users').where('firebaseUid', '==', uid).limit(1).get();
      if (snap.empty) return '';
      if (names.size > 5000) names.clear();
      names.set(uid, snap.docs[0].id);
      return snap.docs[0].id;
    },
  };
}

function createSocialRouter({ db, auth, profiles, reports, now }) {
  const router = express.Router();

  // One Firestore read of the list per 10 minutes, however many people are online.
  let community = { at: 0, users: null };
  let loading = null;
  const loadCommunity = async () => {
    const snap = await db.collection('users').select(...COMMUNITY_FIELDS).limit(200).get();
    const users = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((u) => u.username);
    community = { at: now(), users };
    return users;
  };
  router.get('/community/users', auth.requireMember, route(async (_req, res) => {
    if (community.users && now() - community.at < COMMUNITY_TTL_MS) return res.json({ ok: true, users: community.users, cached: true });
    try {
      loading ??= loadCommunity().finally(() => { loading = null; });
      return res.json({ ok: true, users: await loading, cached: false });
    } catch {
      if (community.users) return res.json({ ok: true, users: community.users, cached: true, stale: true });
      return res.status(503).json({ ok: false, fallback: true });
    }
  }));

  // "Something changed" marks in memory, so clients need not read Firestore to find out.
  const signals = new Map();
  const mark = (key) => {
    if (signals.size >= 6000) signals.delete(signals.keys().next().value);
    signals.delete(key);
    signals.set(key, now());
  };
  /** The other side of a pair the caller belongs to, or null. */
  const partnerIn = (pairId, me) => {
    const keys = text(pairId, 120).split('___').map(nameKey);
    if (keys.length !== 2 || !me || !keys.includes(me)) return null;
    return keys[0] === me ? keys[1] : keys[0];
  };
  const pairKey = (a, b) => `pair:${[a, b].sort().join('|')}`;

  router.post('/dm/signal', auth.requireMember, route(async (req, res) => {
    const me = nameKey(await profiles.nameOf(req.uid));
    const partner = partnerIn(req.body?.pairId, me);
    if (!partner) throw new ApiError(403, 'NOT_YOUR_CHAT', 'Bu sohbete erişiminiz yok.');
    mark(pairKey(me, partner));
    mark(`user:${me}`);
    mark(`user:${partner}`);
    res.json({ ok: true, ts: now() });
  }));

  router.get('/dm/signal', auth.requireMember, route(async (req, res) => {
    const me = nameKey(await profiles.nameOf(req.uid));
    const partner = partnerIn(req.query?.pairId, me);
    res.json({ ok: true, serverNow: now(), pairTs: (partner && signals.get(pairKey(me, partner))) || 0, userTs: signals.get(`user:${me}`) || 0 });
  }));

  // Only messages that carry the caller's own uid, whatever names the request contains.
  router.get('/dm/messages', auth.requireMember, route(async (req, res) => {
    const partner = nameKey(req.query?.partner);
    if (!partner) throw new ApiError(400, 'PARTNER_REQUIRED', 'Sohbet bulunamadı.');
    const me = nameKey(await profiles.nameOf(req.uid));
    const found = new Map();
    await Promise.all(['senderId', 'receiverId'].map(async (field) => {
      const snap = await db.collection('messages').where(field, '==', req.uid).get();
      snap.forEach((d) => { if (partnerIn(d.data().pairId, me) === partner) found.set(d.id, { id: d.id, ...d.data() }); });
    }));
    res.json({ ok: true, messages: [...found.values()].sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0)) });
  }));

  router.get('/notifications/inbox', auth.requireMember, route(async (req, res) => {
    const [news, mine] = await Promise.all([
      db.collection('announcements').orderBy('createdAtMs', 'desc').limit(12).get(),
      db.collection('users_private').doc(req.uid).get(),
    ]);
    const item = (type, title) => (d) => ({
      id: String(d.id), type, title: d.title || title, message: d.message, createdAt: d.createdAt || null, createdAtMs: Number(d.createdAtMs || 0),
    });
    const personal = Array.isArray(mine.data()?.inboxNotifications) ? mine.data().inboxNotifications : [];
    const items = [
      ...news.docs.map((d) => ({ id: d.id, ...d.data() })).filter((d) => d.message).map(item('global', 'Lingua Duyuru')),
      ...personal.filter((d) => d?.message).map(item('personal', 'Yöneticiden Bildirim')),
    ].sort((a, b) => b.createdAtMs - a.createdAtMs);
    res.json({ ok: true, items: items.slice(0, 25) });
  }));

  router.post('/reports', auth.requireMember, route(async (req, res) => {
    const reason = normalizeReason(req.body?.reason);
    if (!reason) throw new ApiError(400, 'INVALID_REASON', 'Geçerli bir şikayet sebebi seçin.', { allowedReasons: REPORT_REASONS });
    const reportedUid = text(req.body?.reportedUid, 128);
    const reportedUsername = text(req.body?.reportedUsername, 60).replace(/\//g, '');
    if (!reportedUid && !reportedUsername) throw new ApiError(400, 'INVALID_TARGET', 'Şikayet edilecek kullanıcı belirtilmelidir.');
    let result;
    try {
      result = await reports.createReport({
        reporterUid: req.uid, reportedUid, reportedUsername, reason,
        chatId: text(req.body?.chatId, 128) || null, messageId: text(req.body?.messageId, 128) || null, note: text(req.body?.note, 500),
      });
    } catch (err) {
      if (err?.httpStatus) throw new ApiError(err.httpStatus, err.code, err.message);
      throw err;
    }
    if (result.duplicate) throw new ApiError(409, 'ALREADY_REPORTED', 'Bu kullanıcıyı zaten şikayet ettiniz. Şikayetiniz inceleme sırasındadır.', { reportId: result.reportId });
    res.status(201).json({ ok: true, reportId: result.report.id, status: result.report.status, autoHidden: result.autoHidden, message: 'Şikayetin alındı, inceleyeceğiz.' });
  }));

  // Voice cloning is not part of the web version; the app hides it when told so.
  router.get('/voice-consent/status', auth.requireMember, (_req, res) => res.json({
    ok: true, pilotEnabled: false, outgoingToPartner: { status: 'none' }, incomingFromPartner: { status: 'none' }, approvedVoices: [], incomingRequests: [],
  }));
  router.get('/voice-clone/health', auth.requireMember, (_req, res) => res.json({ ok: true, available: false }));

  return { router, refreshCommunity: () => { community.at = 0; } };
}

module.exports = { createProfiles, createSocialRouter };
