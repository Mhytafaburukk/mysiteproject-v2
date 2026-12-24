// Drives public/app in headless Chrome against an in-process fake of Firebase and the
// Render backend. No live service is contacted.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..', '..');
// Usage: node tests/e2e.mjs [screenshotDir] [stepsFile]
const shots = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'lingua-shots-'));
fs.mkdirSync(shots, { recursive: true });
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Encryption functions exactly as written in the mobile app (override with MOBILE_SRC).
const mobileFile = process.env.MOBILE_SRC || path.join(here, '..', 'src', 'services', 'firebaseService.js');
const mobileSrc = fs.readFileSync(mobileFile, 'utf8');
const cryptoBlock = mobileSrc
  .slice(mobileSrc.indexOf('let CryptoJS = null;'), mobileSrc.indexOf('// Default AI tutors'))
  .replace('export function', 'function');
const mobile = new Function('require', `${cryptoBlock}; return { encryptContent, decryptContent };`)(require);

/* ---------- fake backend ---------- */
const ME = 'WebTester';
const PEER = 'Ayşe';
const PAIR = [ME, PEER].sort().join('___');
const PASSWORD = 'dogru-sifre';
const now = Date.now();
const user = (username, extra) => ({
  username, uid: `uid_${username.toLowerCase()}`, knownWords: 40, isOnline: true, lastActiveAt: now,
  nativeLang: 'tr', learningLang: 'en', bio: 'Merhaba', showInCommunity: true, followers: [], following: [], ...extra,
});
const users = {
  [ME]: user(ME, { firebaseUid: 'fb_me' }),
  [PEER]: user(PEER, { firebaseUid: 'fb_peer', nativeLang: 'en', learningLang: 'tr' }),
  ProUser: user('ProUser', { firebaseUid: 'fb_pro', isPro: true, nativeLang: 'en', learningLang: 'tr' }),
};
const messages = [{
  id: 'm1', pairId: PAIR, sender: PEER, receiver: ME, senderId: 'fb_peer', receiverId: 'fb_me', messageType: 'text',
  content: mobile.encryptContent('Mobilden selam 👋', PAIR), createdAt: new Date(now - 60000).toISOString(),
}];
const calls = [];
let quotaExhausted = false;
const billing = {}; // { on, doc, onCancel, onKeep }: what the billing routes and subscriptions/{uid} say
const ai = {}; // { down } or { answer } changes what the AI route says

