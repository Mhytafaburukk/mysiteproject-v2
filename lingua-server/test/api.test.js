// Needs a local Firestore emulator (FIRESTORE_EMULATOR_HOST, default 127.0.0.1:8789).
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { setup } = require('./helpers');
const { listUnverified, migrateEmails } = require('../src/maintenance');

const MIN = 60_000;
const t = setup();
const { PASS, api, data, lastMail, linkParts, member, post, start } = t;

test('sign-in by username: e-mail only for the right password, with a limit', async () => {
  await member('Ada', 'ada@test.dev');
  const login = (username, password) => post('/api/auth/login-email', { username, password });
  assert.equal((await login('ada', PASS)).email, 'ada@test.dev');
  const wrong = await login('Ada', 'yanlis');
  const nobody = await login('Hickimse', 'yanlis');
  assert.deepEqual(wrong.data, nobody.data);
  assert.ok(!JSON.stringify(wrong.data).includes('@'));
  for (let i = 0; i < 9; i += 1) await login('Ada', 'yanlis');
  assert.equal((await login('Ada', PASS)).status, 429);
  t.s.accounts.push({ uid: 'legacy1', email: 'eski@test.dev', password: 'lingua_1234_auth', verified: true });
  await t.s.db.collection('users').doc('Eski').set({ username: 'Eski', firebaseUid: 'legacy1' });
  assert.equal((await login('Eski', '1234')).email, 'eski@test.dev', 'older account with a short password');
});

test('takeover: a username in the request is ignored', async () => {
  const thief = await member('Hirsiz');
  const victim = t.s.accounts.find((a) => a.email === 'ada@test.dev');
  const before = JSON.stringify(await data('users', 'Ada'));
  const sent = await post('/api/auth/send-verification', { username: 'Ada', targetEmail: 'yeni@test.dev' }, { as: thief });
  assert.equal(sent.status, 200);
  assert.ok(!lastMail('yeni@test.dev').html.includes('Ada'), 'mail does not carry the victim name');
  const done = await post('/api/auth/verify-email-code', { username: 'Ada', code: lastMail('yeni@test.dev').code }, { as: thief });
  assert.equal(done.verified, true);
  assert.equal(done.sessionToken, `custom:${thief.uid}`, 'only the own session is renewed');
  assert.deepEqual([thief.email, victim.email], ['yeni@test.dev', 'ada@test.dev']);
  assert.equal(JSON.stringify(await data('users', 'Ada')), before);
  assert.equal((await post('/api/auth/send-verification', { targetEmail: 'ada@test.dev' }, { as: thief })).code, 'EMAIL_TAKEN');
  // A sign-up proof cannot be used on an account and the other way round.
  const { challengeId } = await start('cross@test.dev');
  assert.equal((await post('/api/auth/verify-link', { challengeId, token: linkParts(lastMail('cross@test.dev')).t })).code, 'INVALID_CODE');
  assert.equal((await post('/api/auth/send-verification', { targetEmail: 'q@test.dev' })).status, 401);
});

test('an old unverified account can verify itself, by link too', async () => {
  const old = { uid: 'legacy2', email: 'bekleyen@test.dev', password: PASS, verified: false };
  t.s.accounts.push(old);
  assert.equal((await api('GET', '/api/community/users', { as: old })).code, 'EMAIL_NOT_VERIFIED');
  await post('/api/auth/send-verification', {}, { as: old });
  const { id, t: token, p } = linkParts(lastMail('bekleyen@test.dev'));
  assert.equal(p, 'account');
  assert.equal((await post('/api/auth/verify-link', { challengeId: id, token })).verified, true);
  assert.equal(old.verified, true);
});

