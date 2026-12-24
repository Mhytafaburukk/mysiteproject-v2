// Pro subscriptions against the documented shape of Paddle's events. Nothing here talks to Paddle.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { test } = require('node:test');
const { setup, startServer, settings } = require('./helpers');
const { loadConfig } = require('../src/config');

const t = setup();
const { api, data, member, post } = t;
const SECRET = 'pdl_ntfset_secret';
const DAY = 86_400_000;
const at = (days = 0) => new Date(t.clock + days * DAY).toISOString();
let n = 0;

function deliver(event, { secret = SECRET, ts = Math.floor(t.clock / 1000), header, body = JSON.stringify(event) } = {}) {
  const h1 = crypto.createHmac('sha256', secret).update(`${ts}:${body}`).digest('hex');
  return api('POST', '/api/billing/webhook', { body, headers: header === null ? {} : { 'Paddle-Signature': header || `ts=${ts};h1=${h1}` } });
}
const event = (type, body, when = at()) => ({ event_id: `evt_${n += 1}`, event_type: type, occurred_at: when, notification_id: `ntf_${n}`, data: body });
const sub = (id, custom, over = {}) => ({
  id, status: 'active', customer_id: `ctm_${id}`, custom_data: custom, current_billing_period: { starts_at: at(), ends_at: at(30) },
  scheduled_change: null, items: [{ price: { id: 'pri_month' } }], ...over,
});
const payment = (id, subId) => ({ id, status: 'completed', subscription_id: subId });
const refund = (txn, subId, over = {}) => ({ id: `adj_${txn}`, action: 'refund', type: 'full', status: 'approved', transaction_id: txn, subscription_id: subId, ...over });
const asked = (path) => (t.s.state.paddle || []).filter((c) => c.path === path);
const pro = async (as) => (await api('GET', '/api/ai/trial-status', { as })).data.isPro;

/** Opens a checkout like the Pro page and returns the account with the custom data Paddle will send back. */
async function buyer(name) {
  const a = await member(name);
  assert.equal((await post('/api/billing/checkout', { plan: 'month' }, { as: a })).transactionId, 'txn_1');
  return { a, custom: asked('/transactions').at(-1).body.custom_data, id: `sub_${name.toLowerCase()}` };
}
async function subscriber(name) {
  const b = await buyer(name);
  assert.equal((await deliver(event('subscription.created', sub(b.id, b.custom)))).result, 'applied');
  await deliver(event('transaction.completed', payment(`txn_${b.id}`, b.id)));
  assert.equal(await pro(b.a), true);
  return b;
}

test('prices come from Paddle; keys stay on the server', async () => {
  const res = await api('GET', '/api/billing/plans');
  assert.deepEqual([res.data.available, res.data.plans.map((p) => p.total), res.data.clientToken], [true, ['€4.99', '€39.99'], 'test_client']);
  assert.ok(!JSON.stringify(res.data).includes('pdl_'));
});

test('purchase: bound to the session, Pro only after the signed webhook', async () => {
  assert.equal((await post('/api/billing/checkout', { plan: 'month' })).status, 401);
  const victim = await member('Kurban');
  const a = await member('Alan');
  await post('/api/billing/checkout', { plan: 'year', uid: victim.uid, custom_data: { uid: victim.uid } }, { as: a });
  const sent = asked('/transactions').at(-1).body;
  assert.deepEqual([sent.custom_data.uid, sent.items[0].price_id], [a.uid, 'pri_year'], 'a uid in the request is ignored');
  assert.equal((await post('/api/billing/checkout', { plan: 'pri_month' }, { as: a })).code, 'UNKNOWN_PLAN');
  assert.equal(await pro(a), false, 'opening the checkout gives nothing');
  assert.equal((await deliver(event('subscription.created', sub('sub_alan', sent.custom_data, { items: [{ price: { id: 'pri_year' } }] })))).result, 'applied');
  assert.deepEqual([await pro(a), await pro(victim)], [true, false]);
  const doc = await data('subscriptions', a.uid);
  assert.deepEqual([doc.isPro, doc.proPlan, doc.status, doc.renewsAt], [true, 'year', 'active', at(30)]);
  assert.equal((await data('users', 'Alan')).isPro, true, 'badge on the profile');
  assert.equal((await post('/api/billing/checkout', { plan: 'month' }, { as: a })).code, 'ALREADY_SUBSCRIBED');
  assert.equal((await post('/api/ai/groq/chat', { messages: [{ role: 'user', content: 'Hi' }], feature: 'translate' }, { as: a })).status, 200, 'Pro tools open');
  assert.ok((await post('/api/ai/gemini/generate', { body: { contents: [{ parts: [{ text: 'x' }] }] } }, { as: a })).data.candidates);
});

