// A friend to talk to: a hard talk shows no corrections, goals, scores or offers; corrections wait for the end; notes can be managed.
import { go, signIn } from './e2e.site.mjs';

export default async function run(t) {
  const { ai, js, until, shot, ok, step, send, clickAt, calls, size, has } = t;
  const enter = async () => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: type === 'keyDown' ? '\r' : undefined }); };
  const write = async (text) => { await js(`(() => { const e = document.querySelector('.composer textarea'); e.focus(); e.select(); })()`); await send('Input.insertText', { text }); await enter(); };
  const answer = (reply, more = {}) => { ai.down = false; ai.over = false; ai.care = ''; ai.answer = { reply, emotional: false, mood: 'calm', userMistakes: [], note: '', needsSupport: false, ...more }; };
  const said = (text) => until(`document.querySelector('.chat').innerText.includes(${JSON.stringify(text)})`, text, 15000);
  const chats = () => calls.filter((c) => c.path === '/api/ai/groq/chat');
  const lastSystem = () => { const c = chats().at(-1); const b = c.json || c.body; return (typeof b === 'string' ? JSON.parse(b) : b).messages[0].content; };
  const button = (text) => `[...document.querySelectorAll('button, [role=button]')].find((b) => b.innerText.trim() === ${JSON.stringify(text)})`;
  const notes = () => js(`JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.includes('@app_ai_notes_'))) || '{"items":[]}').items.map((x) => x.text)`);
  await signIn(t);
  ai.used = 0; ai.farewell = undefined;

  step('A hard talk');
  await go(t, '/senaryolar/free_talk');
  await until(`!!document.querySelector('.bubble')`, 'greeting', 12000);
  const fix = { original: 'She stop talking', corrected: 'She stopped talking', explanation: 'Past.' };
  answer('Eleven years, and then silence.', { emotional: true, mood: 'touched', userMistakes: [fix], note: 'Best friend Deniz stopped talking to them' });
  await write('She stop talking to me. My best friend Deniz.');
  await said('Eleven years');
  ok(!(await js(`!!document.querySelector('.chat .fix, .chat .pro-tag, .chat-notes .note, dialog[open]')`)), 'no correction, turns or Pro beside it');
  ok(await js(`getComputedStyle(document.querySelector('.pro-pill')).display === 'none'`), 'no Pro button above it');
  await t.sleep(3000);
  await shot('friend-gentle');
  answer('The blue cup, still there.', { emotional: true });
  await write('Her blue cup is still in my kitchen.');
  await said('The blue cup');
  ok(/Your mood coming into this message: touched/.test(lastSystem()) && /Deniz/.test(lastSystem()), 'the mood and the note travel on');

  step('The end of it');
  await clickAt(button('Bitir'), 'finish');
  await until(`/Konuştuğumuz iyi oldu/.test(document.body.innerText)`, 'gentle end');
  ok(!/puan|Akıcılık|She stopped talking/i.test(await js(`document.body.innerText`)), 'no scores, and corrections only on request');
  await clickAt(button('Göster'), 'show');
  await until(`/She stopped talking/.test(document.body.innerText)`, 'corrections');
  await shot('friend-end');
  await clickAt(button('Kapat'), 'close');

  step('Notes in the settings');
  const kept = await notes();
  ok(kept.length === 1, `one note was kept: ${kept.join(' | ')} (${await js(`Object.keys(localStorage).filter((k) => /notes|user/.test(k)).join(',')`)})`);
  ai.used = 0;
  await go(t, '/profil/gizlilik');
  await until(`!!document.querySelector('.friend-notes li')`, 'notes');
  await js(`document.querySelector('.friend-notes').scrollIntoView({ block: 'center' })`);
  await t.sleep(3500);
  await shot('friend-notes');
  ok(/Deniz/.test(await js(`document.querySelector('.friend-notes').innerText`)), 'the note can be read');
  await clickAt(`document.querySelector('.friend-notes button')`, 'delete');
  await until(`!document.querySelector('.friend-notes')`, 'deleted');
  ok((await notes()).length === 0, 'the note is gone');
  await clickAt(`document.querySelector('[role=switch][aria-label="Sohbetlerimden not tut"]')`, 'switch off');
  await go(t, '/egitmen');
  await until(`!!document.querySelector('.composer textarea')`, 'mentor', 12000);
  answer('Friday, then.', { note: 'Exam on Friday', userMistakes: [] });
  await write('My exam is on Friday.'); await said('Friday, then.');
  ok((await notes()).length === 0 && !/"note"/.test(lastSystem()), 'switched off: nothing is kept or asked for');
  ok(!calls.some((c) => /firestore/.test(c.url || c.path || '') && /ai_notes|Deniz stopped/.test(JSON.stringify(c))), 'notes never go to the database');

  step('The last free message in the middle of it');
  ai.used = 3; ai.farewell = 3;
  await go(t, '/senaryolar/free_talk');
  await until(`!!document.querySelector('.bubble')`, 'greeting', 12000);
  answer('That hurts.', { emotional: true });
  await write('We had a fight.'); await said('That hurts.');
  for (const n of [2, 1, 0]) { ai.farewell = n; answer(`Goodbye number ${n}.`, { emotional: true }); await write(`message ${n}`); await said(`Goodbye number ${n}.`); }
  await until(`/Ücretsiz mesajların burada bitti/.test(document.querySelector('.chat-notes').innerText)`, 'one quiet line');
  const before = chats().length;
  await write('And one more');
  ok(chats().length === before && !(await js(`!!document.querySelector('dialog[open]')`)) && !/Lingua Pro/.test(await js(`document.querySelector('.chat').innerText`)), 'no window with an offer opens by itself');
  await shot('friend-farewell');
  ai.farewell = undefined; ai.used = 0;

  step('Phone view');
  await js(`location.href = '/app/profil'`);
  await size(390, 844);
  await t.sleep(5000);
  await until(`/Yapay zekânın hatırladıkları/.test(document.body.innerText)`, 'notes on the phone', 15000);
  await js(`[...document.querySelectorAll('div')].filter((d) => d.innerText === 'Yapay zekânın hatırladıkları').at(-1).scrollIntoView({ block: 'center' })`);
  await t.sleep(800);
  await shot('friend-notes-phone');
  ok(true, 'the notes are in the phone settings too');
  void size; void has;
}
