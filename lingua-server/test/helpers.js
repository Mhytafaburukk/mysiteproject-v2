// Test doubles: Firestore is the local emulator, everything else is in memory. No live service is used.
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8789';
if (!/^(127\.0\.0\.1|localhost):/.test(process.env.FIRESTORE_EMULATOR_HOST)) throw new Error('Tests run against a local emulator only');
const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { createApp } = require('../src/app');
const { loadConfig } = require('../src/config');

// Each test file has its own project, and so its own data, in the same emulator.
const PROJECT = process.env.TEST_PROJECT || `lingua-test-${process.pid}`;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

function settings(over = {}) {
  return {
    FIREBASE_PROJECT_ID: PROJECT,
    FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({ project_id: PROJECT, client_email: 'x@example.com', private_key: 'x' }),
    FIREBASE_WEB_API_KEY: 'web-key', WEB_APP_URL: 'https://site.example/app/', HASH_SECRET: 'h'.repeat(40),
    BREVO_API_KEY: 'brevo-key', BREVO_SENDER_EMAIL: 'Lingua <noreply@site.example>', GROQ_API_KEYS: 'groq-1,groq-2', GEMINI_API_KEY: 'gemini-key',
    PUBLIC_SERVER_URL: 'https://api.example',
    PADDLE_API_KEY: 'pdl_sdbx_apikey_x', PADDLE_WEBHOOK_SECRET: 'pdl_ntfset_secret', PADDLE_CLIENT_TOKEN: 'test_client', PADDLE_PRICE_MONTHLY: 'pri_month', PADDLE_PRICE_YEARLY: 'pri_year', ...over,
  };
}

/** Firebase Auth in memory. accounts: { uid, email, password, verified } */
function fakeAuth(accounts) {
  const fail = (code) => Object.assign(new Error(code), { code });
  const record = (a) => ({ uid: a.uid, email: a.email, emailVerified: a.verified, metadata: { creationTime: 'c', lastSignInTime: 'l' } });
  const must = (a) => { if (!a) throw fail('auth/user-not-found'); return a; };
  const free = (email, uid) => { if (accounts.some((a) => a.email === email && a.uid !== uid)) throw fail('auth/email-already-exists'); };
  return {
    async verifyIdToken(jwt) {
      const c = JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url'));
      return { ...c, uid: must(accounts.find((a) => a.uid === c.sub)).uid };
    },
    async getUser(uid) { return record(must(accounts.find((a) => a.uid === uid))); },
    async getUserByEmail(email) { return record(must(accounts.find((a) => a.email === email))); },
    async createUser({ uid, email, password, emailVerified }) {
      free(email); accounts.push({ uid, email, password, verified: emailVerified }); return { uid };
    },
    async updateUser(uid, { email, password, emailVerified }) {
      const a = must(accounts.find((x) => x.uid === uid));
      if (email) free(email, uid);
      if (email && email !== a.email) a.sessions = (a.sessions || 0) + 1; // Firebase ends existing sessions
      Object.assign(a, email && { email }, password && { password }, emailVerified !== undefined && { verified: emailVerified });
    },
    async createCustomToken(uid) { return `custom:${uid}`; },
    async deleteUser(uid) { accounts.splice(accounts.indexOf(must(accounts.find((a) => a.uid === uid))), 1); },
    async listUsers() { return { users: accounts.map(record) }; },
  };
}

const tokenFor = (a) => `${b64({ alg: 'none', typ: 'JWT' })}.${b64({
  sub: a.uid, email: a.email, email_verified: a.verified, firebase: { sign_in_provider: a.email ? 'password' : 'anonymous' },
})}.`;

/** Paddle's sandbox: answers in the documented shape and remembers what was asked. */
function paddle(u, init, json, state) {
  const body = init.body ? JSON.parse(init.body) : null;
  (state.paddle ||= []).push({ method: init.method, path: u.pathname, body, key: init.headers.Authorization });
  if (state.paddleDown) return json({ error: { type: 'api_error', code: 'internal_error' } }, 500);
  const price = (id, interval, amount) => ({ price: { id, billing_cycle: { interval, frequency: 1 }, unit_price: { amount, currency_code: 'EUR' } }, totals: { total: amount }, formatted_totals: { total: `€${Number(amount) / 100}` } });
  if (u.pathname === '/pricing-preview') return json({ data: { currency_code: 'EUR', details: { line_items: [price('pri_month', 'month', '499'), price('pri_year', 'year', '3999')] } } });
  if (u.pathname === '/transactions') return json({ data: { id: 'txn_1', status: 'draft', custom_data: body.custom_data } }, 201);
  if (u.pathname.endsWith('/cancel')) {
    if (state.paddleCanceled) return json({ error: { type: 'request_error', code: 'subscription_is_canceled_action_invalid' } }, 400);
    return json({ data: { status: body.effective_from === 'immediately' ? 'canceled' : 'active', scheduled_change: body.effective_from === 'immediately' ? null : { action: 'cancel', effective_at: '2027-01-24T12:00:00Z' } } });
  }
  if (u.pathname.endsWith('/portal-sessions')) return json({ data: { urls: { general: { overview: 'https://portal.example/all' }, subscriptions: [{ update_subscription_payment_method: 'https://portal.example/one' }] } } }, 201);
  return json({ data: {} });
}