test('forged webhooks change nothing', async () => {
  const { a, custom, id } = await buyer('Sahte');
  const e = event('subscription.created', sub(id, custom));
  const good = JSON.stringify(e);
  const ts = Math.floor(t.clock / 1000);
  const h1 = crypto.createHmac('sha256', SECRET).update(`${ts}:${good}`).digest('hex');
  for (const [name, opt] of Object.entries({
    'no signature': { header: null }, 'wrong secret': { secret: 'pdl_ntfset_other' }, 'changed body': { header: `ts=${ts};h1=${h1}`, body: good.replace('active', 'trialing') },
    'old delivery': { ts: ts - 3600 }, 'garbage': { header: 'ts=1;h1=zz' }, 'empty h1': { header: `ts=${ts};h1=` },
  })) assert.deepEqual([(await deliver(e, opt)).status, await pro(a)], [401, false], name);
  assert.equal((await deliver(e, { header: `ts=${ts};h1=${'0'.repeat(64)};h1=${h1}` })).result, 'applied', 'two signatures while the secret changes');
});

test('a paid checkout cannot be pointed at, or opened for, someone else', async () => {
  const { a, custom } = await buyer('Hedef');
  const b = await member('Saldirgan');
  for (const bad of [null, { uid: b.uid }, { uid: b.uid, proof: custom.proof }, { uid: b.uid, proof: 'x' }]) {
    assert.equal((await deliver(event('subscription.created', sub(`sub_x${n}`, bad)))).result, 'ignored');
  }
  assert.equal((await deliver(event('subscription.created', sub('sub_cheap', custom, { items: [{ price: { id: 'pri_other' } }] })))).result, 'ignored', 'another product is not Pro');
  assert.deepEqual([await pro(a), await pro(b)], [false, false]);
  // No route of this server accepts Pro from a user.
  for (const [m, p] of [['POST', '/api/billing/webhook'], ['POST', '/api/billing/activate'], ['PATCH', '/api/users/Saldirgan'], ['POST', '/api/subscriptions']]) {
    assert.ok((await api(m, p, { as: b, body: { isPro: true, uid: b.uid } })).status >= 400, p);
  }
  assert.equal(await pro(b), false);
});

test('repeated and late events do no harm', async () => {
  const { a, custom, id } = await buyer('Tekrar');
  const first = event('subscription.created', sub(id, custom), at(0));
  const cancel = event('subscription.updated', sub(id, custom, { scheduled_change: { action: 'cancel', effective_at: at(30) } }), at(0.02));
  const middle = event('subscription.activated', sub(id, custom), at(0.01));
  assert.equal((await deliver(first)).result, 'applied');
  assert.equal((await deliver(first)).result, 'repeated');
  assert.equal((await deliver(cancel)).result, 'applied');
  assert.equal((await deliver(middle)).result, 'ignored', 'older than what is known');
  assert.equal((await data('subscriptions', a.uid)).endsAt, at(30));
  // The same event many times at once.
  const e = event('subscription.updated', sub(id, custom), at(0.03));
  const results = (await Promise.all(Array.from({ length: 5 }, () => deliver(e)))).map((r) => r.result).sort();
  assert.deepEqual(results, ['applied', 'repeated', 'repeated', 'repeated', 'repeated']);
  // The end arrives before an older update.
  await deliver(event('subscription.canceled', sub(id, custom, { status: 'canceled', current_billing_period: null }), at(0.05)));
  assert.equal((await deliver(event('subscription.updated', sub(id, custom), at(0.04)))).result, 'ignored');
  assert.equal((await deliver(event('subscription.updated', sub(id, custom), at(0.06)))).result, 'ignored', 'cancelled for good');
  assert.equal(await pro(a), false);
});

