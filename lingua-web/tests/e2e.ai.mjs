// Voice practice and personal Groq key, on both routes: Render proxy and direct Groq.
export default async function run(t) {
  const { ME, PASSWORD, calls, js, until, has, click, clickAt, type, open, shot, ok, step, size, send, origin, sleep } = t;
  await size(420, 860);
  await send('Page.navigate', { url: `${origin}/app/` });
  await until('document.readyState === "complete"', 'load');
  await js(`(() => { const set = (k, v) => localStorage.setItem('lingua:' + k, JSON.stringify(v)); set('@app_onboarding_done', true); set('@app_native_lang', 'tr'); set('@app_learning_lang', 'en'); set('@lingua_ui_lang_mode_v1', 'native'); set('@lingua_spotlight_tour_done_v1', true); set('@lingua_ai_consent_v1', true); })()`);
  await send('Page.reload');
  await type('input:not([type=password])', ME);
  await type('input[type=password]', PASSWORD);
  await clickAt(`[...document.querySelectorAll('div')].filter((e) => e.textContent.trim().endsWith('→') && e.children.length === 0).at(-1)`, 'login');
  await until(has('Sohbetler'), 'dashboard', 15000);
  await js(`location.hash = '#/WordList'`);
  await sleep(2500);
  ok(await js(`location.pathname === '/app/kelimeler'`), 'a screen opened right after login stays open');

  const practise = async (name) => {
    await open('#/VideoCall');
    await until(has('Coffee Shop'), 'scenario list');
    await sleep(1800);
    if (await js(has('Atla'))) await click('Atla');
    await sleep(500);
    await clickAt(`[...document.querySelectorAll('div')].filter((e) => e.textContent.trim() === 'Coffee Shop Conversation & Service' && e.children.length === 0).at(-1)`, 'scenario');
    await sleep(2500);
    if (await js(has('Atla'))) await click('Atla').catch(() => {});
    await sleep(500);
    await shot(`ai-${name}-call`);
    // The microphone and stop buttons only hold an icon, so they are found by size.
    const mic = `[...document.querySelectorAll('div[tabindex="0"]')].filter((e) => Math.round(e.getBoundingClientRect().width) >= 60 && Math.round(e.getBoundingClientRect().width) <= 80 && getComputedStyle(e).borderRadius !== '0px' && e.getBoundingClientRect().top > 550 && !e.textContent.trim().match(/[a-zçğıöşü]/i)).at(-1)`;
    await until(`!document.body.innerText.includes('Yapay zeka konuşuyor')`, 'greeting spoken', 20000);
    await clickAt(mic, 'start speaking');
    await sleep(2500);
    await shot(`ai-${name}-recording`);
    await clickAt(mic, 'send speech');
    await until(has('hello there'), 'transcript', 12000);
    await until(has('What would you like to order today?'), 'AI answer', 12000);
    await shot(`ai-${name}-answer`);
  };

  step('Voice practice through Render');
  await practise('proxy');
  const stt = calls.find((c) => c.path === '/api/ai/groq/whisper');
  const head = Buffer.from(stt.json.audioBase64.slice(0, 32), 'base64');
  const isMp4 = head.subarray(4, 8).toString() === 'ftyp';
  ok(stt.json.filename === (isMp4 ? 'voice.m4a' : 'voice.webm') && stt.json.mimeType === (isMp4 ? 'audio/mp4' : 'audio/webm'), `Whisper receives matching format ${stt.json.mimeType} / ${stt.json.filename}`);
  ok(stt.auth.startsWith('Bearer '), 'request carries the Firebase token');
  ok(!calls.some((c) => c.host === 'api.groq.com'), 'no direct Groq call without a personal key');

  step('Personal Groq key');
  await open('#/Mentor');
  await until(`!!document.querySelector('textarea')`, 'mentor');
  await sleep(1200);
  await click('Key / Pro');
  await sleep(700);
  await shot('ai-access');
  ok(await js(`${has('Pro’ya bak')} && ${has('Key Bağla')}`), 'choice dialog offers Pro and an own key');
  await click('Key Bağla');
  await type('input[placeholder^="gsk_"]', 'gsk_personalkey1234567890');
  await click('Kaydet ve Devam Et');
  await until(`(localStorage.getItem('lingua:@app_ai_api_key_${ME.toLowerCase()}') || '').includes('gsk_personalkey')`, 'key saved');
  ok(calls.some((c) => c.host === 'api.groq.com' && c.path.endsWith('/models')), 'key is verified against Groq before saving');
  await practise('direct');
  const direct = calls.find((c) => c.host === 'api.groq.com' && c.path.endsWith('/transcriptions'));
  ok(direct?.auth === 'Bearer gsk_personalkey1234567890', 'speech goes straight to Groq with the personal key');
  ok(!calls.some((c) => c.host === 'linguaweb.onrender.com' && (c.body || '').includes('gsk_personalkey')), 'personal key is never sent to Render');
}