/** Answers for Brevo, Firebase's password check, Groq and Gemini. */
function fakeFetch({ accounts, mails, calls = [], state = {} }) {
  const chat = JSON.stringify({ reply: 'Sure! What would you like to order today?', completedTaskIds: [], allTasksCompleted: false, userMistakes: [], userTranscript: 'hello there' });
  return async (url, init = {}) => {
    const u = new URL(url);
    calls.push({ url, init });
    const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    if (u.host === 'api.brevo.com') {
      if (state.mailStatus) return json({ message: 'no' }, state.mailStatus);
      const m = JSON.parse(init.body);
      const link = m.htmlContent.match(/href="([^"]*#\/verify[^"]*)"/)?.[1].replace(/&amp;/g, '&') || '';
      mails.push({ to: m.to[0].email, subject: m.subject, html: m.htmlContent, text: m.textContent, sender: m.sender, link, code: m.textContent.match(/\b\d{6}\b/)?.[0] || '' });
      return json({ messageId: 'x' }, 201);
    }
    if (u.host === 'identitytoolkit.googleapis.com') {
      const { email, password } = JSON.parse(init.body);
      return accounts.some((a) => a.email === email && a.password === password) ? json({ localId: 'x' }) : json({ error: { message: 'INVALID_LOGIN_CREDENTIALS' } }, 400);
    }
    if (u.host === 'api.groq.com') {
      if (state.badKey && init.headers.Authorization.endsWith(state.badKey)) return json({}, 401);
      if (state.groqDown?.(init)) return json({ error: { code: 'model_decommissioned' } }, 400);
      if (u.pathname.endsWith('/transcriptions')) return json({ text: 'hello there', language: 'english' });
      if (u.pathname.endsWith('/speech')) return new Response(Buffer.from('RIFF'));
      return json({ choices: [{ message: { content: state.groqSays?.(JSON.parse(init.body)) ?? chat } }] });
    }
    if (u.host === 'sandbox-api.paddle.com') return paddle(u, init, json, state);
    if (u.host === 'generativelanguage.googleapis.com') return json({ candidates: [{ content: { parts: [{ text: 'hi' }] } }] });
    throw new Error(`Unexpected request to ${u.host}`);
  };
}

function database() {
  if (!getApps().length) initializeApp({ projectId: PROJECT });
  return getFirestore();
}

/** Starts the real server on a free port with the doubles above. */
async function startServer({ env = {}, accounts = [], mails = [], calls = [], state = {}, now } = {}) {
  const db = database();
  const adminAuth = fakeAuth(accounts);
  const allEnv = settings(env);
  const app = createApp({
    config: loadConfig(allEnv), db, adminAuth, env: allEnv, now, fetchImpl: fakeFetch({ accounts, mails, calls, state }), validateEmail: async () => ({ valid: true }),
  });
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const url = `http://127.0.0.1:${server.address().port}`;
  let ip = 0;
  async function api(method, path, { body, as, headers = {}, from = `10.0.${Math.floor((ip += 1) / 250)}.${ip % 250}` } = {}) {
    const res = await fetch(url + path, {
      method,
      headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': from, ...(as ? { Authorization: `Bearer ${tokenFor(as)}` } : {}), ...headers },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const text = await res.text();
    let data = {};
    try { data = JSON.parse(text); } catch { data = { text }; }
    return { ...data, data, status: res.status, headers: res.headers };
  }
  return { accounts, adminAuth, api, calls, db, mails, state, url, close: () => server.close() };
}

/** Shared start of a test file: server, movable clock, and helpers to sign people up. */
function setup() {
  const { after, before, test } = require('node:test');
  const assert = require('node:assert/strict');
  const PASS = 'cok-gizli-sifre-9';
  const logs = [];
  for (const k of ['log', 'warn', 'error']) console[k] = (...a) => logs.push(a.join(' '));
  const t = { PASS, clock: Date.now() };
  before(async () => { t.s = await startServer({ now: () => t.clock }); });
  after(() => t.s.close());
  t.api = (...a) => t.s.api(...a);
  t.post = (path, body, opt) => t.api('POST', path, { body, ...opt });
  t.start = (email) => t.post('/api/signup/start', { email, lang: 'tr' });
  t.lastMail = (email) => t.s.mails.filter((m) => m.to === email).at(-1);
  t.linkParts = (m) => Object.fromEntries(new URLSearchParams(m.link.split('?')[1]));
  t.data = async (col, id) => (await t.s.db.collection(col).doc(id).get()).data();
  t.permit = async (email) => {
    const { challengeId } = await t.start(email);
    return (await t.post('/api/signup/verify', { challengeId, code: t.lastMail(email).code })).grant;
  };
  t.member = async (username, email = `${username.toLowerCase()}@m.co`) => {
    const res = await t.post('/api/signup/complete', { grant: await t.permit(email), email, username, password: PASS });
    assert.equal(res.status, 201);
    return t.s.accounts.find((a) => a.email === email);
  };
  t.checkLogs = () => test('logs contain no password, code, token or e-mail', () => {
    const text = logs.join('\n');
    assert.ok(logs.length > 30);
    assert.ok(!text.includes(PASS) && !/@(test\.dev|m\.co)/.test(text) && !text.includes('h'.repeat(40)));
    for (const m of t.s.mails.filter((x) => x.code)) assert.ok(!text.includes(`"${m.code}"`) && !text.includes(t.linkParts(m).t));
    assert.ok(!/eyJ[\w-]+\./.test(text), 'no session tokens');
  });
  return t;
}

const clearDatabase = () => fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });

module.exports = { clearDatabase, settings, setup, startServer, tokenFor };
