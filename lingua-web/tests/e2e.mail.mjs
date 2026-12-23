// Verification e-mail at sign-up and on "send again". Needs FIRESTORE_EMULATOR (see rules.mjs).
export default async function run(t) {
  const { accounts, emulator, mail, calls, js, until, has, clickAt, type, shot, ok, step, size, send, origin, sleep } = t;
  if (!emulator) throw new Error('Set FIRESTORE_EMULATOR');
  await size(420, 900);
  await send('Page.navigate', { url: `${origin}/app/` });
  await until('document.readyState === "complete"', 'load');
  await js(`(() => { const set = (k, v) => localStorage.setItem('lingua:' + k, JSON.stringify(v)); set('@app_onboarding_done', true); set('@app_native_lang', 'tr'); set('@app_learning_lang', 'en'); set('@lingua_ui_lang_mode_v1', 'native'); })()`);
  const last = (cond) => `[...document.querySelectorAll('div')].filter((e) => e.children.length === 0 && (${cond})(e.textContent.trim())).at(-1)`;
  const fill = async (values) => {
    await js(`document.querySelectorAll('input').forEach((e, i) => e.setAttribute('data-n', i))`);
    for (const [i, v] of values.entries()) await type(`input[data-n="${i}"]`, v);
  };
  const form = async () => { await send('Page.reload'); await until(`!!document.querySelector('input[type=password]')`, 'login form', 15000); await sleep(2500); };
  const signUp = async (name, email) => {
    await form();
    await clickAt(last(`(x) => /^(Kayıt Ol|Kaydol)$/i.test(x)`), 'register tab');
    await until('document.querySelectorAll("input").length === 4', 'register form');
    await fill([name, email, 'gizli-sifre-1', 'gizli-sifre-1']);
    await clickAt(`document.querySelector('input[data-n="3"]').parentElement.nextElementSibling`, 'create account');
    await until(has('E-postanı Doğrula'), 'verification step', 15000);
  };
  const again = () => clickAt(last(`(x) => x.startsWith('Bağlantıyı Tekrar Gönder')`), 'send again');
  const dialog = `document.querySelector('dialog[open]')?.innerText || ''`;
  const close = () => js(`document.querySelector('dialog[open] button').click()`);

  step('Firebase accepts');
  await signUp('MailOk', 'ok@test.dev');
  const asked = calls.findIndex((c) => c.path === '/api/auth/send-verification');
  const sent = calls.findIndex((c) => c.path.endsWith(':sendOobCode'));
  ok(asked >= 0 && sent > asked, 'after fallbackRequired the app calls Firebase sendOobCode');
  ok(mail.requests.length === 1 && mail.requests[0].requestType === 'VERIFY_EMAIL' && mail.requests[0].account === 'ok@test.dev', 'exactly one request, for the new address');
  ok(!mail.requests[0].continueUrl, 'no link address is sent from a site Firebase does not list');
  ok(await js(has('ok@test.dev adresine doğrulama bağlantısı gönderdik')), 'screen says the mail was sent');

  step('Firebase refuses');
  mail.error = 'TOO_MANY_ATTEMPTS_TRY_LATER';
  await signUp('MailFail', 'fail@test.dev');
  ok(await js(has('fail@test.dev adresine gönderilemedi')) && !(await js(has('gönderdik'))), 'sign-up does not claim the mail was sent');
  ok(await js(has('Çok sık istek gönderildi')) && await js(has('auth/too-many-requests')), 'reason and code are on the screen');
  ok(accounts.some((a) => a.email === 'fail@test.dev'), 'the account is kept');
  await sleep(500);
  await shot('mail-failed');
  await again();
  await until(`(${dialog}).includes('auth/too-many-requests')`, 'error dialog');
  ok(!(await js(dialog)).includes('tekrar gönderildi'), '"send again" shows the error instead of success');
  await close();
  mail.error = '';
  const before = mail.requests.length;
  await again();
  await until(`(${dialog}).includes('tekrar gönderildi')`, 'success dialog');
  ok(mail.requests.length === before + 1 && mail.requests.at(-1).account === 'fail@test.dev', 'success appears only after an accepted request');
  await close();
  ok(await js(has('gönderdik')) && !(await js(has('auth/too-many-requests'))), 'the old error disappears');

  step('Login before verifying');
  await form();
  await fill(['ok@test.dev', 'gizli-sifre-1']);
  await clickAt(last(`(x) => x.endsWith('→')`), 'login');
  await until(has('ok@test.dev adresi henüz doğrulanmadı'), 'neutral text', 15000);
  ok(!(await js(has('gönderdik'))), 'login does not claim that a mail was sent');
  await again();
  await until(`(${dialog}).includes('tekrar gönderildi')`, 'success dialog');
  ok(mail.requests.at(-1).account === 'ok@test.dev', 'the mail goes to the account on the screen');
}