const enc = (v) => {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(enc) } };
  if (typeof v === 'object') return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
  return { stringValue: String(v) };
};
const dec = (v) => ('integerValue' in v ? Number(v.integerValue) : 'arrayValue' in v ? (v.arrayValue.values || []).map(dec) : Object.values(v)[0]);
const base = 'projects/linguaweb-16d32/databases/(default)/documents';
const toDoc = (col, id, data) => ({ name: `${base}/${col}/${encodeURIComponent(id)}`, fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, enc(v)])) });
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
// With FIRESTORE_EMULATOR=host:port, Firestore traffic goes to the emulator, which enforces firestore.web.rules.
const emulator = process.env.FIRESTORE_EMULATOR || '';
const accounts = []; // { uid, email, password, verified }
const mails = []; // what the real server handed to (fake) Brevo
let api = null; // the real lingua-server, used together with the emulator
const accountToken = (a) => {
  const iat = Math.floor(Date.now() / 1000);
  const claims = { iss: 'https://securetoken.google.com/linguaweb-16d32', aud: 'linguaweb-16d32', sub: a.uid, user_id: a.uid, session: a.sessions || 0, auth_time: iat, iat, exp: iat + 3600, firebase: { identities: {}, sign_in_provider: a.email ? 'password' : 'anonymous' } };
  if (a.email) Object.assign(claims, { email: a.email, email_verified: a.verified });
  return `${b64u({ alg: 'none', typ: 'JWT' })}.${b64u(claims)}.`;
};
const uidOf = (jwt) => JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url')).sub;
function authBackend(u, json, body) {
  const refresh = (a) => `${a.uid}#${a.sessions || 0}`; // changes when the server changes the e-mail
  const session = (a) => [200, { idToken: accountToken(a), refreshToken: refresh(a), localId: a.uid, email: a.email, expiresIn: '3600' }];
  if (u.host === 'securetoken.googleapis.com') {
    const a = accounts.find((x) => refresh(x) === new URLSearchParams(body).get('refresh_token'));
    return a ? [200, { id_token: accountToken(a), access_token: accountToken(a), refresh_token: refresh(a), expires_in: '3600', user_id: a.uid }] : [400, { error: { message: 'TOKEN_EXPIRED' } }];
  }
  const action = u.pathname.split(':')[1];
  if (action === 'signInWithPassword') {
    const a = accounts.find((x) => x.email === json.email && x.password === json.password);
    return a ? session(a) : [400, { error: { message: 'INVALID_LOGIN_CREDENTIALS' } }];
  }
  if (action === 'signInWithCustomToken') return session(accounts.find((x) => `custom:${x.uid}` === json.token));
  const claims = json?.idToken && JSON.parse(Buffer.from(json.idToken.split('.')[1], 'base64url'));
  if (claims && claims.session !== (accounts.find((a) => a.uid === claims.sub)?.sessions || 0)) return [400, { error: { message: 'TOKEN_EXPIRED' } }];
  const at = json?.idToken ? accounts.findIndex((a) => a.uid === uidOf(json.idToken)) : -1;
  if (action === 'lookup' && at >= 0) return [200, { users: [{ localId: accounts[at].uid, email: accounts[at].email, emailVerified: accounts[at].verified }] }];
  return [400, { error: { message: 'OPERATION_NOT_ALLOWED' } }];
}
const token = () => {
  const iat = Math.floor(Date.now() / 1000);
  return `${b64u({ alg: 'RS256' })}.${b64u({ sub: 'fb_me', user_id: 'fb_me', email: 'web@test.dev', email_verified: true, iat, exp: iat + 3600 })}.x`;
};