test('cancel: Pro until the end of the period; it can be taken back', async () => {
  const { a, custom, id } = await subscriber('Iptal');
  assert.equal((await post('/api/billing/cancel', {}, { as: a })).endsAt, '2027-01-24T12:00:00Z');
  assert.equal(asked(`/subscriptions/${id}/cancel`).at(-1).body.effective_from, 'next_billing_period');
  await deliver(event('subscription.updated', sub(id, custom, { scheduled_change: { action: 'cancel', effective_at: at(30) } }), at(0.001)));
  assert.deepEqual([await pro(a), (await data('subscriptions', a.uid)).renewsAt], [true, null]);
  assert.equal((await post('/api/billing/keep', {}, { as: a })).ok, true);
  assert.deepEqual(asked(`/subscriptions/${id}`).at(-1), { method: 'PATCH', path: `/subscriptions/${id}`, body: { scheduled_change: null }, key: 'Bearer pdl_sdbx_apikey_x' });
  await deliver(event('subscription.updated', sub(id, custom), at(0.002)));
  assert.equal((await data('subscriptions', a.uid)).endsAt, null);
  await deliver(event('subscription.updated', sub(id, custom, { scheduled_change: { action: 'cancel', effective_at: at(30) } }), at(0.003)));
  const start = t.clock;
  t.clock = start + 29.9 * DAY; assert.equal(await pro(a), true, 'last day');
  t.clock = start + 30.1 * DAY; assert.equal(await pro(a), false, 'over, even if no event arrives');
  const other = await member('Abonesiz');
  for (const p of ['cancel', 'keep', 'portal']) assert.equal((await post(`/api/billing/${p}`, {}, { as: other })).code, 'NO_SUBSCRIPTION');
});

test('renewal and failed payment', async () => {
  const { a, custom, id } = await subscriber('Yenile');
  const start = t.clock;
  const period = { starts_at: at(30), ends_at: at(60) };
  t.clock = start + 30.2 * DAY;
  assert.equal(await pro(a), true, 'the renewal event may be a little late');
  await deliver(event('subscription.updated', sub(id, custom, { current_billing_period: period })));
  t.clock = start + 45 * DAY; assert.equal(await pro(a), true, 'renewed');
  t.clock = start + 60 * DAY;
  const next = { starts_at: period.ends_at, ends_at: new Date(start + 90 * DAY).toISOString() };
  await deliver(event('subscription.past_due', sub(id, custom, { status: 'past_due', current_billing_period: next })));
  assert.deepEqual([await pro(a), (await data('subscriptions', a.uid)).status], [true, 'past_due'], 'time to fix the card');
  t.clock = start + 65 * DAY;
  await deliver(event('subscription.updated', sub(id, custom, { status: 'past_due', current_billing_period: next })));
  t.clock = start + 67.5 * DAY; assert.equal(await pro(a), false, 'a week without payment, counted from the first failure');
  await deliver(event('subscription.updated', sub(id, custom, { current_billing_period: next })));
  assert.equal(await pro(a), true, 'paid after all');
  await deliver(event('subscription.paused', sub(id, custom, { status: 'paused', current_billing_period: null }), at(0.01)));
  assert.equal(await pro(a), false, 'paused by Paddle after the last attempt');
});

