// Needs a local Firestore emulator (FIRESTORE_EMULATOR_HOST, default 127.0.0.1:8789).
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { settings, setup } = require('./helpers');
const { REQUIRED, loadConfig } = require('../src/config');

const MIN = 60_000;
const t = setup();
const { PASS, api, data, lastMail, linkParts, permit, post, start } = t;

const count = async (col) => (await t.s.db.collection(col).get()).size;

test('settings: refuses to start when something is missing or belongs to another project', () => {
  for (const name of REQUIRED) assert.throws(() => loadConfig(settings({ [name]: '' })), new RegExp(name));
  assert.throws(() => loadConfig(settings({ FIREBASE_PROJECT_ID: 'lingua-7e2fe' })), /different project/);
  assert.throws(() => loadConfig(settings({ HASH_SECRET: 'short' })), /32/);
  try { loadConfig(settings({ WEB_APP_URL: 'x', BREVO_API_KEY: 'very-secret' })); } catch (e) { assert.ok(!e.message.includes('very-secret')); }
});

test('sign-up with a code: nothing exists before the last step', async () => {
  const res = await start('Ada@Test.dev');
  assert.equal(res.status, 200);
  assert.deepEqual([res.expiresInSec, res.resendAfterSec], [900, 60]);
  const mail = lastMail('ada@test.dev');
  assert.match(mail.code, /^\d{6}$/);
  assert.ok(mail.link.startsWith('https://site.example/app/#/verify?p=signup&id='));
  assert.equal(t.s.accounts.length + (await count('users')) + (await count('usernames')) + (await count('users_private')), 0);
  const stored = JSON.stringify(await data('email_challenges', res.challengeId));
  assert.ok(!stored.includes(mail.code) && !stored.includes(linkParts(mail).t), 'code and link are stored hashed');

  const ok = await post('/api/signup/verify', { challengeId: res.challengeId, code: mail.code });
  assert.equal(ok.email, 'ada@test.dev');
  assert.ok(!JSON.stringify((await t.s.db.collection('signup_grants').get()).docs.map((d) => [d.id, d.data()])).includes(ok.grant), 'permit is stored hashed');
  assert.equal(t.s.accounts.length + (await count('users')) + (await count('usernames')), 0);

  const done = await post('/api/signup/complete', { grant: ok.grant, email: 'ada@test.dev', username: 'Ada', password: PASS, nativeLang: 'en', learningLang: 'tr', isPro: true });
  assert.equal(done.status, 201);
  const [ada] = t.s.accounts;
  assert.ok(ada.verified && ada.password === PASS);
  const profile = await data('users', 'Ada');
  assert.equal(profile.firebaseUid, ada.uid);
  assert.deepEqual([profile.nativeLang, profile.learningLang], ['en', 'tr']);
  assert.ok(!('isPro' in profile) && !/@|gizli/.test(JSON.stringify(profile)), 'no e-mail, password or Pro in the profile');
  assert.equal((await data('users_private', ada.uid)).email, 'ada@test.dev');

  const again = await post('/api/signup/complete', { grant: ok.grant, email: 'ada@test.dev', username: 'Ada2', password: PASS });
  assert.equal(again.code, 'GRANT_INVALID', 'the permit works once');
});

test('link: works once, and also uses up the code', async () => {
  const { challengeId } = await start('link@test.dev');
  const mail = lastMail('link@test.dev');
  const { id, t: token, p } = linkParts(mail);
  assert.deepEqual([id, p], [challengeId, 'signup']);
  assert.equal((await post('/api/signup/verify', { challengeId, token })).status, 200);
  assert.equal((await post('/api/signup/verify', { challengeId, token })).code, 'INVALID_CODE');
  assert.equal((await post('/api/signup/verify', { challengeId, code: mail.code })).code, 'INVALID_CODE');
});

test('one code used twice at the same moment yields one permit', async () => {
  const { challengeId } = await start('race@test.dev');
  const { code } = lastMail('race@test.dev');
  const all = await Promise.all([1, 2, 3].map(() => post('/api/signup/verify', { challengeId, code })));
  assert.equal(all.filter((r) => r.status === 200).length, 1);
});

test('code expires after 15 minutes', async () => {
  const { challengeId } = await start('late@test.dev');
  t.clock += 15 * MIN - 1000;
  const wrong = await post('/api/signup/verify', { challengeId, code: 'abc' });
  assert.equal(wrong.code, 'INVALID_CODE');
  t.clock += 1000;
  assert.equal((await post('/api/signup/verify', { challengeId, code: lastMail('late@test.dev').code })).code, 'CODE_EXPIRED');
});

test('five wrong codes close the challenge, even in parallel', async () => {
  const { challengeId } = await start('guess@test.dev');
  const { code } = lastMail('guess@test.dev');
  const bad = code === '000000' ? '000001' : '000000';
  await Promise.all(Array.from({ length: 5 }, () => post('/api/signup/verify', { challengeId, code: bad })));
  assert.equal((await post('/api/signup/verify', { challengeId, code })).code, 'TOO_MANY_ATTEMPTS');
});

