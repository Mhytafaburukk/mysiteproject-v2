export default async function run(t) {
  const { ME, PEER, PAIR, PASSWORD, users, messages, calls, errors, external, mobile, js, until, has, click, clickAt, byText, type, open, shot, ok, step, size, send, origin, sleep } = t;

  step('Onboarding');
  await size(420, 860);
  await send('Page.navigate', { url: `${origin}/app/` });
  await until(has('GET STARTED'), 'onboarding', 15000);
  await sleep(700);
  await shot('01-onboarding');
  ok(await js('document.documentElement.scrollWidth <= innerWidth'), 'no horizontal overflow on phone width');
  await sleep(1500);
  await click('GET STARTED');
  await click('Turkish');
  await sleep(400);
  await shot('02-languages');
  const cta = '[...document.querySelectorAll("[aria-label]")].at(-1)';
  await clickAt(cta, 'continue');
  await until(has('Groq, Google Gemini'), 'consent step');
  ok(await js(has('güvenli şekilde')), 'interface switches to the chosen native language');
  // The notice starts ticked; make sure finishing works from this state.
  await clickAt(cta, 'finish');

  step('Login');
  const userInput = 'input:not([type=password])';
  await until(`!!document.querySelector('input[type=password]')`, 'login form', 12000);
  await shot('03-login');
  const submit = `[...document.querySelectorAll('div')].filter((e) => e.textContent.trim().endsWith('→') && e.children.length === 0).at(-1)`;
  await type(userInput, ME);
  await type('input[type=password]', 'yanlis-sifre');
  await clickAt(submit, 'login');
  await until(`!!document.querySelector('dialog[open]')`, 'error dialog');
  ok(await js(`document.querySelector('dialog').innerText.includes('hatalı')`), 'wrong password is rejected with a visible message');
  ok((await js(`localStorage.getItem('lingua:@app_user')`)) === null, 'no local session after a wrong password');
  await js(`document.querySelector('dialog button').click()`);
  await type('input[type=password]', PASSWORD);
  await clickAt(submit, 'login');
  await until(has('Sohbetler'), 'dashboard', 15000);
  ok(true, 'correct password signs in');
  ok(!(await js(`JSON.stringify(localStorage)`)).includes(PASSWORD), 'password is not written to localStorage');
  await sleep(2500);
  await shot('04-dashboard');
  await js(`localStorage.setItem('lingua:@lingua_spotlight_tour_done_v1', 'true')`);

  step('Low-read architecture');
  ok(calls.some((c) => c.path === '/api/community/users'), 'community list comes from the Render cache');
  const listReads = calls.filter((c) => c.host.startsWith('firestore') && c.json?.structuredQuery?.from?.[0]?.collectionId === 'users' && !c.json.structuredQuery.where);
  ok(listReads.length === 0, 'no full users query against Firestore');

  step('Refresh and history');
  await open('#/Progress');
  await until(has('7 Günlük Aktivite'), 'progress screen');
  ok((await js('location.hash')) === '#/Progress', 'refresh keeps the screen and the session');
  await sleep(1200);
  await shot('05-progress');
  // Shown once and marked as seen when it opens, so the reload above may already have used it up.
  if (await js(has('Daha Sonra'))) await click('Daha Sonra');
  await sleep(500);
  await click('Sohbetler');
  await until(`location.hash === '#/Sohbetler'`, 'chat list route');
  await until(has(PEER), 'conversation from mobile user');
  ok(await js(has('Mobilden selam')), 'message preview from mobile is decrypted');
  await sleep(600);
  await shot('06-chats');
  await js('history.back()');
  await until(`location.hash === '#/Progress' && ${has('7 Günlük Aktivite')}`, 'browser back');
  ok(true, 'browser Back returns to the previous screen');

  step('Encrypted messaging');
  await open(`#/DirectMessage?partner=${encodeURIComponent(PEER)}`);
  await until(has('Mobilden selam 👋'), 'message encrypted by mobile code');
  ok(true, 'mobile -> web message is readable');
  await click('Başla');
  await sleep(400);
  await type('textarea', 'Web’den şifreli merhaba ğüşiöç');
  await clickAt('document.querySelector("textarea").nextElementSibling', 'send');
  await until(has('Web’den şifreli merhaba ğüşiöç'), 'sent bubble');
  await sleep(500);
  const text = messages.at(-1);
  ok(text.sender === ME && text.receiver === PEER && text.pairId === PAIR && text.senderId === 'fb_me' && text.receiverId === 'fb_peer', 'message document matches the mobile schema');
  ok(!text.content.includes('merhaba') && mobile.decryptContent(text.content, text.pairId) === 'Web’den şifreli merhaba ğüşiöç', 'web -> mobile message is encrypted and decrypts with mobile code');
  ok(calls.some((c) => c.method === 'POST' && c.path === '/api/dm/signal'), 'sending notifies /api/dm/signal');

  step('Voice message');
  await sleep(600);
  await clickAt('document.querySelector("textarea").nextElementSibling', 'microphone');
  await until(`!document.querySelector('textarea')`, 'recording');
  await sleep(3000);
  await shot('07-recording');
  const before = messages.length;
  await clickAt(`[...document.querySelectorAll('div')].filter((e) => getComputedStyle(e).cursor === 'pointer' && e.offsetParent).at(-1)`, 'send voice');
  for (let i = 0; i < 60 && messages.length === before; i += 1) await sleep(100);
  const voice = messages.at(-1);
  ok(messages.length === before + 1 && voice.messageType === 'audio', 'voice message is stored');
  const audio = Buffer.from(mobile.decryptContent(voice.mediaData, voice.pairId), 'base64');
  const kind = audio.subarray(4, 8).toString() === 'ftyp' ? 'mp4' : audio.subarray(0, 4).toString('hex') === '1a45dfa3' ? 'webm' : 'other';
  const perMinute = Math.round((voice.mediaData.length / voice.audioDurationSec) * 60 / 1024);
  console.log(`      format ${kind}, ${audio.length} bytes, ${voice.audioDurationSec}s, ~${perMinute} KB per minute stored`);
  ok(kind !== 'other', 'voice decrypts with mobile code to a valid audio file');
  ok(perMinute < 1000, '60 s fits a 1 MiB Firestore document');
  await sleep(800);
  await shot('08-dm');
  await js(`(() => { window.media = {}; const p = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { ['playing', 'pause', 'error'].forEach((n) => this.addEventListener(n, () => { window.media[n] = performance.now(); })); return p.call(this); }; })()`);
  await clickAt(`[...document.querySelectorAll('div')].filter((e) => e.textContent.trim() === '0:03' && e.children.length === 0).at(-1).parentElement.querySelector('[tabindex]') || [...document.querySelectorAll('div')].filter((e) => e.textContent.trim() === '0:03' && e.children.length === 0).at(-1).parentElement`, 'play voice');
  await until('window.media.pause > 0 || window.media.error > 0', 'voice playback to finish');
  const seconds = await js('(window.media.pause - window.media.playing) / 1000');
  ok(seconds > voice.audioDurationSec - 0.8 && !(await js('window.media.error')), `voice message plays to the end in the browser (${seconds.toFixed(1)}s)`);
  const longText = 'This is a deliberately long message that has to wrap inside the bubble instead of running off the side of the screen.';
  messages.push({ ...messages[0], id: 'long', content: mobile.encryptContent(longText, PAIR), createdAt: new Date().toISOString() });

  {
    step('Photo message');
    await js(`(() => { const c = HTMLInputElement.prototype.click; HTMLInputElement.prototype.click = function () {
      if (this.type !== 'file') return c.call(this);
      const cv = document.createElement('canvas'); cv.width = 3000; cv.height = 2000; const x = cv.getContext('2d');
      const d = x.createImageData(3000, 2000); for (let i = 0; i < d.data.length; i += 1) d.data[i] = Math.random() * 255; x.putImageData(d, 0, 0);
      cv.toBlob((b) => { const dt = new DataTransfer(); dt.items.add(new File([b], 'a.jpg', { type: 'image/jpeg' })); this.files = dt.files; this.dispatchEvent(new Event('change')); }, 'image/jpeg', 0.95);
    }; })()`);
    const count = messages.length;
    await clickAt('document.querySelector("textarea").parentElement.children[0]', 'photo');
    await sleep(500);
    await shot('09-photo-source');
    await clickAt(`[...document.querySelectorAll('div')].filter((e) => /^(Galeri|Gallery)/i.test(e.textContent.trim()) && e.children.length === 0 && e.offsetParent).at(-1)`, 'gallery');
    for (let i = 0; i < 80 && messages.length === count; i += 1) await sleep(100);
    const photo = messages.at(-1);
    ok(photo.messageType === 'image', 'photo message is stored');
    ok(photo.mediaData.length < 1_000_000, `worst-case photo fits Firestore (${Math.round(photo.mediaData.length / 1024)} KB)`);
    ok(mobile.decryptContent(photo.mediaData, photo.pairId).startsWith('data:image/jpeg;base64,/9j/'), 'photo decrypts with mobile code to a JPEG');
  }

  step('Every screen renders');
  const broken = [];
  for (const [name, params] of [['Dashboard'], ['DirectMessage', `?partner=${encodeURIComponent(PEER)}`], ['Sohbetler'], ['Progress'], ['WordList'], ['WordQuiz'], ['WordMatch'], ['DailyReview'], ['Mentor'], ['MockInterview'], ['VideoCall'], ['Profile'], ['OtherProfile', `?targetUsername=${encodeURIComponent(PEER)}`], ['Pro']]) {
    const seen = errors.length;
    await open(name === 'Dashboard' ? '#/' : `#/${name}${params || ''}`);
    await until(`document.querySelector('#root').innerText.trim().length > 60 && !document.querySelector('input[type=password]')`, name);
    await sleep(1100);
    await shot(`screen-${name}`);
    const spill = await js(`(() => { const limit = document.querySelector('#root').getBoundingClientRect().right + 1; const inScroller = (e) => { for (let p = e.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX) && p.scrollWidth > p.clientWidth + 1 && p.id !== 'root') return true; return false; }; return [...document.querySelectorAll('[dir=auto]')].filter((e) => e.textContent.trim() && e.offsetParent && e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().right > limit && !inScroller(e)).map((e) => e.textContent.trim().slice(0, 40)).slice(0, 3); })()`);
    if (spill.length) { console.log('  BAD', name, 'text outside the screen:', spill); broken.push(name); }
    const fresh = errors.slice(seen).filter((e) => !/Failed to load resource|\[Firestore|@firebase/i.test(e));
    const good = fresh.length === 0 && (await js('location.hash')).startsWith(name === 'Dashboard' ? '#/' : `#/${name}`);
    console.log(`  ${good ? 'ok ' : 'BAD'} ${name}${fresh.length ? ` -> ${fresh[0].slice(0, 300)}` : ''}`);
    if (!good) broken.push(name);
  }
  ok(broken.length === 0, `all screens open without errors ${broken.join(', ')}`);

  step('Desktop layout');
  await size(1440, 900);
  await open('#/');
  await until(has('Sohbetler'), 'desktop');
  await sleep(1200);
  await shot('10-desktop');
  const box = await js(`(() => { const r = document.querySelector('#root').getBoundingClientRect(); return [r.x, r.width]; })()`);
  ok(box[1] === 520 && box[0] === 460, 'app is a centred column on wide screens');

  step('Pro on the web');
  await size(420, 860);
  await open('#/Pro');
  await until(has('Pro web’de yakında'), 'coming soon notice');
  ok(!(await js(`/Satın Al|Google Play|Android|₺/i.test(document.body.innerText)`)), 'Pro page offers no purchase, price or Android link');
  await shot('pro');
  await open('#/Profile');
  await until(has('Pro web’de yakında'), 'coming soon label in profile');
  ok(!(await js(has('Pro’ya Geç'))), 'profile no longer invites to buy Pro');

  step('Hidden tab');
  await open(`#/DirectMessage?partner=${encodeURIComponent(PEER)}`);
  await until(has('Mobilden selam'), 'chat');
  await sleep(1500);
  await js(`(() => { Object.defineProperty(document, 'hidden', { get: () => true }); Object.defineProperty(document, 'visibilityState', { get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); })()`);
  await sleep(1500);
  const mark = calls.length;
  await sleep(32000);
  const reads = calls.slice(mark).filter((c) => c.host.startsWith('firestore') && !/Listen|Write/.test(c.path) && !(c.method === 'PATCH'));
  ok(reads.length === 0, `hidden tab makes no Firestore reads over a polling cycle ${reads.map((c) => c.path).join(', ')}`);

  step('Logout and quota');
  t.setQuota(true);
  await open('#/');
  await until(has('Sohbetler'), 'cached start with exhausted quota');
  ok(true, 'app still opens when Firestore returns 429');
  t.setQuota(false);
  await js(`localStorage.setItem('lingua:@app_ai_api_key_${ME.toLowerCase()}', '"gsk_test"')`);
  await open('#/Profile');
  await clickAt(`[...document.querySelectorAll('div')].filter((e) => getComputedStyle(e).cursor === 'pointer' && e.getBoundingClientRect().top < 60 && e.getBoundingClientRect().left > 200)[0]`, 'logout icon');
  await click('Çıkış Yap');
  await until(`!!document.querySelector('input[type=password]')`, 'login form after logout');
  const left = await js(`(async () => { const db = await new Promise((r) => { const q = indexedDB.open('lingua-web', 1); q.onsuccess = () => r(q.result); }); const big = await new Promise((r) => { const q = db.transaction('kv').objectStore('kv').getAllKeys(); q.onsuccess = () => r(q.result); }); return [...Object.keys(localStorage), ...big].filter((k) => /chat_cache|CONVLIST|ai_api_key/.test(k)); })()`);
  ok(left.length === 0, `logout clears decrypted chats and the personal AI key ${left.join(', ')}`);
  await send('Page.reload');
  await until(`!!document.querySelector('input[type=password]')`, 'still signed out after refresh', 12000);
  ok(true, 'session stays closed after refresh');
}