function backend(method, url, body, headers = {}) {
  const u = new URL(url);
  const json = body ? (() => { try { return JSON.parse(body); } catch { return null; } })() : null;
  calls.push({ method, host: u.host, path: decodeURIComponent(u.pathname), json, body, auth: headers.Authorization || headers.authorization || '' });
  if (emulator && /^(identitytoolkit|securetoken)\./.test(u.host)) return authBackend(u, json, body);
  if (u.host === 'identitytoolkit.googleapis.com') {
    if (u.pathname.endsWith('signInWithPassword')) {
      if (json.email !== 'web@test.dev' || json.password !== PASSWORD) return [400, { error: { code: 400, message: 'INVALID_LOGIN_CREDENTIALS' } }];
      return [200, { idToken: token(), refreshToken: 'r', localId: 'fb_me', email: json.email, expiresIn: '3600' }];
    }
    if (u.pathname.endsWith('lookup')) return [200, { users: [{ localId: 'fb_me', email: 'web@test.dev', emailVerified: true }] }];
    return [400, { error: { message: 'OPERATION_NOT_ALLOWED' } }];
  }
  if (u.host === 'securetoken.googleapis.com') return [200, { id_token: token(), access_token: token(), refresh_token: 'r', expires_in: '3600', user_id: 'fb_me' }];
  if (u.host === 'firestore.googleapis.com') {
    if (u.pathname.includes('/Listen/') || u.pathname.includes('/Write/')) return [503, {}];
    if (quotaExhausted) return [429, { error: { status: 'RESOURCE_EXHAUSTED' } }];
    if (u.pathname.endsWith(':runQuery')) {
      const q = json.structuredQuery;
      const col = q.from[0].collectionId;
      const f = q.where?.fieldFilter ? [q.where] : q.where?.compositeFilter?.filters || [];
      const rows = (col === 'users' ? Object.values(users).map((d) => [d.username, d]) : col === 'messages' ? messages.map((d) => [d.id, d]) : [])
        .filter(([, d]) => f.every(({ fieldFilter: { field, value } }) => d[field.fieldPath] === dec(value)));
      return [200, rows.length ? rows.map(([id, d]) => ({ document: toDoc(col, id, d) })) : [{ readTime: 'x' }]];
    }
    const [col, id] = decodeURIComponent(u.pathname.split('/documents/')[1] || '').split('/');
    if (method === 'POST' && col === 'messages') {
      const data = Object.fromEntries(Object.entries(json.fields).map(([k, v]) => [k, dec(v)]));
      data.id = `m${messages.length + 1}`;
      messages.push(data);
      return [200, toDoc(col, data.id, data)];
    }
    if (col === 'users' && id && method === 'GET') return users[id] ? [200, toDoc(col, id, users[id])] : [404, {}];
    if (col === 'subscriptions' && method === 'GET' && billing.doc) return [200, toDoc(col, id, billing.doc)];
    if (method === 'GET') return id ? [404, {}] : [200, { documents: [] }];
    return [200, toDoc(col, id || 'x', {})];
  }
  const reply = JSON.stringify({ reply: 'Sure! What would you like to order today?', completedTaskIds: [], allTasksCompleted: false, userMistakes: [], userTranscript: 'hello there' });
  if (u.host === 'api.groq.com') {
    if (u.pathname.endsWith('/models')) return [200, { data: [{ id: 'openai/gpt-oss-120b' }] }];
    if (u.pathname.endsWith('/transcriptions')) return [200, { text: 'hello there', language: 'english' }];
    if (u.pathname.endsWith('/completions')) return [200, { choices: [{ message: { content: json?.response_format ? reply : 'Groq says hi!' } }] }];
    return [404, {}];
  }
  if (u.host === 'linguaweb.onrender.com') {
    if (u.pathname === '/api/ai/groq/chat' && ai.over) return [429, { ok: false, code: 'PRACTICE_TRIAL_EXCEEDED', error: 'x', practiceTrial: { used: 4, limit: 4, remaining: 0, exhausted: true } }];
    if (u.pathname === '/api/ai/groq/chat' && ai.care && json?.care) return [200, { ok: true, support: true, content: JSON.stringify({ reply: ai.care, needsSupport: true }) }];
    if (u.pathname === '/api/ai/groq/chat' && ai.down) return [502, { ok: false, code: 'AI_UNAVAILABLE', error: 'x' }];
    if (u.pathname === '/api/ai/groq/chat' && ai.answer) return [200, { ok: true, content: JSON.stringify(ai.answer), ...(ai.farewell !== undefined ? { farewell: ai.farewell } : {}), practiceTrial: { used: (ai.used = (ai.used || 0) + 1), limit: 4, remaining: 4 - ai.used } }];
    if (u.pathname === '/api/ai/groq/chat') return [200, { ok: true, content: reply, text: reply, choices: [{ message: { content: reply } }] }];
    if (u.pathname === '/api/auth/login-email') return json.username === ME && json.password === PASSWORD ? [200, { ok: true, email: 'web@test.dev' }] : [401, { ok: false, error: 'Kullanıcı adı/e-posta veya şifre hatalı.' }];
    if (u.pathname === '/api/community/users') return [200, { ok: true, users: Object.values(users) }];
    if (u.pathname === '/api/dm/signal') return [200, { ok: true, pairTs: 0, userTs: 0, serverNow: Date.now() }];
    if (u.pathname === '/api/ai/groq/whisper') return [200, { ok: true, text: 'hello there', language: 'english' }];
    if (u.pathname === '/api/ai/trial-status') return [200, { ok: true, used: 0, limit: 4, exhausted: false }];
    if (u.pathname === '/api/billing/plans') {
      const proDaily = { chat: 300, whisper: 100 };
      return [200, billing.on ? { ok: true, available: true, test: true, clientToken: 'test_x', proDaily, plans: [{ id: 'month', total: '€4.99', amount: 499 }, { id: 'year', total: '€39.99', amount: 3999 }] } : { ok: true, available: false, proDaily }];
    }
    if (u.pathname === '/api/billing/checkout') return [200, { ok: true, transactionId: 'txn_test' }];
    if (u.pathname === '/api/billing/cancel') { billing.onCancel?.(); return [200, { ok: true }]; }
    if (u.pathname === '/api/billing/keep') { billing.onKeep?.(); return [200, { ok: true }]; }
    if (u.pathname === '/health') return [200, { ok: true }];
    return [404, { ok: false }];
  }
  return null;
}