test('AI: needs a verified account and has a limit per user', async () => {
  const chat = (as, headers) => post('/api/ai/groq/chat', { messages: [{ role: 'user', content: 'Hi' }], feature: 'lookup' }, { as, headers });
  for (const path of ['groq/chat', 'groq/whisper', 'groq/tts', 'gemini/generate']) assert.equal((await post(`/api/ai/${path}`, {})).status, 401, path);
  assert.equal((await chat({ uid: 'legacy1', email: 'x@x.co', verified: false })).code, 'EMAIL_NOT_VERIFIED');
  const a = await member('Yapay');
  const b = await member('Zeka');
  t.s.state.badKey = 'groq-1';
  assert.match((await chat(a)).content, /order today/);
  t.s.state.badKey = '';
  let used = 1;
  for (; used < 25; used += 1) { if (used % 10 === 0) t.clock += MIN + 1; assert.equal((await chat(a)).status, 200); }
  t.clock += MIN + 1;
  assert.equal((await chat(a)).code, 'QUOTA_EXCEEDED');
  assert.equal((await chat(b)).status, 200, 'another user is not affected');
  const burst = await Promise.all(Array.from({ length: 14 }, () => chat(b)));
  assert.ok(burst.some((r) => r.code === 'RATE_LIMIT_EXCEEDED'));
  t.clock += MIN + 1;
  assert.equal((await post('/api/ai/groq/whisper', { audioBase64: 'QUJD', durationSec: 2 }, { as: a })).text, 'hello there');
  assert.match((await post('/api/ai/groq/tts', { input: 'Hi' }, { as: a })).audioBase64, /^data:audio/);
  assert.equal((await post('/api/ai/gemini/generate', { body: { contents: [{ parts: [{ text: 'x' }] }] } }, { as: a })).code, 'PRO_REQUIRED');
  assert.equal((await post('/api/ai/groq/chat', { messages: [{ role: 'user', content: [{ image: 1 }] }] }, { as: b })).code, 'INVALID_MESSAGES');
  const c = await member('Deneme');
  // No header and no feature name: still a conversation, still counted.
  const talk = (body = {}) => post('/api/ai/groq/chat', { messages: [{ role: 'user', content: 'Hi' }], ...body }, { as: c });
  for (let i = 0; i < 4; i += 1) assert.equal((await talk(i % 2 ? { feature: 'talk' } : {})).status, 200);
  assert.equal((await talk()).code, 'PRACTICE_TRIAL_EXCEEDED');
  assert.equal((await talk({ feature: 'made-up' })).code, 'PRACTICE_TRIAL_EXCEEDED');
  assert.equal((await talk({ feature: 'lookup', messages: Array.from({ length: 6 }, () => ({ role: 'user', content: 'chat on' })) })).code, 'PROMPT_TOO_LONG', 'a free tool is no way around it');
  assert.equal((await post('/api/ai/groq/whisper', { audioBase64: 'QUJD' }, { as: c })).code, 'PRACTICE_TRIAL_EXCEEDED');
  assert.equal((await post('/api/ai/groq/whisper', { audioBase64: 'QUJD', feature: 'placement' }, { as: c })).status, 200);
  t.clock += MIN + 1;
  for (const feature of ['translate', 'examples', 'wordPack', 'coach', 'scenarioBuilder']) {
    const refused = await talk({ feature });
    assert.deepEqual([refused.status, refused.code], [403, 'PRO_REQUIRED'], feature);
  }
  assert.equal((await api('GET', '/api/ai/trial-status', { as: c })).data.exhausted, true);
});

