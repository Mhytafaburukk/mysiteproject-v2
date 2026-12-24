// Pro subscriptions. Only a webhook signed by Paddle can turn Pro on.
//   billing_subscriptions/{sub_…}  what Paddle last said about one subscription (server only)
//   billing_events/{evt_…}         events already handled (server only)
//   subscriptions/{uid}            the result: isPro, proExpiresAt, … (its owner may read it, nobody may write it)
const crypto = require('node:crypto');
const express = require('express');
const logger = require('./logger');
const { tiersFrom } = require('./ai');
const { ApiError, clientIp, route } = require('./http');
const { createPaddle, validSignature } = require('./paddle');

const DAY = 86_400_000;
const RENEWAL_SLACK = DAY; // the renewal event may come a little after the period has ended
const PAST_DUE_DAYS = 7; // Pro stays on while Paddle retries a failed payment
const EVENT_TTL = 90 * DAY;
const ms = (iso) => Date.parse(iso || '') || 0;
const iso = (at) => (at ? new Date(at).toISOString() : null);

/** What one stored subscription is worth. until = 0: nothing. */
function worth(s) {
  if (s.closed || !['active', 'trialing', 'past_due'].includes(s.status)) return 0;
  if (s.revokedThrough && ms(s.periodEndsAt) <= s.revokedThrough) return 0; // this period was paid back
  const end = s.endsAt ? ms(s.endsAt) : Infinity;
  if (s.status === 'past_due') return Math.min(end, (s.pastDueSince || 0) + PAST_DUE_DAYS * DAY);
  if (s.endsAt) return end;
  return ms(s.periodEndsAt) + RENEWAL_SLACK;
}

/** The document the web app reads. */
function summary(subs, now) {
  const [best] = subs.filter((s) => !s.closed).sort((a, b) => worth(b) - worth(a) || (b.lastEventAt > a.lastEventAt ? 1 : -1));
  if (!best) return { isPro: false, proPlan: null, proExpiresAt: null, status: 'none' };
  const until = worth(best);
  return {
    isPro: until > now, proPlan: best.plan || null, proExpiresAt: until ? iso(until) : iso(Math.min(now, ms(best.periodEndsAt) || now)),
    status: worth(best) || best.status === 'canceled' || best.status === 'paused' ? best.status : 'refunded',
    renewsAt: until && !best.endsAt && best.status !== 'past_due' ? best.periodEndsAt : null, endsAt: best.endsAt || null, provider: 'paddle',
  };
}

