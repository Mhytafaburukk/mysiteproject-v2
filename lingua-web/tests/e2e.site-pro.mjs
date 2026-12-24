// Pro page: soon, prices, payment, settings, cancelling, labels, legal pages. Paddle itself is replaced by a stand-in.
import { go, overflow, signIn } from './e2e.site.mjs';

export default async function run(t) {
  const { billing, js, until, shot, ok, step, send, sleep, size, clickAt, calls, errors, has, origin } = t;
  const at = (text, root = 'document') => `[...${root}.querySelectorAll('button, a, [role=button]')].filter((b) => b.innerText.includes(${JSON.stringify(text)})).at(-1)`;
  const day = (n) => new Date(Date.now() + n * 864e5).toISOString();
  const active = { isPro: true, proPlan: 'year', proExpiresAt: day(31), renewsAt: day(30), endsAt: null, status: 'active', provider: 'paddle' };
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.Paddle = { log: [], Environment: { set: (e) => window.Paddle.log.push(['env', e]) }, Initialize: (o) => { window.Paddle.log.push(['init', o.token]); window.Paddle.cb = o.eventCallback; }, Checkout: { open: (o) => window.Paddle.log.push(['open', o.transactionId, o.settings.displayMode]), close: () => {} } };` });
  await signIn(t);

  step('Before Paddle is set up');
  await go(t, '/pro'); await until(has('Yakında'), 'soon'); await sleep(1500);
  ok(!(await js(has('Pro’ya geç'))), 'nothing can be bought'); await shot('pro-soon');

  step('Payment');
  billing.on = true;
  await go(t, '/pro'); await until(has('€39.99'), 'prices of the server');
  await sleep(1500);
  ok(await js(`${has('€4.99')} && ${has('%33 daha ucuz')} && ${has('Test modu')}`), 'both prices, saving and test note');
  for (const [w, h] of [[1024, 768], [1440, 900]]) { await size(w, h); await sleep(300); const bad = await js(overflow); ok(!bad.length, `fits ${w} ${bad.join('|')}`); await shot(`pro-${w}`); }
  await clickAt(`document.querySelector('.plan input')`, 'monthly'); await clickAt(at('Pro’ya geç'), 'buy');
  await until(`window.Paddle.log.some((x) => x[0] === 'open')`, 'payment window');
  const log = await js('window.Paddle.log');
  ok(JSON.stringify(log) === JSON.stringify([['env', 'sandbox'], ['init', 'test_x'], ['open', 'txn_test', 'overlay']]), 'Paddle’s own window, sandbox');
  const sent = calls.find((c) => c.path === '/api/billing/checkout');
  ok(sent.auth.startsWith('Bearer ') && JSON.stringify(sent.json) === '{"plan":"month"}', 'only the plan and the session are sent, no uid');
  await js(`window.Paddle.cb({ name: 'checkout.closed' })`); await sleep(400);
  ok(!(await js(has('Pro üyesin'))), 'closing the window gives nothing');
  await clickAt(at('Pro’ya geç'), 'buy again'); await sleep(500);
  await js(`window.Paddle.cb({ name: 'checkout.completed' })`);
  await until(has('onay bekleniyor'), 'waits for the server'); ok(!(await js(has('Pro üyesin'))), 'the browser’s word alone does not open Pro');
  billing.doc = active; t.users[t.ME].isPro = true;
  await until(has('Ödemen onaylandı'), 'confirmed', 9000); await until(has('Pro üyesin'), 'member'); await shot('pro-paid');

  step('Settings');
  await clickAt(at('Aboneliği yönet'), 'manage'); await until(`location.pathname === '/app/profil/abonelik'`, 'own address');
  await until(has('tarihinde yenilenecek'), 'renewal date'); await sleep(300); await shot('pro-settings');
  await clickAt(at('İptal et'), 'cancel'); await until(`!!document.querySelector('.dialog')`, 'question');
  billing.onCancel = () => { billing.doc = { ...active, renewsAt: null, endsAt: day(30) }; };
  await clickAt(at('Aboneliği iptal et', "document.querySelector('.dialog')"), 'confirm');
  await until(has('tarihine kadar açık'), 'Pro until the end of the period', 9000); await shot('pro-cancelled');
  billing.onKeep = () => { billing.doc = active; };
  await clickAt(at('Aboneliğe devam et'), 'keep'); await until(has('tarihinde yenilenecek'), 'renews again', 9000); ok(true, 'cancel and undo');
  billing.doc = { ...active, status: 'past_due', renewsAt: null };
  await go(t, '/profil/abonelik'); await until(has('Son ödeme alınamadı'), 'failed payment', 9000); ok(true, 'a failed payment asks for a new card');

  step('Labels');
  billing.doc = { isPro: false, status: 'canceled', proExpiresAt: day(-1) }; t.users[t.ME].isPro = false;
  await go(t, '/senaryolar'); await until('!!' + at('Seçenekler'), 'options'); await sleep(1500);
  await clickAt(at('Seçenekler'), 'options'); await until(`location.pathname === '/app/pro'`, 'Pro page');
  await clickAt(at('API anahtarı ekle'), 'own key'); await until(`!!document.querySelector('.dialog input')`, 'key window'); await shot('pro-key'); ok(true, 'own key stays possible');
  await go(t, '/profil/tema'); await until(`!!document.querySelector('.theme-card .tag')`, 'locked theme'); await sleep(1200);
  await clickAt(`document.querySelector('.theme-card .tag').closest('button')`, 'locked theme'); await until(`location.pathname === '/app/pro'`, 'Pro page from a locked theme');
  for (const page of ['/', '/kelimeler', '/senaryolar', '/gelisim', '/profil/tercihler']) { await go(t, page); await sleep(500); ok(!(await js(`/web’de yakında/i.test(document.body.innerText)`)), `${page}: no "coming soon"`); }

  step('Link from a mail of Paddle');
  await go(t, '/pro?_ptxn=txn_mail'); await until(`window.Paddle.log.some((x) => x[1] === 'txn_mail')`, 'payment opens by itself', 9000); ok(true, 'open payment can be finished');

  step('Phone');
  await size(420, 860); await go(t, '/pro').catch(() => {}); await until(has('Pro’ya geç'), 'phone page', 12000); await sleep(1000);
  ok(await js(`${has('€39.99')} && document.documentElement.scrollWidth <= 420`), 'prices on the phone view'); await shot('pro-phone');

  step('Legal pages');
  for (const page of ['kullanim-sartlari', 'gizlilik', 'iade']) {
    const text = await (await fetch(`${origin}/app/${page}.html`)).text();
    ok(text.includes('<mark>[DESTEK E-POSTASI]</mark>') && text.includes('Paddle'), page);
  }
  ok(!errors.some((e) => !/Failed to load|\[Firestore|@firebase/i.test(e)), `no page errors ${errors.find((e) => !/Failed to load|\[Firestore|@firebase/i.test(e))?.slice(0, 300) || ''}`);
}
