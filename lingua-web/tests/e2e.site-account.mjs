// Desktop: first visit, settings, member page, Pro and the level test.
import { go, overflow, signIn } from './e2e.site.mjs';

export default async function run(t) {
  const { js, until, shot, ok, step, send, sleep, size, clickAt, calls, errors, origin, ME } = t;
  const press = async (key) => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key, windowsVirtualKeyCode: { Enter: 13, Escape: 27 }[key], text: type === 'keyDown' ? { Enter: '\r', Escape: undefined }[key] ?? (key.length === 1 ? key : undefined) : undefined }); await sleep(180); };
  const button = (text, root = 'document') => `[...${root}.querySelectorAll('button, a')].filter((b) => b.innerText.replace(/[\\ue000-\\uf8ff]|[\\u{f0000}-\\u{10ffff}]/gu, '').trim() === ${JSON.stringify(text)}).at(-1)`;
  const fits = async (name) => { const bad = await js(`(() => { const box = document.querySelector('.dialog') || document.querySelector('main'); return [...box.querySelectorAll('*')].filter((e) => e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflowX === 'visible' && getComputedStyle(e).display !== 'inline' && e.clientWidth).map((e) => e.className + ':' + e.innerText?.slice(0, 30)).slice(0, 4); })()`); ok(!bad.length, `${name} ${bad.join(' | ')}`); };

  const part = process.env.PART || '';
  const start = async (name) => { if (part && part !== name) return false; step(name); return true; };

  if (await start('First visit')) {
  await size(1440, 900);
  await send('Page.navigate', { url: `${origin}/app/` });
  await until(`!!document.querySelector('.welcome-in .btn-primary')`, 'welcome', 15000); await sleep(2500);
  await shot('welcome-1'); await fits('welcome 1440');
  await clickAt(`document.querySelector('.welcome-in .btn-primary')`, 'start');
  await until(`document.querySelectorAll('.welcome-in .option').length === 7`, 'native language');
  await js(`[...document.querySelectorAll('.welcome-in .option')].find((o) => o.innerText.includes('TR')).click()`);
  await sleep(300); await shot('welcome-2');
  await clickAt(`document.querySelector('.welcome-in .btn-primary')`, 'continue');
  await until(`document.querySelectorAll('.welcome-in .option').length === 6`, 'language to learn');
  await js(`document.querySelector('.welcome-in input[type=checkbox]').click()`);
  await clickAt(`document.querySelector('.welcome-in .btn-primary')`, 'finish without consent');
  await until(`!!document.querySelector('.welcome-in [role=alert]')`, 'consent is required');
  await size(1024, 768); await sleep(300); await fits('welcome 1024'); await shot('welcome-3-1024'); await size(1440, 900);
  await js(`document.querySelector('.welcome-in input[type=checkbox]').click()`);
  await clickAt(`document.querySelector('.welcome-in .btn-primary')`, 'finish');
  await until(`!!document.querySelector('input[type=password]')`, 'sign-in page', 15000);
  ok(true, 'two questions lead to the sign-in page');

  if (part === 'First visit') return;
  }
  await signIn(t);
  if (await start('Settings')) {
  await go(t, '/profil'); await sleep(2500);
  await clickAt(button('Fotoğrafı değiştir'), 'photo'); await until(`document.querySelectorAll('.avatars img').length > 5`, 'pictures'); await sleep(1200); await shot('profile-photo');
  await press('Escape');
  await js(`(() => { const e = document.querySelector('textarea'); e.focus(); e.select(); })()`); await send('Input.insertText', { text: 'Merhaba, web’den yazıyorum' });
  await clickAt(button('Kaydet'), 'save bio');
  await until(`${button('Kaydet')}.disabled`, 'saved');
  ok(calls.some((c) => c.host === 'firestore.googleapis.com' && c.body?.includes('web’den')), 'the text about me is saved');
  await clickAt(`document.querySelector('.side-nav a[href$="/tema"]')`, 'theme'); await until(`location.pathname === '/app/profil/tema'`, 'address');
  await clickAt(button('Açık'), 'light'); await until(`getComputedStyle(document.documentElement).colorScheme === 'light'`, 'light mode');
  await sleep(300); await shot('profile-theme-light');
  for (const [name, page] of [['panel', '/'], ['words', '/kelimeler'], ['progress', '/gelisim'], ['pro', '/pro']]) { await go(t, page); await sleep(2600); await shot(`light-${name}`); }
  await go(t, '/profil/tema'); await sleep(2500);
  await clickAt(button('Koyu'), 'dark');
  await js('history.back()'); await sleep(400);
  await go(t, '/profil/hesap'); await sleep(2500);
  await clickAt(button('Hesabımı sil'), 'delete'); await clickAt(button('Devam et'), 'continue');
  await until(`!!document.querySelector('.dialog input')`, 'confirmation');
  ok(await js(`document.querySelector('.dialog-foot .btn-danger').disabled`), 'the account cannot be deleted without typing the word');
  await sleep(200); await shot('profile-delete'); await press('Escape');

  }
  if (await start('Member')) {
  await go(t, '/uye/Ayşe'); await sleep(2500);
  await clickAt(button('Takip Et'), 'follow').catch(async () => clickAt(`document.querySelector('.member .btn-secondary')`, 'follow'));
  await until(`document.querySelector('.member .btn-secondary').getAttribute('aria-pressed') === 'true'`, 'following');
  await clickAt(`document.querySelector('.member .menu-trigger')`, 'more'); await clickAt(`document.querySelector('.menu-item.danger')`, 'report');
  await until(`!!document.querySelector('.dialog .radios')`, 'report window'); await press('Escape');
  ok(true, 'follow and report work');
  await go(t, '/uye/BuUyeYok'); await until(`document.querySelector('main').innerText.includes('bulunamadı')`, 'unknown member', 8000); ok(true, 'unknown member has its own message'); await sleep(1500); await shot('member-unknown');

  }
  if (await start('Pro')) {
  await go(t, '/profil/tercihler'); await sleep(2500);
  await clickAt(`document.querySelector('.pro-pill')`, 'Pro'); await until(`location.pathname === '/app/pro'`, 'Pro page'); await sleep(800);
  ok(!(await js(`/[₺$€]\\s?\\d|\\d\\s?TL/.test(document.body.innerText)`)), 'no price while Paddle is not set up');
  await clickAt(button('Geri'), 'back'); await until(`location.pathname === '/app/profil/tercihler'`, 'back to settings');

  }
  if (await start('Level test')) {
  await go(t, '/gelisim'); await until(`!!document.querySelector('.dialog')`, 'invitation'); await sleep(2000); await shot('level-invite');
  await clickAt(`document.querySelector('.dialog-foot .btn-primary')`, 'start');
  await until(`!!document.querySelector('.placement .answer')`, 'question');
  await sleep(300); await shot('level-question');
  await press('1'); ok(await js(`!!document.querySelector('.placement .answer.right')`), 'answering with a key shows the right answer');
  const seen = new Set();
  for (let i = 0; i < 40 && !(await js(`!!document.querySelector('.placement textarea')`)); i += 1) {
    const now = await js(`document.querySelector('.placement .strong').innerText`);
    if (!seen.has(now)) { seen.add(now); await fits(now); await shot(`level-${seen.size}`); }
    if (await js(`document.querySelector('.placement .answer.right') === null`)) await press('2');
    await clickAt(`document.querySelector('.dialog-foot .btn-primary')`, 'next'); await sleep(120);
  }
  ok(seen.size === 3, 'grammar, reading and listening');
  await clickAt(button('Bu bölümü atla'), 'skip writing'); await until(`!!document.querySelector('.placement blockquote')`, 'speaking'); await shot('level-speaking');
  await clickAt(button('Bu bölümü atla'), 'skip speaking'); await until(`!!document.querySelector('.placement .big-level')`, 'result'); await sleep(400); await fits('result'); await shot('level-result');
  await clickAt(button('Bitti'), 'done');
  }
  ok(!errors.some((e) => !/Failed to load|\[Firestore|@firebase/i.test(e)), `no page errors ${errors.filter((e) => !/Failed to load|\[Firestore|@firebase/i.test(e))[0]?.slice(0, 300) || ''}`);
}