function createBilling({ db, adminAuth, config, auth, fetchImpl, now }) {
  const settings = config.paddle;
  const paddle = settings ? createPaddle({ settings, fetchImpl }) : null;
  const subs = db.collection('billing_subscriptions');
  const plans = settings ? Object.fromEntries(Object.entries(settings.prices).map(([plan, id]) => [id, plan])) : {};

  // Ties a payment to the account that asked for it. A browser can put any uid into a checkout, but not this proof.
  const proof = (uid) => crypto.createHmac('sha256', config.hashSecret).update(`paddle:${uid}`).digest('hex');
  const ownerOf = (custom) => {
    const uid = typeof custom?.uid === 'string' ? custom.uid : '';
    const given = Buffer.from(String(custom?.proof || ''));
    const want = Buffer.from(proof(uid));
    return uid && given.length === want.length && crypto.timingSafeEqual(given, want) ? uid : null;
  };

  const down = (what, err) => {
    logger.warn('paddle_failed', { what, reason: err?.paddle || err?.message });
    return new ApiError(502, 'BILLING_UNAVAILABLE', 'Ödeme servisine ulaşılamadı. Lütfen birazdan tekrar deneyin.');
  };
  const need = (_req, _res, next) => next(paddle ? undefined : new ApiError(503, 'BILLING_NOT_CONFIGURED', 'Pro satışı henüz açılmadı.'));
  const all = async (uid, tx) => (await (tx ? tx.get(subs.where('uid', '==', uid)) : subs.where('uid', '==', uid).get())).docs.map((d) => ({ ...d.data(), id: d.id }));

  async function isPro(uid) {
    const sub = (await db.collection('subscriptions').doc(uid).get()).data();
    return Boolean(sub?.isPro && (!sub.proExpiresAt || ms(sub.proExpiresAt) > now()));
  }

  /**
   * Handles one event exactly once. change(current) returns the new state of the subscription, or null for "nothing to do".
   */
  async function apply(event, subId, uidIfNew, change) {
    const eventRef = db.collection('billing_events').doc(event.event_id);
    const subRef = subs.doc(subId);
    return db.runTransaction(async (tx) => {
      const [seen, stored] = [await tx.get(eventRef), await tx.get(subRef)];
      if (seen.exists) return { result: 'repeated' };
      const current = stored.data() || null;
      const uid = current ? current.uid : uidIfNew;
      const next = !uid || current?.closed ? null : change(current);
      let profiles = null;
      let state = null;
      if (next) {
        const others = (await all(uid, tx)).filter((s) => s.id !== subId);
        state = summary([...others, { ...next, uid }], now());
        profiles = await tx.get(db.collection('users').where('firebaseUid', '==', uid).limit(1));
      }
      tx.set(eventRef, { type: event.event_type, subscriptionId: subId, expiresAtMs: now() + EVENT_TTL });
      if (!next) return { result: 'ignored', uid };
      tx.set(subRef, { ...next, uid });
      tx.set(db.collection('subscriptions').doc(uid), { ...state, updatedAt: iso(now()) });
      profiles.docs.forEach((d) => tx.update(d.ref, { isPro: state.isPro })); // the badge other members see
      return { result: 'applied', uid, isPro: state.isPro };
    });
  }

  async function onSubscription(event) {
    const s = event.data;
    const uid = ownerOf(s.custom_data);
    const plan = plans[s.items?.find((i) => plans[i?.price?.id])?.price?.id] || null;
    const known = (await subs.doc(s.id).get()).exists;
    if (!known) {
      // Not started by our own checkout, or for something that is not Pro.
      if (!uid || !plan) { logger.error('payment_without_owner', { subscriptionId: s.id, plan, knownOwner: Boolean(uid) }); return { result: 'ignored' }; }
      const account = await adminAuth.getUser(uid).catch((err) => { if (err?.code === 'auth/user-not-found') return null; throw err; });
      if (!account) {
        // The account was deleted while the payment window was open: nobody could use or cancel this.
        logger.error('payment_for_deleted_account', { subscriptionId: s.id });
        if (s.status !== 'canceled') await paddle.cancel(s.id, 'immediately');
        return { result: 'ignored' };
      }
    }
    return apply(event, s.id, uid, (current) => {
      // Events can arrive late; an older one must not undo a newer one. A cancelled subscription never comes back.
      if (current && (current.lastEventAt > event.occurred_at || (current.status === 'canceled' && s.status !== 'canceled'))) return null;
      return {
        status: s.status, plan: plan || current?.plan || null, customerId: s.customer_id || current?.customerId || null,
        periodEndsAt: s.current_billing_period?.ends_at || current?.periodEndsAt || null,
        endsAt: s.scheduled_change?.action === 'cancel' ? s.scheduled_change.effective_at : null,
        pastDueSince: s.status === 'past_due' ? current?.pastDueSince || ms(event.occurred_at) : null,
        revokedThrough: current?.revokedThrough || null, lastTransactionId: current?.lastTransactionId || null, lastTransactionAt: current?.lastTransactionAt || null,
        lastEventAt: event.occurred_at,
      };
    });
  }

  // Remembers the newest payment, to tell a refund of the running period from one of an earlier period.
  const onPayment = (event) => (event.data.subscription_id ? apply(event, event.data.subscription_id, null, (current) => (
    !current || (current.lastTransactionAt || '') > event.occurred_at ? null : { ...current, lastTransactionId: event.data.id, lastTransactionAt: event.occurred_at }
  )) : { result: 'ignored' });

  /** A full refund or a chargeback ends Pro at once, and nothing may be charged afterwards. Paddle does not cancel by itself. */
  async function onAdjustment(event) {
    const a = event.data;
    if (!a.subscription_id || a.status !== 'approved' || !(a.action === 'chargeback' || (a.action === 'refund' && a.type === 'full'))) return { result: 'ignored' };
    const stored = (await subs.doc(a.subscription_id).get()).data();
    // Its subscription event is still on the way: refuse now, Paddle sends this one again.
    if (!stored) throw new ApiError(409, 'TRY_AGAIN', 'Subscription not known yet.');
    const running = !stored.lastTransactionId || stored.lastTransactionId === a.transaction_id;
    if (running && !stored.closed && stored.status !== 'canceled') {
      // Before the event counts as handled, so that a failure is repeated by Paddle's next delivery.
      await paddle.cancel(a.subscription_id, 'immediately').catch((err) => { if (err.paddle !== 'subscription_is_canceled_action_invalid') throw err; });
    }
    return apply(event, a.subscription_id, null, (current) => (
      !running || !current ? null : { ...current, revokedThrough: Math.max(current.revokedThrough || 0, ms(current.periodEndsAt)) }
    ));
  }

  // Needs the untouched body, so it is mounted before the JSON parser.
  const webhook = [need, express.raw({ type: () => true, limit: '1mb' }), route(async (req, res) => {
    if (!validSignature({ header: req.get('paddle-signature'), raw: req.body, secret: settings.webhookSecret, now: now() })) {
      throw new ApiError(401, 'BAD_SIGNATURE', 'Geçersiz imza.');
    }
    let event;
    try { event = JSON.parse(req.body.toString('utf8')); } catch { throw new ApiError(400, 'INVALID_JSON', 'Geçersiz istek.'); }
    const type = String(event?.event_type || '');
    if (!/^evt_\w+$/.test(event?.event_id || '') || !ms(event.occurred_at) || !event.data?.id) throw new ApiError(400, 'INVALID_EVENT', 'Geçersiz bildirim.');
    let done = { result: 'ignored' };
    if (type.startsWith('subscription.')) done = await onSubscription(event);
    else if (type === 'transaction.completed') done = await onPayment(event);
    else if (type.startsWith('adjustment.')) done = await onAdjustment(event);
    logger.info('billing_event', { type, event: event.event_id, result: done.result, isPro: done.isPro ?? null });
    res.json({ ok: true, result: done.result });
  })];

  /** Cancels everything of an account that is about to be deleted. Throws when that did not work, so it is not deleted. */
  async function closeAccount(uid) {
    const open = (await all(uid)).filter((s) => !s.closed && s.status !== 'canceled');
    for (const s of open) {
      try {
        if (!paddle) throw new Error('not configured');
        await paddle.cancel(s.id, 'immediately');
      } catch (err) {
        if (err.paddle === 'subscription_is_canceled_action_invalid') continue;
        logger.error('cancel_before_delete_failed', { reason: err.paddle || err.message });
        throw new ApiError(502, 'SUBSCRIPTION_CANCEL_FAILED', 'Pro aboneliğin iptal edilemediği için hesabın silinmedi. Birazdan tekrar dene.');
      }
    }
    return open.length;
  }
  /** Later events of these subscriptions must not bring the account's data back. */
  async function forget(uid) {
    for (const s of await all(uid)) await subs.doc(s.id).set({ closed: true, uid: null, lastEventAt: s.lastEventAt || '' });
  }

  const router = express.Router();
  const previews = new Map(); // address -> { at, body }

  // Prices come from Paddle, in the visitor's currency where one is set there.
  const proDaily = tiersFrom({}).pro.daily; // the page states the real limits
  router.get('/plans', route(async (req, res) => {
    if (!paddle) return res.json({ ok: true, available: false, proDaily });
    const ip = clientIp(req);
    const seen = previews.get(ip);
    if (seen && now() - seen.at < 10 * 60_000) return res.json(seen.body);
    let data;
    try {
      data = await paddle.preview({ customer_ip_address: ip }).catch((err) => { if (err.paddle === 'NETWORK') throw err; return paddle.preview({}); });
    } catch (err) { throw down('prices', err); }
    const lines = data?.details?.line_items || [];
    const list = Object.entries(settings.prices).map(([id, priceId]) => {
      const line = lines.find((l) => l.price?.id === priceId);
      const cycle = line?.price?.billing_cycle;
      return cycle?.interval === id && cycle.frequency === 1 ? { id, total: line.formatted_totals?.total, amount: Number(line.totals?.total) || null } : null;
    });
    if (!list.every((p) => p?.total)) throw down('prices', new Error('monthly or yearly price does not match its billing cycle'));
    const body = { ok: true, available: true, test: true, clientToken: settings.clientToken, plans: list, currency: data.currency_code || '', proDaily };
    if (previews.size > 2000) previews.clear();
    previews.set(ip, { at: now(), body });
    return res.json(body);
  }));

  const recent = new Map(); // uid -> times
  const slow = (req, _res, next) => {
    const times = (recent.get(req.uid) || []).filter((at) => now() - at < 10 * 60_000);
    if (times.length >= 10) return next(new ApiError(429, 'TOO_MANY_REQUESTS', 'Çok fazla deneme yapıldı. Birkaç dakika sonra tekrar dene.'));
    if (recent.size > 5000) recent.clear();
    recent.set(req.uid, [...times, now()]);
    return next();
  };

  // The account comes from the session. A uid in the request is not even read.
  router.post('/checkout', need, auth.requireMember, slow, route(async (req, res) => {
    const priceId = Object.hasOwn(settings.prices, String(req.body?.plan)) ? settings.prices[req.body.plan] : null;
    if (!priceId) throw new ApiError(400, 'UNKNOWN_PLAN', 'Geçersiz plan.');
    if ((await all(req.uid)).some((s) => !['canceled', 'paused'].includes(s.status))) throw new ApiError(409, 'ALREADY_SUBSCRIBED', 'Zaten bir Pro aboneliğin var.');
    const made = await paddle.createTransaction(priceId, { uid: req.uid, proof: proof(req.uid) }).catch((err) => { throw down('checkout', err); });
    res.json({ ok: true, transactionId: made.id });
  }));

  // Normally one. Two checkouts paid in two windows make two, and cancelling must then end both.
  const mine = async (uid) => {
    const list = (await all(uid)).filter((x) => x.status !== 'canceled').sort((a, b) => (b.lastEventAt > a.lastEventAt ? 1 : -1));
    if (!list.length) throw new ApiError(404, 'NO_SUBSCRIPTION', 'Aktif bir aboneliğin yok.');
    return list;
  };
  router.post('/cancel', need, auth.requireMember, slow, route(async (req, res) => {
    let endsAt = null;
    for (const s of await mine(req.uid)) {
      if (s.endsAt) { endsAt ||= s.endsAt; continue; }
      const data = await paddle.cancel(s.id, s.status === 'paused' ? 'immediately' : 'next_billing_period').catch((err) => { throw down('cancel', err); });
      endsAt ||= data?.scheduled_change?.effective_at || data?.canceled_at || null;
    }
    res.json({ ok: true, endsAt });
  }));
  router.post('/keep', need, auth.requireMember, slow, route(async (req, res) => {
    const [s] = await mine(req.uid);
    await paddle.keep(s.id).catch((err) => { throw down('keep', err); });
    res.json({ ok: true });
  }));
  // Card change and invoices, on Paddle's pages. The address works for a short time only, so it is never stored.
  router.post('/portal', need, auth.requireMember, slow, route(async (req, res) => {
    const [s] = await mine(req.uid);
    if (!s.customerId) throw new ApiError(404, 'NO_SUBSCRIPTION', 'Aktif bir aboneliğin yok.');
    const { urls } = await paddle.portal(s.customerId, s.id).catch((err) => { throw down('portal', err); });
    // Paddle knows people by e-mail. If two accounts share a customer, show this subscription only.
    const shared = (await subs.where('customerId', '==', s.customerId).get()).docs.some((d) => d.data().uid !== req.uid);
    res.json({ ok: true, url: shared ? urls.subscriptions?.[0]?.update_subscription_payment_method : urls.general?.overview });
  }));

  return { closeAccount, forget, isPro, router, webhook };
}

module.exports = { createBilling, summary, worth };
