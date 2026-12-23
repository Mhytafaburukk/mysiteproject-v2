// Login and sign-up at phone, tablet and desktop widths.
export default async function run(t) {
  const { js, until, clickAt, shot, ok, step, size, send, origin, sleep } = t;
  await size(390, 844);
  await send('Page.navigate', { url: `${origin}/app/` });
  await until('document.readyState === "complete"', 'load');
  await js(`(() => { const set = (k, v) => localStorage.setItem('lingua:' + k, JSON.stringify(v)); set('@app_onboarding_done', true); set('@app_native_lang', 'tr'); set('@app_learning_lang', 'en'); set('@lingua_ui_lang_mode_v1', 'native'); })()`);
  await send('Page.reload');
  await until(`!!document.querySelector('input[type=password]')`, 'login form', 15000);
  await sleep(3200);
  const box = (sel) => js(`(() => { const r = (${sel}).getBoundingClientRect(); return { left: r.left, right: r.right, width: r.width, top: r.top, bottom: r.bottom }; })()`);
  const title = `[...document.querySelectorAll('div')].filter((e) => e.children.length === 0 && e.textContent === 'Lingua').at(-1)`;
  const card = `(document.querySelector('input[type=password]')?.parentElement || document.querySelector('input').parentElement.parentElement).parentElement`;
  for (const mode of ['login', 'signup']) {
    step(mode);
    if (mode === 'signup') await clickAt(`[...document.querySelectorAll('div')].filter((e) => e.children.length === 0 && /^(Kayıt Ol|Kaydol)$/i.test(e.textContent.trim())).at(-1)`, 'sign-up tab');
    for (const [w, h] of [[390, 844], [768, 1024], [899, 900], [900, 900], [1440, 900]]) {
      await size(w, h);
      await sleep(1100);
      const c = await box(card); const l = await box(title); const page = await box('document.body');
      ok(page.width === w && await js('document.documentElement.scrollWidth <= innerWidth && getComputedStyle(document.body).boxShadow === "none"'), `${w}px: background fills the window, no side lines or overflow`);
      if (w >= 900) ok(l.right < c.left && c.width <= 440.5 && c.bottom <= h, `${w}px: intro left, form right (${Math.round(c.width)}px)`);
      else ok(l.bottom <= c.top && c.width <= 472.5 && Math.abs(c.left + c.width / 2 - w / 2) < 1, `${w}px: phone layout (${Math.round(c.width)}px form)`);
      if (![899, 900].includes(w)) await shot(`auth-${mode}-${w}`);
    }
  }
}
