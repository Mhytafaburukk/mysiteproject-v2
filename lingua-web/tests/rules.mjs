// Checks firestore.web.rules against the local Firestore emulator:
//   java -jar cloud-firestore-emulator.jar --host=127.0.0.1 --port=8787 --rules=firestore.web.rules
//   FIRESTORE_EMULATOR=127.0.0.1:8787 node tests/rules.mjs
const HOST = process.env.FIRESTORE_EMULATOR || '127.0.0.1:8787';
const P = 'linguaweb-16d32';
const BASE = `http://${HOST}/v1/projects/${P}/databases/(default)/documents`;
const b = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const as = (uid, extra = {}) => ({ uid, provider: 'password', email: `${uid.toLowerCase()}@x.co`, email_verified: true, ...extra });
const token = ({ uid, provider, email, email_verified }) => `${b({ alg: 'none', typ: 'JWT' })}.${b({
  iss: `https://securetoken.google.com/${P}`, aud: P, sub: uid, user_id: uid, iat: 1, auth_time: 1, exp: 4e9,
  ...(provider === 'anonymous' ? {} : { email, email_verified }), firebase: { sign_in_provider: provider, identities: {} },
})}.`;
const enc = (x) => x === null ? { nullValue: null } : typeof x === 'string' ? { stringValue: x } : typeof x === 'boolean' ? { booleanValue: x }
  : typeof x === 'number' ? { integerValue: String(x) } : Array.isArray(x) ? { arrayValue: { values: x.map(enc) } } : { mapValue: { fields: fields(x) } };
const fields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)]));
const http = async (who, method, path, body) => {
  const headers = { 'Content-Type': 'application/json' };
  if (who) headers.Authorization = `Bearer ${who === 'admin' ? 'owner' : token(who)}`;
  return (await fetch(BASE + path, { method, headers, body: body && JSON.stringify(body) })).status;
};
const get = (who, path) => http(who, 'GET', path);
const del = (who, path) => http(who, 'DELETE', path);
const set = (who, path, data) => http(who, 'PATCH', `${path}?${Object.keys(data).map((k) => `updateMask.fieldPaths=${k}`).join('&')}`, { fields: fields(data) });
const find = (who, col, where = {}) => http(who, 'POST', ':runQuery', { structuredQuery: { from: [{ collectionId: col }], limit: 100,
  ...(Object.keys(where).length ? { where: { compositeFilter: { op: 'AND', filters: Object.entries(where).map(([k, v]) => ({ fieldFilter: { field: { fieldPath: k }, op: 'EQUAL', value: enc(v) } })) } } } : {}) } });

let failed = 0; let count = 0;
const check = async (want, name, promise) => {
  const status = await promise; count += 1;
  const ok = want === 'allow' ? status === 200 || status === 404 : status === 403;
  if (!ok) failed += 1;
  console.log(`${ok ? '  ok ' : '  BAD'} ${want.padEnd(5)} ${name}${ok ? '' : ` (HTTP ${status})`}`);
};
const allow = (n, p) => check('allow', n, p);
const deny = (n, p) => check('deny', n, p);

await fetch(`http://${HOST}/emulator/v1/projects/${P}/databases/(default)/documents`, { method: 'DELETE' });
const A = as('A'); const B = as('B'); const Z = as('Z'); const N = as('N', { email_verified: false }); const guest = as('G', { provider: 'anonymous' });
const profile = (name, u) => ({ username: name, firebaseUid: u.uid, uid: `uid_${name.toLowerCase()}`, knownWords: 0, profilePic: null, bio: '', isAI: false, isVerified: false, showInCommunity: true, practiceTrialUsed: 0, nativeLang: 'tr', learningLang: 'en', followers: ['English_Mentor'], following: ['English_Mentor'], favorites: [], createdAt: 'now' });
const msg = (over = {}) => ({ pairId: 'Ali___Bea', sender: 'Ali', receiver: 'Bea', senderId: 'A', receiverId: 'B', senderPic: null, messageType: 'text', content: 'x', createdAt: 'now', ...over });

console.log('Profiles are created by the server only');
await deny('no session: read a profile', get(null, '/users/New'));
await deny('no session: search by e-mail', find(null, 'users', { email: 'n@x.co' }));
await deny('unverified account creates a profile', set(N, '/users/New', profile('New', N)));
await deny('verified account creates a profile', set(A, '/users/Ali', profile('Ali', A)));
await deny('guest session creates a profile', set(guest, '/users/Gue', profile('Gue', guest)));
for (const [n, u] of [['Ali', A], ['Bea', B], ['Zed', Z], ['New', N]]) await set('admin', `/users/${n}`, profile(n, u));
await deny('take over an existing profile', set(Z, '/users/Ali', profile('Ali', Z)));
await deny('delete own profile directly', del(A, '/users/Ali'));

