// The real app against the real rules: sign-up, login, community and messages between two people.
// Run with FIRESTORE_EMULATOR=127.0.0.1:8787 (see rules.mjs); Firebase Auth is simulated.
export default async function run(t) {
  const { accounts, emulator, mobile, js, until, has, click, clickAt, type, open, shot, ok, step, size, send, origin, sleep } = t;
  if (!emulator) throw new Error('Set FIRESTORE_EMULATOR');
  const root = `http://${emulator}/v1/projects/linguaweb-16d32/databases/(default)/documents`;
  const admin = async (path) => (await fetch(root + path, { headers: { Authorization: 'Bearer owner' } })).json();
  const plain = (d) => Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, Object.values(v)[0]]));
  const all = async (col) => ((await admin(`/${col}?pageSize=100`)).documents || []).map(plain);
  await fetch(`http://${emulator}/emulator/v1/projects/linguaweb-16d32/databases/(default)/documents`, { method: 'DELETE' });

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
  const signUp = async (name, email) => {
    if (!(await js('document.querySelectorAll("input").length === 4'))) await clickAt(last(`(x) => /^(Kayıt Ol|Kaydol)$/i.test(x)`), 'register tab');
    await until('document.querySelectorAll("input").length === 4', 'register form');
    await fill([name, email, 'gizli-sifre-1', 'gizli-sifre-1']);
    await clickAt(`document.querySelector('input[data-n="3"]').parentElement.nextElementSibling`, 'create account');
  };
  const finishSignUp = async (name, email) => {
    await signUp(name, email);
    await until(has(email), 'verification step', 15000);
    const a = accounts.find((x) => x.email === email);
    a.verified = true;
    await clickAt(last(`(x) => /doğrula/i.test(x) && x.length < 40`), 'I verified');
    await until(has('Sohbetler'), 'dashboard', 20000);
    return a;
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

  step('Sign-up');
  await loginForm();
  await js(`localStorage.setItem('lingua:@app_native_lang', '"en"'); localStorage.setItem('lingua:@app_learning_lang', '"tr"')`); // read at sign-up
  await finishSignUp('Derya', 'derya@test.dev');
  ok(true, 'sign-up, e-mail check and first login work under the rules');
  const derya = plain(await admin('/users/Derya'));
  ok(derya.firebaseUid === accounts.find((a) => a.email === 'derya@test.dev').uid && !('isPro' in derya) && !('password' in derya), 'profile belongs to the new account, without Pro or password');
  ok(derya.nativeLang === 'en' && derya.learningLang === 'tr', 'chosen languages are stored in the profile');
  await sleep(1500);
  ok(plain(await admin('/users/Derya')).emailVerified === true, 'verified flag is stored');
  await logout();
  await signUp('Derya', 'baskasi@test.dev');
  await until(`document.querySelector('dialog[open]')?.innerText.includes('zaten alınmış')`, 'name taken message', 15000);
  ok(!accounts.some((a) => a.email === 'baskasi@test.dev'), 'taken username is refused and leaves no orphan account');
  await js(`document.querySelector('dialog button').click()`);
  const kaan = await finishSignUp('Kaan', 'kaan@test.dev');

  step('Community');
  await until(has('Derya'), 'other member in the community', 15000).catch(async () => { await open('#/'); await until(has('Derya'), 'other member', 15000); });
  ok(true, 'community shows the other member through the Firestore path');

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
  ok(withAi.length === 2, 'question to the AI tutor and its answer are both stored');
  await logout();

  await login('Derya');
  ok(!accounts.some((a) => !a.email), 'login by username works and removes the temporary guest account');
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
}