test('refund and chargeback', async () => {
  const { a, custom, id } = await subscriber('Iade');
  const txn = `txn_${id}`;
  for (const over of [{ status: 'pending_approval' }, { status: 'rejected' }, { type: 'partial' }, { action: 'credit' }]) {
    assert.equal((await deliver(event('adjustment.created', refund(txn, id, over)))).result, 'ignored');
  }
  assert.equal(await pro(a), true, 'not approved or only in part');
  const start = t.clock;
  t.clock = start + 30 * DAY;
  await deliver(event('subscription.updated', sub(id, custom)));
  await deliver(event('transaction.completed', payment('txn_second', id)));
  assert.equal((await deliver(event('adjustment.updated', refund(txn, id)))).result, 'ignored');
  assert.equal(await pro(a), true, 'an earlier month was paid back, this one was not');
  // Paddle cannot be reached: the event stays open and is delivered again.
  const e = event('adjustment.updated', refund('txn_second', id));
  t.s.state.paddleDown = true;
  assert.equal((await deliver(e)).status, 500);
  t.s.state.paddleDown = false;
  assert.equal((await deliver(e)).result, 'applied');
  assert.equal(asked(`/subscriptions/${id}/cancel`).at(-1).body.effective_from, 'immediately', 'nothing is charged again');
  assert.deepEqual([await pro(a), (await data('subscriptions', a.uid)).status], [false, 'refunded']);
  await deliver(event('subscription.updated', sub(id, custom), at(0.01)));
  assert.equal(await pro(a), false, 'an update for the refunded period does not bring Pro back');
  const c = await subscriber('Itiraz');
  await deliver(event('adjustment.created', refund(`txn_${c.id}`, c.id, { action: 'chargeback' })));
  assert.equal(await pro(c.a), false);
});

test('deleting an account cancels first, and does nothing when that fails', async () => {
  const { a, custom, id } = await subscriber('Silinen');
  t.s.state.paddleDown = true;
  const failed = await api('DELETE', '/api/account', { as: a });
  t.s.state.paddleDown = false;
  assert.deepEqual([failed.status, failed.code, t.s.accounts.includes(a)], [502, 'SUBSCRIPTION_CANCEL_FAILED', true]);
  assert.ok(await data('users', 'Silinen'));
  assert.equal((await api('DELETE', '/api/account', { as: a })).deleted, true);
  assert.equal(asked(`/subscriptions/${id}/cancel`).at(-1).body.effective_from, 'immediately');
  await deliver(event('subscription.canceled', sub(id, custom, { status: 'canceled' }), at(0.01)));
  assert.equal(await data('subscriptions', a.uid), undefined, 'nothing comes back');
  assert.equal((await data('billing_subscriptions', id)).uid, null);
  // Paid in a window that was still open while the account was deleted.
  assert.equal((await deliver(event('subscription.created', sub('sub_late', custom)))).result, 'ignored');
  assert.equal(asked('/subscriptions/sub_late/cancel').length, 1, 'the late subscription is stopped');
});

test('manage: payment details open at Paddle', async () => {
  const { a, custom } = await subscriber('Yonet');
  assert.equal((await post('/api/billing/portal', {}, { as: a })).url, 'https://portal.example/all');
  const b = await buyer('Ortak');
  await deliver(event('subscription.created', sub(b.id, b.custom, { customer_id: 'ctm_sub_yonet' })));
  assert.equal((await post('/api/billing/portal', {}, { as: b.a })).url, 'https://portal.example/one', 'invoices of another account stay hidden');
  assert.ok(custom.proof.length === 64);
});

test('without Paddle settings the server runs and says so', async () => {
  for (const over of [{ PADDLE_API_KEY: '' }, { PADDLE_API_KEY: 'pdl_live_apikey_x' }, { PADDLE_CLIENT_TOKEN: 'live_x' }]) assert.equal(loadConfig(settings(over)).paddle, null);
  const s = await startServer({ env: { PADDLE_API_KEY: '' }, accounts: t.s.accounts });
  assert.deepEqual((await s.api('GET', '/api/billing/plans')).data, { ok: true, available: false, proDaily: { chat: 300, whisper: 100, tts: 60, gemini: 60 } });
  assert.equal((await s.api('POST', '/api/billing/webhook', { body: {} })).code, 'BILLING_NOT_CONFIGURED');
  assert.equal((await s.api('GET', '/health')).ok, true);
  s.close();
});

t.checkLogs();