test('sending limits: one per minute, five per hour, and per network address', async () => {
  assert.equal((await start('many@test.dev')).status, 200);
  const soon = await start('many@test.dev');
  assert.equal(soon.status, 429);
  assert.ok(soon.retryAfterSec > 0 && soon.retryAfterSec <= 60);
  for (let i = 0; i < 4; i += 1) { t.clock += MIN + 1; assert.equal((await start('many@test.dev')).status, 200); }
  t.clock += MIN + 1;
  assert.equal((await start('many@test.dev')).status, 429, 'sixth in the hour');
  const from = '9.9.9.9';
  const statuses = [];
  for (let i = 0; i < 31; i += 1) statuses.push((await post('/api/signup/start', { email: `ip${i}@test.dev` }, { from })).status);
  assert.deepEqual([statuses.slice(0, 30).every((x) => x === 200), statuses[30]], [true, 429]);
});

test('a registered address gets the same answer, and a mail without a code', async () => {
  const fresh = await start('unknown@test.dev');
  t.clock += MIN + 1;
  const known = await start('ada@test.dev');
  const shape = (r) => [r.status, Object.keys(r.data).sort().join(), r.challengeId.length, r.expiresInSec, r.resendAfterSec].join('|');
  assert.equal(shape(known), shape(fresh));
  assert.deepEqual([lastMail('ada@test.dev').link, lastMail('ada@test.dev').code], ['', '']);
  const guess = async (id) => (await post('/api/signup/verify', { challengeId: id, code: 'x' })).code;
  assert.equal(await guess(known.challengeId), await guess(fresh.challengeId));
});

test('mail failure is reported and does not block a retry', async () => {
  t.s.state.mailStatus = 401;
  const res = await start('fail@test.dev');
  assert.equal(res.status, 502);
  assert.match(res.error, /BREVO_401/);
  t.s.state.mailStatus = 0;
  assert.equal((await start('fail@test.dev')).status, 200);
});

test('permit: bound to its e-mail, valid for 10 minutes, kept when the name is taken', async () => {
  const grant = await permit('perm@test.dev');
  const complete = (over) => post('/api/signup/complete', { grant, email: 'perm@test.dev', username: 'Perm', password: PASS, ...over });
  assert.equal((await complete({ email: 'other@test.dev' })).code, 'GRANT_INVALID');
  assert.equal((await complete({ grant: 'x'.repeat(43) })).code, 'GRANT_INVALID');
  assert.equal((await complete({ password: '123' })).code, 'INVALID_PASSWORD');
  for (const username of ['a', 'a/b', 'a___b', '__x__', '../x', 'admin', 'English Mentor', 'x'.repeat(41)]) assert.ok([400, 409].includes((await complete({ username })).status), username);
  for (const username of ['Ada', 'ADA', 'a.d_a', 'a d a']) assert.equal((await complete({ username })).code, 'USERNAME_TAKEN', username);
  assert.equal((await complete({})).status, 201);
  const old = await permit('old@test.dev');
  t.clock += 10 * MIN;
  assert.equal((await complete({ grant: old, email: 'old@test.dev', username: 'Old' })).code, 'GRANT_INVALID');
});

test('one username cannot go to two people at the same moment', async () => {
  const people = await Promise.all(['t1', 't2', 't3', 't4'].map(async (n) => ({ email: `${n}@test.dev`, grant: await permit(`${n}@test.dev`) })));
  const names = ['Tek', 'TEK', 'tek', 'T.ek'];
  const all = await Promise.all(people.map((p, i) => post('/api/signup/complete', { ...p, username: names[i], password: PASS })));
  assert.deepEqual(all.map((r) => r.status).sort(), [201, 409, 409, 409]);
  assert.equal(t.s.accounts.filter((a) => /^t\d@/.test(a.email)).length, 1, 'losers have no account');
});

test('the same permit used twice at once creates one account', async () => {
  const grant = await permit('twice@test.dev');
  const all = await Promise.all(['Twa', 'Twb'].map((username) => post('/api/signup/complete', { grant, email: 'twice@test.dev', username, password: PASS })));
  assert.deepEqual(all.map((r) => r.status).sort(), [201, 400]);
});

test('a failure half-way undoes everything and can be repeated', async () => {
  const grant = await permit('half@test.dev');
  const body = { grant, email: 'half@test.dev', username: 'Half', password: PASS };
  const { batch } = t.s.db;
  // Transactions use batch() too; fail only the one that follows the creation of the account.
  t.s.db.batch = function failing() {
    if (!t.s.accounts.some((a) => a.email === body.email)) return batch.call(this);
    t.s.db.batch = batch;
    throw new Error('database down');
  };
  const res = await post('/api/signup/complete', body);
  assert.equal(res.code, 'SIGNUP_FAILED');
  assert.ok(!t.s.accounts.some((a) => a.email === 'half@test.dev') && !(await data('usernames', 'half')) && !(await data('users', 'Half')));
  assert.equal((await post('/api/signup/complete', body)).status, 201);
});

t.checkLogs();