console.log('Private e-mail');
await set('admin', '/users_private/A', { uid: 'A', email: 'a@x.co' });
await allow('own e-mail', get(A, '/users_private/A'));
await deny('e-mail of someone else', get(Z, '/users_private/A'));
await deny('list of e-mails', find(A, 'users_private'));
await deny('search an e-mail', find(Z, 'users_private', { email: 'a@x.co' }));
await deny('change own e-mail document', set(A, '/users_private/A', { email: 'z@x.co' }));
await deny('no session reads an e-mail', get(null, '/users_private/A'));

console.log('Unverified account');
await deny('reads a profile', get(N, '/users/Ali'));
await deny('lists members', find(N, 'users'));
await deny('edits its profile', set(N, '/users/New', { bio: 'x' }));
await deny('sends a message', set(N, '/messages/x', { pairId: 'Ali___New', sender: 'New', receiver: 'Ali', senderId: 'N', receiverId: 'A', content: 'x', createdAt: 'n' }));

console.log('Login and community');
await deny('guest reads a profile', get(guest, '/users/Ali'));
await allow('member reads a profile', get(B, '/users/Ali'));
await deny('guest lists users', find(guest, 'users'));
await deny('guest reads messages', find(guest, 'messages', { receiverId: 'G' }));
await allow('profile by own uid', find(A, 'users', { firebaseUid: 'A' }));
await allow('community list', find(A, 'users'));
await deny('community list without session', find(null, 'users'));

console.log('Own profile');
await allow('bio, picture, presence', set(A, '/users/Ali', { username: 'Ali', bio: 'hi', profilePic: 'data:x', isOnline: true, lastActiveAt: 5 }));
await allow('words, streak, favourites', set(A, '/users/Ali', { knownWords: 3, masteredWords: ['a'], masteredWordDetails: { a: 'b' }, dismissedLearnedWords: [], favorites: ['a'], streak: 1, lastStreakDate: 'd', todayStreakActivities: ['quiz'] }));
await allow('preferences', set(A, '/users/Ali', { weeklyReportEnabled: false, showInCommunity: true, aiConsentEnabled: true }));
for (const [k, v] of Object.entries({ isPro: true, isPremium: true, subscriptionTier: 'pro', proPlan: 'yearly', proExpiresAt: '2099', subscriptionStatus: 'active', isAdmin: true, admin: true, role: 'admin', isVerified: true, contentHidden: false, reportCount: 0, streakFreezesLeft: 9, firebaseUid: 'Z', username: 'Bea', inventedField: 1 })) {
  await deny(`own ${k}=${JSON.stringify(v)}`, set(A, '/users/Ali', { [k]: v }));
}
await deny('edit someone else', set(Z, '/users/Ali', { bio: 'hacked' }));
await deny('delete someone else', del(Z, '/users/Ali'));
for (const [k, v] of Object.entries({ email: 'a@x.co', emailVerified: true, pendingEmail: 'x@x.co', previousEmail: 'x@x.co', firebaseAuthEmail: 'x@x.co' })) {
  await deny(`e-mail field in the readable profile: ${k}`, set(A, '/users/Ali', { [k]: v }));
}
await allow('trial counter up', set(A, '/users/Ali', { practiceTrialUsed: 2 }));
await deny('trial counter down', set(A, '/users/Ali', { practiceTrialUsed: 0 }));
await deny('invent admin warning', set(A, '/users/Ali', { adminWarning: { id: 'w' } }));
await set('admin', '/users/Ali', { adminWarning: { id: 'w', text: 't' } });
await allow('acknowledge warning', set(A, '/users/Ali', { adminWarning: { id: 'w', text: 't', acknowledged: true, acknowledgedAt: 'n' } }));
await deny('rewrite warning', set(A, '/users/Ali', { adminWarning: { id: 'w', text: 'nice' } }));

