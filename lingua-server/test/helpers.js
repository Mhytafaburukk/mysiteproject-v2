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
    PUBLIC_SERVER_URL: 'https://api.example', ...over,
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
      if (u.pathname.endsWith('/transcriptions')) return json({ text: 'hello there', language: 'english' });
      if (u.pathname.endsWith('/speech')) return new Response(Buffer.from('RIFF'));
      return json({ choices: [{ message: { content: chat } }] });
    }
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