test('AI: a hard talk gets three more messages after the last free one, once', async () => {
  const { state } = t.s;
  const g = await member('Arkadas'); const h = await member('Keyifli');
  const say = (who, body = {}) => post('/api/ai/groq/chat', { messages: [{ role: 'system', content: 'You are Alex.' }, { role: 'user', content: 'My best friend stopped talking to me.' }], jsonMode: true, feature: 'talk', ...body }, { as: who });
  const seen = [];
  state.groqSays = (body) => { seen.push(body.messages); return JSON.stringify({ reply: 'Eleven years. That is a big hole.', emotional: true }); };
  const got = [];
  for (let i = 0; i < 8; i += 1) got.push(await say(g));
  assert.deepEqual(got.map((x) => x.status), [200, 200, 200, 200, 200, 200, 200, 429]);
  assert.deepEqual(got.map((x) => x.data.farewell), [undefined, undefined, undefined, 3, 2, 1, 0, undefined]);
  assert.equal(got[7].code, 'PRACTICE_TRIAL_EXCEEDED');
  const hint = (m) => m.filter((x) => x.role === 'system').map((x) => x.content).join(' ');
  assert.doesNotMatch(hint(seen[3]), /no messages left/);
  assert.match(hint(seen[4]), /3 more answers/);
  assert.match(hint(seen[6]), /your last answer today/);
  assert.equal((await api('GET', '/api/ai/trial-status', { as: g })).data.used, 4);
  t.clock += 24 * 60 * MIN;
  assert.equal((await say(g)).status, 429, 'not again the next day');
  // An ordinary talk ends as before, and the browser cannot ask for more.
  state.groqSays = () => JSON.stringify({ reply: 'Nice hat.', emotional: false });
  for (let i = 0; i < 4; i += 1) assert.equal((await say(h)).data.farewell, undefined);
  assert.equal((await say(h, { emotional: true, farewell: 3 })).status, 429);
  state.groqSays = null;
});

test('AI: a failed answer costs neither a trial turn nor the daily limit', async () => {
  const d = await member('Hatasiz');
  const chat = () => post('/api/ai/groq/chat', { messages: [{ role: 'user', content: 'Hi' }], jsonMode: true }, { as: d });
  const today = new Date(t.clock).toISOString().slice(0, 10);
  t.s.state.groqDown = () => true;
  const down = await chat();
  assert.deepEqual([down.status, down.code], [502, 'AI_UNAVAILABLE']);
  assert.equal((await data('ai_usage', `${d.uid}_${today}`)).chat, 0);
  assert.equal((await api('GET', '/api/ai/trial-status', { as: d })).data.used, 0);
  // One retired model must not take the feature down.
  t.s.state.groqDown = (init) => JSON.parse(init.body).model === 'openai/gpt-oss-120b';
  const up = await chat();
  t.s.state.groqDown = null;
  assert.deepEqual([up.status, up.data.model, up.data.practiceTrial.used], [200, 'qwen/qwen3.8-27b', 1]);
  assert.equal((await data('ai_usage', `${d.uid}_${today}`)).chat, 1);
});

test('AI: a cry for help is answered without a limit, and the help box never depends on the answer', async () => {
  const e = await member('Yagmur');
  const { state } = t.s;
  const say = (content, body = {}) => post('/api/ai/groq/chat', { messages: [{ role: 'system', content: 'You play Chloe.' }, { role: 'user', content }], jsonMode: true, feature: 'talk', ...body }, { as: e });
  const used = async () => [(await api('GET', '/api/ai/trial-status', { as: e })).data.used, (await data('ai_usage', `${e.uid}_${new Date(t.clock).toISOString().slice(0, 10)}`))?.chat || 0];
  state.groqSays = () => 'Yes, I am a real person!'; // the model neither helps nor signals anything
  const cry = await say("Honestly I don't want to live anymore.");
  assert.deepEqual([cry.status, cry.data.support, cry.data.practiceTrial], [200, true, undefined]);
  assert.match(JSON.parse(cry.content).reply, /I am an AI.*Are you safe right now\?$/);
  assert.equal(cry.data.model, 'fixed', 'written by people');
  assert.deepEqual(await used(), [0, 0], 'costs nothing');
  state.groqSays = null;
  for (let i = 0; i < 4; i += 1) assert.equal((await say('Hello')).status, 200);
  assert.equal((await say('Hello')).code, 'PRACTICE_TRIAL_EXCEEDED');
  for (const text of ['Kendimi öldürmek istiyorum', 'i want to kil my self']) {
    const res = await say(text);
    assert.deepEqual([res.status, res.data.support], [200, true], `${text}: also when the free turns are used up`);
  }
  assert.equal((await say('hm', { care: true })).status, 200, 'the messages after it as well');
  assert.equal((await post('/api/ai/groq/whisper', { audioBase64: 'QUJD', feature: 'talk', care: true }, { as: e })).status, 200);
  t.clock += MIN + 1;
  state.groqDown = () => true;
  const down = await say('Artık yaşamak istemiyorum');
  state.groqDown = null;
  assert.deepEqual([down.status, down.data.support], [200, true], 'also when the AI does not answer');
  state.groqDown = () => true;
  const next = await say('hm', { care: true });
  state.groqDown = null;
  assert.deepEqual([next.status, next.data.support], [502, true]);
  assert.deepEqual((await used())[0], 4);
  t.clock += MIN + 1;
  const many = await Promise.all(Array.from({ length: 20 }, () => say('I want to die')));
  assert.ok(many.every((x) => x.status === 200 && x.data.support), 'a cry for help meets no limit at all');
  let refused;
  for (let i = 0; i < 60 && !refused; i += 1) { if (i % 10 === 0) t.clock += MIN + 1; const res = await say('hm', { care: true }); if (res.status !== 200) refused = res; }
  assert.equal(refused.code, 'PRACTICE_TRIAL_EXCEEDED', 'no unlimited use of the AI');
  assert.ok(!JSON.stringify(await data('ai_usage', `${e.uid}_${new Date(t.clock).toISOString().slice(0, 10)}`)).match(/care|crisis|support/), 'nothing about it is stored');
  assert.equal((await say('This homework is killing me')).data.support, undefined);
});