console.log('Messages');
await allow('send', set(A, '/messages/m1', msg()));
await allow('reply (voice)', set(B, '/messages/m2', msg({ sender: 'Bea', receiver: 'Ali', senderId: 'B', receiverId: 'A', messageType: 'audio', mediaData: 'z', audioDurationSec: 3 })));
await deny('no session sends', set(null, '/messages/x', msg()));
await deny('forged sender name', set(Z, '/messages/x', msg({ senderId: 'Z' })));
await deny('forged sender uid', set(Z, '/messages/x', msg()));
await deny('pairId of another conversation', set(Z, '/messages/x', msg({ sender: 'Zed', senderId: 'Z' })));
await deny('unknown extra field', set(A, '/messages/x', msg({ isAdmin: true })));
for (const [n, u] of [['sender', A], ['receiver', B]]) await allow(`${n} opens a message`, get(u, '/messages/m1'));
await deny('outsider opens a message', get(Z, '/messages/m1'));
await allow('conversation: sent by me', find(B, 'messages', { pairId: 'Ali___Bea', senderId: 'B' }));
await allow('conversation: received by me', find(B, 'messages', { pairId: 'Ali___Bea', receiverId: 'B' }));
await allow('chat list', find(B, 'messages', { receiverId: 'B' }));
await deny('outsider queries the conversation', find(Z, 'messages', { pairId: 'Ali___Bea' }));
await deny('outsider queries by receiver uid', find(Z, 'messages', { receiverId: 'B' }));
await deny('all messages', find(A, 'messages'));
await deny('edit a message', set(B, '/messages/m1', { content: 'changed' }));
await deny('outsider deletes', del(Z, '/messages/m1'));
await allow('participant deletes', del(B, '/messages/m1'));
const ai = { pairId: 'Ali___English_Mentor', sender: 'English_Mentor', receiver: 'Ali', senderId: 'uid_english_mentor', receiverId: 'A', content: 'x', createdAt: 'n', roleplayData: null };
await allow('message to the AI tutor', set(A, '/messages/a1', msg({ pairId: 'Ali___English_Mentor', receiver: 'English_Mentor', receiverId: 'uid_english_mentor' })));
await allow('AI answer in my own chat', set(A, '/messages/a2', ai));
await deny('AI answer planted in another chat', set(Z, '/messages/a3', ai));

console.log('Blocks, reports, decks, subscriptions');
const block = { blockerUid: 'A', blockedUid: 'Z', blockedUsername: 'Zed', createdAt: 'n' };
await allow('block', set(A, '/blocks/A__Z', block));
await deny('block in another name', set(Z, '/blocks/A__B', block));
await allow('own blocks', find(A, 'blocks', { blockerUid: 'A' }));
await deny('see who blocked me', find(Z, 'blocks', { blockedUid: 'Z' }));
await deny('remove another block', del(Z, '/blocks/A__Z'));
await allow('unblock', del(A, '/blocks/A__Z'));
const report = { reporterUid: 'A', reportedUid: 'Z', reportedUsername: 'Zed', chatId: null, messageId: null, reason: 'spam', note: '', status: 'open', createdAt: 'n', reviewedAt: null, action: null };
await allow('report', set(A, '/reports/A__Z', report));
await deny('read a report', get(A, '/reports/A__Z'));
await deny('report in another name', set(B, '/reports/A__B', { ...report, reportedUid: 'B' }));
await allow('own deck', set(A, '/fsrs_decks/A', { uid: 'A', cards: [{ id: 'x' }], updatedAt: 'n' }));
await deny('another deck', get(Z, '/fsrs_decks/A'));
await allow('own subscription', get(A, '/subscriptions/A'));
await deny('another subscription', get(Z, '/subscriptions/A'));
await deny('give myself a subscription', set(A, '/subscriptions/A', { isPro: true }));
for (const c of ['moderation', 'ai_trials', 'email_challenges', 'signup_grants', 'usernames', 'rate_limits', 'ai_usage', 'announcements', 'admins', 'voice_consents', 'rtdn_events']) {
  await deny(`${c}: read`, get(A, `/${c}/A`));
  await deny(`${c}: write`, set(A, `/${c}/A`, { a: 1 }));
}
console.log('Paddle records: the server only');
for (const [col, id] of [['billing_subscriptions', 'sub_1'], ['billing_events', 'evt_1']]) {
  await set('admin', `/${col}/${id}`, { uid: 'A', status: 'active' });
  await deny(`${col}: read`, get(A, `/${col}/${id}`));
  await deny(`${col}: list`, find(A, col, { uid: 'A' }));
  await deny(`${col}: write`, set(A, `/${col}/${id}`, { uid: 'A', status: 'active' }));
}
await deny('give myself Pro', set(A, '/subscriptions/A', { isPro: true, status: 'active' }));
await deny('give myself Pro in the profile', set(A, '/users/Ali', { isPro: true }));

console.log(`\n${count - failed}/${count} passed`);
process.exit(failed ? 1 : 0);
