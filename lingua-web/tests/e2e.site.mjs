// Opens desktop pages by their address, takes pictures and looks for overflow, errors and phone leftovers.
//   PAGES=/,/kelimeler SIZES=1440,1024 node tests/e2e.mjs <shots> e2e.site.mjs
export const PAGES = ['/', '/kelimeler', '/kelimeler/test', '/kelimeler/eslestirme', '/kelimeler/cumle', '/kelimeler/karisik', '/tekrar',
  '/sohbetler', '/sohbetler/Ayşe', '/senaryolar', '/senaryolar/cafe_custom_order', '/senaryolar/free_talk', '/senaryolar/yeni', '/egitmen', '/mulakat',
  '/gelisim', '/gelisim/zayif', '/gelisim/raporlar', '/profil', '/profil/tercihler', '/profil/tema', '/profil/gizlilik', '/profil/hesap', '/profil/abonelik', '/profil/kelimeler', '/uye/Ayşe', '/pro'];

export async function signIn(t) {
  const { ME, PASSWORD, js, until, type, clickAt, size, send, origin } = t;
  await size(1440, 900);
  await send('Page.navigate', { url: `${origin}/app/` });
  await until('document.readyState === "complete"', 'load');
  await js(`(() => { const set = (k, v) => localStorage.setItem('lingua:' + k, JSON.stringify(v)); set('@app_onboarding_done', true); set('@app_native_lang', 'tr'); set('@app_learning_lang', 'en'); set('@lingua_ui_lang_mode', 'native'); })()`);
  await send('Page.reload');
  await type('input:not([type=password])', ME);
  await type('input[type=password]', PASSWORD);
  await clickAt(`[...document.querySelectorAll('div')].filter((e) => e.textContent.trim().endsWith('→') && e.children.length === 0).at(-1)`, 'login');
  await until(`!!document.querySelector('.navbar')`, 'navigation bar', 15000);
}

export const go = async (t, page) => {
  await t.send('Page.navigate', { url: `${t.origin}/app${encodeURI(page)}` });
  await t.until(`!!document.querySelector('#page .wrap')?.innerText.trim() && !document.querySelector('#page .loading')`, page, 12000);
};

export const overflow = `(() => {
  const bad = [];
  const root = document.querySelector('#page'), limit = root.getBoundingClientRect();
  if (root.scrollWidth > root.clientWidth + 1) bad.push('page scrolls sideways');
  for (const e of root.querySelectorAll('*')) {
    const r = e.getBoundingClientRect(); if (!r.width || !r.height || e.closest('.site-bg, .sr, svg, .icon')) continue;
    if (![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    if (r.right > limit.right + 1 || r.left < limit.left - 1) bad.push('outside: ' + e.textContent.trim().slice(0, 40));
    const s = getComputedStyle(e);
    if (e.scrollWidth > e.clientWidth + 2 && s.overflowX === 'visible' && s.display !== 'inline') bad.push('too long: ' + e.textContent.trim().slice(0, 40));
  }
  return [...new Set(bad)].slice(0, 6);
})()`;

export default async function run(t) {
  const { ok, step, size, js, shot, errors, sleep } = t;
  await signIn(t);
  const pages = process.env.PAGES ? process.env.PAGES.split(',') : PAGES;
  const broken = [];
  for (const width of (process.env.SIZES || '1440,1024').split(',').map(Number)) {
    step(`${width} px`);
    await size(width, width === 1024 ? 768 : 900);
    for (const page of pages) {
      const seen = errors.length;
      await go(t, page);
      await sleep(Number(process.env.WAIT) || 700);
      const spill = await js(overflow);
      const fresh = errors.slice(seen).filter((e) => !/Failed to load resource|\[Firestore|@firebase/i.test(e));
      const name = `${width}${page.replaceAll('/', '-').replace(/-$/, '-panel')}`;
      await shot(name);
      if (process.env.TALL) { // the whole page in one picture
        const h = await js(`document.querySelector('#page').scrollHeight + 64`);
        await size(width, Math.min(5000, Math.max(900, h))); await sleep(250); await shot(`${name}-tall`); await size(width, width === 1024 ? 768 : 900);
      }
      const good = !spill.length && !fresh.length;
      console.log(`  ${good ? 'ok ' : 'BAD'} ${page} ${spill.join(' | ')} ${fresh[0]?.slice(0, 300) || ''}`);
      if (!good) broken.push(`${width}${page}`);
    }
  }
  ok(broken.length === 0, `desktop pages open without errors or overflow ${broken.join(', ')}`);
}