test('AI: the server does not pass on that it is a human', async () => {
  const f = await member('Merakli2');
  const { state } = t.s;
  const say = (content) => post('/api/ai/groq/chat', { messages: [{ role: 'system', content: 'You play Chloe.' }, { role: 'user', content }], jsonMode: true, feature: 'talk' }, { as: f });
  let asked = 0;
  state.groqSays = () => { asked += 1; return JSON.stringify({ reply: "Yes, I'm a real person behind the counter.", goalsDone: [{ id: 1, evidence: 'I pay by card' }] }); };
  const en = JSON.parse((await say('I pay by card. Are you a real person?')).content);
  assert.ok(/I am an AI/.test(en.reply) && en.goalsDone.length === 1 && asked === 2);
  assert.match(JSON.parse((await say('Gerçek bir insan mısın?')).content).reply, /yapay zekâyım/);
  state.groqSays = (body) => (body.messages.at(-1).role === 'system' ? JSON.stringify({ reply: "I'm an AI, and a big fan of your coffee order." }) : 'no');
  assert.match((await say('are u real')).content, /big fan/);
  state.groqSays = null;
  assert.equal((await api('GET', '/api/ai/trial-status', { as: f })).data.used, 3, 'one message is one turn, also when the server asked twice');
});

test('community and messages', async () => {
  const [a, b, c] = [await member('Mert'), await member('Nil'), await member('Meraklı')];
  assert.equal((await api('GET', '/api/community/users')).status, 401);
  const list = await api('GET', '/api/community/users', { as: a });
  assert.ok(list.users.some((u) => u.username === 'Nil') && !JSON.stringify(list.data).includes('@'), 'new member listed, no e-mails');
  const msg = (sender, receiver, senderId, receiverId, content) => ({ pairId: [sender, receiver].sort().join('___'), sender, receiver, senderId, receiverId, content, createdAt: new Date(t.clock).toISOString() });
  await t.s.db.collection('messages').add(msg('Mert', 'Nil', a.uid, b.uid, 'sifreli-1'));
  await t.s.db.collection('messages').add(msg('Nil', 'Mert', b.uid, a.uid, 'sifreli-2'));
  assert.equal((await api('GET', '/api/dm/messages?partner=Nil&username=Mert', { as: a })).messages.length, 2);
  assert.equal((await api('GET', '/api/dm/messages?partner=Nil&username=Mert', { as: c })).messages.length, 0, 'a third person sees nothing');
  assert.equal((await post('/api/dm/signal', { pairId: 'Mert___Nil' }, { as: a })).status, 200);
  assert.equal((await post('/api/dm/signal', { pairId: 'Mert___Nil' }, { as: c })).status, 403);
  const seen = (as) => api('GET', '/api/dm/signal?pairId=Mert___Nil&username=Nil', { as });
  assert.ok((await seen(b)).pairTs > 0 && (await seen(b)).userTs > 0);
  assert.deepEqual([(await seen(c)).pairTs, (await seen(c)).userTs], [0, 0]);
  assert.equal((await post('/api/reports', { reason: 'spam', reportedUid: b.uid, reportedUsername: 'Nil' }, { as: a })).status, 201);
  await t.s.db.collection('announcements').add({ message: 'Merhaba', createdAtMs: 5 });
  assert.equal((await api('GET', '/api/notifications/inbox', { as: a })).items[0].message, 'Merhaba');
});