/* ---------- static host that follows vercel.json ---------- */
const routes = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8')).routes;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.ttf': 'font/ttf', '.ico': 'image/x-icon' };
const missing = [];
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  let file = '';
  for (const { src, dest } of routes) {
    const m = url.match(new RegExp(`^${src}$`));
    if (m) { file = path.join(root, dest.replace(/\$(\d)/g, (_, i) => m[i] || '')); break; }
  }
  if (!file || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { missing.push(url); res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const origin = `http://localhost:${server.address().port}`;
if (emulator) {
  process.env.FIRESTORE_EMULATOR_HOST = emulator;
  process.env.TEST_PROJECT = 'linguaweb-16d32';
  for (const k of ['log', 'warn']) { const print = console[k]; console[k] = (...a) => { if (!String(a[0]).startsWith('{"ts"')) print(...a); }; } // server log
  const { clearDatabase, startServer } = require('../../lingua-server/test/helpers.js');
  await clearDatabase();
  api = await startServer({ env: { WEB_APP_URL: `${origin}/app/` }, accounts, mails });
}

/* ---------- Chrome over CDP ---------- */
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lingua-chrome-'));
const chrome = spawn(CHROME, [
  '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--lang=tr',
  '--disable-web-security', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
  '--autoplay-policy=no-user-gesture-required',
  // Keep drawing frames when the display sleeps; screenshots otherwise wait forever.
  '--disable-gpu', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling',
  'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });
const wsUrl = await new Promise((resolve, reject) => {
  let text = '';
  chrome.stderr.on('data', (d) => { text += d; const m = text.match(/ws:\/\/\S+/); if (m) resolve(m[0]); });
  setTimeout(() => reject(new Error('Chrome did not start')), 15000).unref();
});
const port = new URL(wsUrl).port;
const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let seq = 0;
const waiting = new Map();
const errors = [];
const external = new Set();
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++seq;
  // A browser that stops answering must fail the run, not hang it.
  const timer = setTimeout(() => { waiting.delete(id); reject(new Error(`Browser did not answer ${method}`)); }, 30000);
  waiting.set(id, { resolve: (v) => { clearTimeout(timer); resolve(v); }, reject: (e) => { clearTimeout(timer); reject(e); } });
  ws.send(JSON.stringify({ id, method, params }));
});
ws.addEventListener('message', async ({ data }) => {
  const msg = JSON.parse(data);
  if (msg.id) {
    const w = waiting.get(msg.id);
    if (!w) return;
    waiting.delete(msg.id);
    return msg.error ? w.reject(new Error(msg.error.message)) : w.resolve(msg.result);
  }
  if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') errors.push(msg.params.args.map((a) => a.value || a.description).join(' ').slice(0, 400));
  if (msg.method === 'Fetch.requestPaused') {
    const { requestId, request } = msg.params;
    if (request.url.startsWith(origin) || /^(blob|data):/.test(request.url)) return send('Fetch.continueRequest', { requestId }).catch(() => {});
    let body = request.postData;
    if (request.hasPostData && !body) body = '';
    if (emulator && request.url.startsWith('https://firestore.googleapis.com/')) {
      calls.push({ method: request.method, host: 'firestore.googleapis.com', path: decodeURIComponent(new URL(request.url).pathname), body });
      return send('Fetch.continueRequest', { requestId, url: request.url.replace('https://firestore.googleapis.com', `http://${emulator}`) }).catch(() => {});
    }
    if (api && request.url.startsWith('https://linguaweb.onrender.com/')) {
      calls.push({ method: request.method, host: 'linguaweb.onrender.com', path: new URL(request.url).pathname, body });
      return send('Fetch.continueRequest', { requestId, url: request.url.replace('https://linguaweb.onrender.com', api.url) }).catch(() => {});
    }
    // IMAGES=1: public pictures (Unsplash, avatars) are loaded, for screenshots people look at.
    if (process.env.IMAGES && ['images.unsplash.com', 'api.dicebear.com'].includes(new URL(request.url).host)) return send('Fetch.continueRequest', { requestId }).catch(() => {});
    const reply = backend(request.method, request.url, body, request.headers);
    if (!reply) { external.add(new URL(request.url).host); return send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }).catch(() => {}); }
    return send('Fetch.fulfillRequest', {
      requestId, responseCode: reply[0],
      responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' }],
      body: Buffer.from(JSON.stringify(reply[1])).toString('base64'),
    }).catch(() => {});
  }
});
await send('Page.enable'); await send('Runtime.enable');
await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
const js = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const shot = async (name) => fs.writeFileSync(path.join(shots, `${name}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
const until = async (expression, label, ms = 9000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(80)) if (await js(expression).catch(() => false)) return;
  await shot('failure');
  throw new Error(`Timed out: ${label}\n${(await js('document.body.innerText')).slice(0, 700)}`);
};
const has = (text) => `document.body.innerText.includes(${JSON.stringify(text)})`;
const clickAt = async (finder, label) => {
  await until(`!!(${finder})`, label);
  // Wait until nothing (splash, modal, animation) covers the target.
  const find = `(() => { const e = ${finder}; if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); const x = r.x + r.width / 2, y = r.y + r.height / 2; const top = document.elementFromPoint(x, y); return top && (e.contains(top) || top.contains(e)) && top !== document.body ? [x, y] : null; })()`;
  await until(`!!${find}`, `${label} (covered)`);
  await sleep(120);
  const [x, y] = (await js(find)) || (await js(find.replace('? [x, y] : null', '? [x, y] : [x, y]')));
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
    await send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 });
    await sleep(30);
  }
};
const byText = (text) => `[...document.querySelectorAll('div,button,span,a')].filter((e) => e.textContent.trim() === ${JSON.stringify(text)} && e.offsetParent !== null && e.getBoundingClientRect().height > 0).at(-1)`;
const click = (text) => clickAt(byText(text), `button "${text}"`);
const type = async (selector, text) => {
  await until(`!!document.querySelector(${JSON.stringify(selector)})`, selector);
  await js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); e.focus(); e.select(); })()`);
  await send('Input.insertText', { text });
};
const open = async (hash) => { await js(`location.hash = ${JSON.stringify(hash)}`); await send('Page.reload'); await sleep(400); };

const ok = (cond, label) => { if (!cond) throw new Error(`FAILED: ${label}`); console.log(`  ok  ${label}`); };
const step = (name) => console.log(name);
let failed = false;
try {
  await import(`./${process.argv[3] || 'e2e.steps.mjs'}`).then((m) => m.default({
    accounts, api, emulator, mails,
    ME, PEER, PAIR, PASSWORD, users, messages, calls, errors, external, missing, mobile, origin, sleep,
    ai, billing, setQuota: (v) => { quotaExhausted = v; }, send, size, js, shot, until, has, click, clickAt, byText, type, open, ok, step,
  }));
} catch (err) {
  failed = true;
  console.error(err.message);
  await shot('failure').catch(() => {});
} finally {
  if (errors.length) console.log('Page errors:', [...new Set(errors)].slice(0, 12));
  if (external.size) console.log('Blocked external hosts:', [...external]);
  if (missing.length) console.log('404s:', [...new Set(missing)]);
  console.log('Screenshots:', shots);
  ws.close(); chrome.kill(); server.close(); api?.close();
  await sleep(300);
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
}
process.exit(failed ? 1 : 0);
