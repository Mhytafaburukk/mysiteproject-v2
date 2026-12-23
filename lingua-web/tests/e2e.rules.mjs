// The real app, the real lingua-server and the real rules: sign-up, login, community, AI and
// messages between two people. Run with FIRESTORE_EMULATOR=127.0.0.1:8787 (see rules.mjs);
// only Firebase Auth, Brevo and Groq are simulated.
export default async function run(t) {
  const { accounts, calls, emulator, mails, mobile, js, until, has, click, clickAt, type, open, shot, ok, step, size, send, origin, sleep } = t;
  if (!emulator) throw new Error('Set FIRESTORE_EMULATOR');
  const root = `http://${emulator}/v1/projects/linguaweb-16d32/databases/(default)/documents`;
  const admin = async (path) => (await fetch(root + path, { headers: { Authorization: 'Bearer owner' } })).json();
  const plain = (d) => Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, Object.values(v)[0]]));
  const all = async (col) => ((await admin(`/${col}?pageSize=100`)).documents || []).map(plain);

  await size(420, 900);
  await send('Page.navigate', { url: `${origin}/app/` });
  await until('document.readyState === "complete"', 'load');
  const prepare = (native = 'tr', learning = 'en') => js(`(() => { const set = (k, v) => localStorage.setItem('lingua:' + k, JSON.stringify(v)); set('@app_onboarding_done', true); set('@app_native_lang', '${native}'); set('@app_learning_lang', '${learning}'); set('@lingua_ui_lang_mode_v1', 'native'); set('@lingua_spotlight_tour_done_v1', true); set('@lingua_ai_consent_v1', true); })()`);
  const loginForm = async () => { await prepare(); await send('Page.reload'); await until(`!!document.querySelector('input[type=password]')`, 'login form', 15000); await sleep(1200); };
  const fill = async (values) => {
    await js(`document.querySelectorAll('input').forEach((e, i) => e.setAttribute('data-n', i))`);
    for (const [i, v] of values.entries()) await type(`input[data-n="${i}"]`, v);
  };
  const last = (cond) => `[...document.querySelectorAll('div')].filter((e) => e.children.length === 0 && (${cond})(e.textContent.trim())).at(-1)`;
  const press = (re, label) => clickAt(last(`(x) => ${re}.test(x)`), label);
  const says = (text, label) => until(`[...document.querySelectorAll('[role=alert]')].some((e) => e.textContent.includes(${JSON.stringify(text)}))`, label, 15000);
  const askCode = async (email) => {
    await press('/^(Kayıt Ol|Kaydol)$/i', 'register tab');
    await until('document.querySelectorAll("input").length === 1', 'e-mail step');
    await fill([email]);
    await press('/^Doğrulama Kodu Gönder$/', 'send code');
    await until(has('6 haneli bir kod'), 'code step', 15000);
    return mails.filter((m) => m.to === email).at(-1);
  };
  const details = async (name, password = 'gizli-sifre-1') => {
    await until('document.querySelectorAll("input").length === 3', 'name and password step', 15000);
    await fill([name, password, password]);
    await press('/^Hesap Oluştur/i', 'create account');
  };
  const logout = async () => {
    await open('#/Profile');
    await until(has('@'), 'profile');
    await sleep(1500);
    await clickAt(`[...document.querySelectorAll('div')].filter((e) => getComputedStyle(e).cursor === 'pointer' && e.getBoundingClientRect().top < 60 && e.getBoundingClientRect().left > 200)[0]`, 'logout icon');
    await click('Çıkış Yap');
    await until(`!!document.querySelector('input[type=password]')`, 'login form after logout', 12000);
    await loginForm();
  };
  const login = async (id) => {
    await fill([id, 'gizli-sifre-1']);
    await clickAt(last(`(x) => x.endsWith('→')`), 'login');
    await until(has('Sohbetler'), `dashboard for ${id}`, 20000);
  };
  const write = async (text) => {
    await until(`!!document.querySelector('textarea')`, 'message box', 12000);
    await sleep(1800);
    if (await js(has('TIP •'))) await click('Atla');
    await sleep(500);
    await type('textarea', text);
    await sleep(300);
    await clickAt(`[...document.querySelectorAll('div[tabindex="0"]')].filter((e) => e.getBoundingClientRect().top > 760 && e.getBoundingClientRect().left > 340).at(-1)`, 'send');
  };

  step('Sign-up with a code');
  await loginForm();
  await js(`localStorage.setItem('lingua:@app_native_lang', '"en"'); localStorage.setItem('lingua:@app_learning_lang', '"tr"')`); // read at sign-up
  const nothing = async () => accounts.length + (await all('users')).length + (await all('usernames')).length + (await all('users_private')).length === 0;
  const mail = await askCode('derya@test.dev');
  await shot('signup-code');
  ok(await nothing(), 'no account, profile or username before the e-mail is verified');
  await fill([mail.code === '111111' ? '222222' : '111111']);
  await press('/^Kodu Doğrula$/', 'verify');
  await says('geçersiz', 'wrong code message');
  await fill([mail.code]);
  await press('/^Kodu Doğrula$/', 'verify');
  await until(has('E-postan Doğrulandı'), 'details step', 15000);
  await shot('signup-details');
  ok(await nothing(), 'still nothing after the code; the account waits for name and password');
  await details('Derya');
  await until(has('Sohbetler'), 'dashboard', 20000);
  const derya = plain(await admin('/users/Derya'));
  const acc = accounts.find((a) => a.email === 'derya@test.dev');
  ok(acc.verified && derya.firebaseUid === acc.uid && !('isPro' in derya) && !('password' in derya), 'account is created verified and signed in; profile belongs to it');
  ok(derya.nativeLang === 'en' && derya.learningLang === 'tr', 'chosen languages are stored in the profile');
  const sentPassword = calls.filter((c) => String(c.body || '').includes('gizli-sifre-1')).map((c) => c.path);
  ok(sentPassword.length > 0 && sentPassword.every((p) => p === '/api/signup/complete' || p.endsWith(':signInWithPassword')), 'password leaves the browser only in the last step and the sign-in');
  const kept = await js(`JSON.stringify(localStorage) + JSON.stringify(sessionStorage)`);
  ok(!kept.includes('gizli-sifre-1') && !kept.includes(mail.code), 'browser storage holds neither password nor code');
  await sleep(2500);
  ok(!JSON.stringify(await all('users')).includes('@test.dev'), 'readable profiles contain no e-mail');
  await open('#/Profile');
  await until(has('derya@test.dev'), 'own e-mail in the profile', 15000);
  ok(true, 'the owner still sees the address');
  await logout();

  step('Sign-up with the link');
  const linkMail = await askCode('kaan@test.dev');
  await js(`localStorage.removeItem('lingua:@app_onboarding_done')`); // as on another device
  await send('Page.navigate', { url: 'about:blank' });
  await send('Page.navigate', { url: linkMail.link });
  await until(has('E-postamı Doğrula'), 'confirm button', 15000);
  await sleep(1000);
  await shot('signup-link');
  ok(!(await js('location.href')).includes('t='), 'link secret is removed from the address bar');
  ok(!(await all('email_challenges')).some((c) => c.email === 'kaan@test.dev' && c.used === true), 'opening the link alone verifies nothing');
  await press('/^E-postamı Doğrula$/', 'confirm');
  await details('derya');
  await says('zaten alınmış', 'name taken message');
  ok(!accounts.some((a) => a.email === 'kaan@test.dev'), 'taken username (other letter case) is refused; no orphan account');
  await details('Kaan');
  await until(has('Sohbetler'), 'dashboard', 20000);
  const kaan = accounts.find((a) => a.email === 'kaan@test.dev');
  ok(kaan.verified, 'after choosing a free name the same permit still works');
  await send('Page.navigate', { url: 'about:blank' });
  await send('Page.navigate', { url: linkMail.link });
  await until(`document.querySelector('dialog[open]')?.innerText.includes('zaten giriş yapılmış')`, 'notice for a signed-in person', 15000);
  await js(`document.querySelector('dialog button').click()`);
  await prepare();
  await open('#/');

  step('Community');
  await until(has('Derya'), 'other member in the community', 15000).catch(async () => { await open('#/'); await until(has('Derya'), 'other member', 15000); });
  ok(true, 'community shows the other member through the new server');

  step('Messages');
  await open('#/DirectMessage?partner=Derya');
  await write('Kurallarla selam');
  await until(has('Kurallarla selam'), 'own message');
  await sleep(1500);
  const sent = (await all('messages')).find((m) => m.sender === 'Kaan');
  ok(sent?.senderId === kaan.uid && sent.receiverId === derya.firebaseUid, 'message carries both real uids');
  ok(mobile.decryptContent(sent.content, 'Derya___Kaan') === 'Kurallarla selam' && !JSON.stringify(sent).includes('selam'), 'message is stored encrypted');
  await open('#/Mentor');
  await write('Hello mentor');
  await sleep(3500);
  const withAi = (await all('messages')).filter((m) => m.pairId?.includes('English_Mentor'));
  ok(withAi.length === 2 && calls.some((c) => c.path === '/api/ai/groq/chat'), 'AI tutor answers through the new server; both messages are stored');
  await logout();

  await login('Derya');
  ok(accounts.length === 2, 'login by username works without a guest account');
  await open('#/Sohbetler');
  await until(has('Kurallarla selam'), 'message in the chat list', 15000);
  ok(true, 'receiver sees the message in the chat list');
  await open('#/DirectMessage?partner=Kaan');
  await until(has('Kurallarla selam'), 'message in the conversation', 15000);
  await write('Aldım, teşekkürler');
  await sleep(2000);
  ok((await all('messages')).some((m) => m.sender === 'Derya' && m.receiverId === kaan.uid), 'receiver can answer');
  await shot('rules-dm');
  await logout();
  await login('kaan@test.dev');
  await open('#/DirectMessage?partner=Derya');
  await until(has('Aldım, teşekkürler'), 'answer', 15000);
  ok(await js(has('Kurallarla selam')), 'login by e-mail works; both sides of the conversation are visible');
  await logout();

  step('Old account that was never verified');
  accounts.push({ uid: 'legacy', email: 'eski@test.dev', password: 'gizli-sifre-1', verified: false });
  await fetch(`${root}/users/Eski`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { username: { stringValue: 'Eski' }, firebaseUid: { stringValue: 'legacy' } } }) });
  await fill(['Eski', 'gizli-sifre-1']);
  await clickAt(last(`(x) => x.endsWith('→')`), 'login');
  await until(has('henüz doğrulanmadı'), 'verification step', 15000);
  ok(!(await js(has('Sohbetler'))), 'an unverified account cannot enter');
  await press('/^Doğrulama Kodu Gönder$/', 'send code');
  await until(has('6 haneli bir kod'), 'code step', 15000);
  await fill([mails.filter((m) => m.to === 'eski@test.dev').at(-1).code]);
  await press('/^Kodu Doğrula$/', 'verify');
  await until(has('Sohbetler'), 'dashboard', 20000);
  ok(accounts.at(-1).verified, 'it verifies itself with a code and enters');

  step('Change the e-mail and delete the account');
  const own = accounts.at(-1);
  const changeEmail = async (from, to) => {
    await open('#/Profile');
    await until(has(from), 'own e-mail', 15000);
    await sleep(1500);
    await clickAt(last(`(x) => x === ${JSON.stringify(from)}`), 'e-mail');
    await type('input[placeholder*="@"], input[inputmode=email], input[type=email]', to);
    await sleep(300);
    await clickAt(last(`(x) => x === 'E-postayı Güncelle'`), 'save e-mail');
    await until(`!!document.querySelector('input[placeholder="6 haneli kod"]')`, 'code field', 15000);
    return mails.filter((m) => m.to === to).at(-1);
  };
  const changed = await changeEmail('eski@test.dev', 'yeni@test.dev');
  ok(own.email === 'eski@test.dev', 'sign-in address stays the same until the new one is verified');
  await type('input[placeholder="6 haneli kod"]', changed.code);
  await clickAt(last(`(x) => x === 'Kodu Onayla'`), 'confirm code');
  await until(`!document.querySelector('input[placeholder="6 haneli kod"]')`, 'verified', 15000);
  ok(own.email === 'yeni@test.dev' && own.verified, 'new address works after the code');
  await open('#/Profile');
  await until(has('yeni@test.dev'), 'still signed in', 15000);
  ok(true, 'the session survives the change');
  const second = await changeEmail('yeni@test.dev', 'son@test.dev');
  await send('Page.navigate', { url: 'about:blank' });
  await send('Page.navigate', { url: second.link });
  await until(`!!document.querySelector('dialog[open]')`, 'confirmation dialog', 15000);
  ok(own.email === 'yeni@test.dev', 'opening the link alone changes nothing');
  await js(`[...document.querySelectorAll('dialog button')].find((b) => b.textContent === 'E-postamı Doğrula').click()`);
  await until(`document.querySelector('dialog[open]')?.innerText.includes('tekrar giriş yap')`, 'sign in again', 15000);
  await js(`document.querySelector('dialog button').click()`);
  await until(`!!document.querySelector('input[type=password]')`, 'login form', 15000);
  ok(own.email === 'son@test.dev', 'link changes the address and asks to sign in again');
  await loginForm();
  await login('son@test.dev');
  await open('#/Profile');
  await until(has('son@test.dev'), 'profile', 15000);
  await sleep(1500);
  await clickAt(`[...document.querySelectorAll('div')].filter((e) => e.children.length === 0 && /^(Hesabı(mı)? Sil|Delete Account)$/i.test(e.textContent.trim())).at(-1)`, 'delete account');
  await clickAt(last(`(x) => x === 'Continue'`), 'continue');
  await type('input[placeholder="Type DELETE to confirm"]', 'DELETE');
  await clickAt(last(`(x) => /^Evet, Sil/i.test(x)`), 'confirm deletion');
  await until(`!!document.querySelector('input[type=password]')`, 'login form after deletion', 15000);
  ok(!accounts.includes(own) && !(await all('users')).some((u) => u.username === 'Eski') && accounts.length === 2, 'account and profile are deleted; others remain');
}