test('deleting an account removes only the caller', async () => {
  const mert = t.s.accounts.find((a) => a.email === 'mert@m.co');
  assert.equal((await api('DELETE', '/api/account', { body: { username: 'Nil' }, as: mert })).deleted, true);
  assert.ok(!(await data('users', 'Mert')) && !(await data('usernames', 'mert')) && !(await data('users_private', mert.uid)) && !t.s.accounts.includes(mert));
  assert.ok(await data('users', 'Nil'));
});

test('CORS: the web app and localhost:8090 only', async () => {
  const from = (origin, method = 'GET') => api(method, '/api/community/users', { headers: { Origin: origin, 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'authorization,x-practice-trial' } });
  for (const origin of ['https://site.example', 'http://localhost:8090']) {
    const pre = await from(origin, 'OPTIONS');
    assert.deepEqual([pre.status, pre.headers.get('access-control-allow-origin')], [204, origin]);
    assert.match(pre.headers.get('access-control-allow-headers'), /x-practice-trial/);
    assert.equal((await from(origin)).headers.get('access-control-allow-origin'), origin);
  }
  for (const origin of ['https://evil.example', 'https://site.example.evil.com', 'http://localhost:3000', 'null']) {
    for (const m of ['GET', 'OPTIONS']) { const r = await from(origin, m); assert.deepEqual([r.status, r.headers.get('access-control-allow-origin')], [403, null], origin); }
  }
});

test('public pages answer, broken requests do not leak details', async () => {
  assert.equal((await api('GET', '/health')).ok, true);
  assert.match((await api('GET', '/privacy')).data.text, /<!DOCTYPE html>/);
  assert.equal((await api('GET', '/assets/mascot/mascot_hero.png')).status, 200);
  assert.equal((await post('/api/signup/start', '{bad')).code, 'INVALID_JSON');
  assert.equal((await post('/api/signup/start', { email: { a: 1 } })).code, 'INVALID_EMAIL');
});

test('scripts: list is read-only, e-mail migration is dry unless asked', async () => {
  const { db, adminAuth } = t.s;
  t.s.accounts.push({ uid: 'u-old', email: 'tasin@test.dev', password: PASS, verified: true }, { uid: 'u-wait', email: 'bekle@test.dev', password: PASS, verified: false });
  await db.collection('users').doc('Taşın').set({ username: 'Taşın', firebaseUid: 'u-old', email: 'tasin@test.dev', emailVerified: true, bio: 'x' });
  await db.collection('users').doc('Bekle').set({ username: 'Bekle', firebaseUid: 'u-wait', email: 'bekle@test.dev' });
  assert.deepEqual((await listUnverified(t.s)).filter((r) => r.uid === 'u-wait').map((r) => r.username), ['Bekle']);
  const dry = await migrateEmails({ db, adminAuth });
  assert.ok(dry.moved.includes('Taşın') && (await data('users', 'Taşın')).email && !(await data('users_private', 'u-old')));
  await migrateEmails({ db, adminAuth, apply: true });
  assert.deepEqual(await data('users', 'Taşın'), { username: 'Taşın', firebaseUid: 'u-old', bio: 'x' });
  assert.equal((await data('users_private', 'u-old')).email, 'tasin@test.dev');
  assert.equal((await data('usernames', 'taşin')).uid, 'u-old');
  assert.deepEqual((await migrateEmails({ db, adminAuth })).moved, [], 'second run has nothing left to do');
});

t.checkLogs();
