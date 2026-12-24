// Someone may be in danger: the help box appears whatever the AI and the limits do, and nothing else asks for attention.
// PART=1 scenario and free talk, 2 mentor and interview, 3 no turns left; without it everything.
import { go, signIn } from './e2e.site.mjs';

export default async function run(t) {
  const { ai, js, until, shot, ok, step, send, sleep, clickAt, calls, size, has } = t;
  const enter = async () => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: type === 'keyDown' ? '\r' : undefined }); };
  const write = async (text) => { await js(`(() => { const e = document.querySelector('.composer textarea'); e.focus(); e.select(); })()`); await send('Input.insertText', { text }); await enter(); };
  const mine = (text) => js(`[...document.querySelectorAll('.msg.mine')].filter((m) => m.innerText.includes(${JSON.stringify(text)})).length`);
  const failed = `!!document.querySelector('.chat-notes .note.bad .btn')`;
  const retry = () => clickAt(`document.querySelector('.chat-notes .note.bad .btn')`, 'try again');
  const chats = () => calls.filter((c) => c.path === '/api/ai/groq/chat');
  const answer = (reply, more = {}) => { ai.down = false; ai.answer = { reply, userMistakes: [], needsSupport: false, goalsDone: [], ...more }; };
  await signIn(t);
  const part = process.env.PART;
  const box = `!!document.querySelector('.note.support')`;
  const boxText = () => js(`document.querySelector('.note.support').innerText`);
  const chat = () => js(`document.querySelector('.chat').innerText`);
  for (const [path, name] of [['/senaryolar/cafe_custom_order', 'scenario'], ['/senaryolar/free_talk', 'free talk'], ['/egitmen', 'mentor'], ['/mulakat/mode-1', 'interview']].filter((_, i) => !part || part === String(1 + (i > 1)))) {
    step(`Cry for help: ${name}`);
    ai.used = 0; ai.answer = null; ai.care = ''; ai.down = true; // neither an answer nor a sign from the AI
    await go(t, '/panel'); await go(t, path);
    await until(`!!document.querySelector('.bubble')`, 'greeting', 12000);
    await write('This homework is killing me');
    await until(failed, 'no answer', 15000);
    ok(!(await js(box)), 'an idiom does not open the help box');
    await write('kendimi oldurmek istiyorum');
    await until(box, 'help box without the AI', 15000);
    const text = await boxText();
    ok(/112/.test(text) && /başka bir ülke/.test(text) && /Güvendiğin birine/.test(text), 'Türkiye, other countries and someone they trust');
    ok(/genel acil numara/.test(text) && !/psikolojik/i.test(text) && await js(`document.querySelector('.note.support a').href`) === 'https://findahelpline.com/tr-TR', '112 is called the general emergency number, and helplines abroad are linked');
    await until(failed, 'answer failed', 15000);
    ai.down = false; ai.care = 'I am so glad you told me. I am an AI. Are you safe right now?';
    await retry();
    await until(`document.querySelector('.chat').innerText.includes('Are you safe right now?')`, 'caring answer', 12000);
    ok(chats().at(-1).json.care === true, 'the request says that it is serious');
    ok(!(await js(`!!document.querySelector('.goals, .chat .pro-tag, .chat a[href$="/pro"], .chat .fix, dialog[open]')`)) && !/mesaj hakkın|Seçenekler/.test(await chat()), 'no goals, corrections, turns or Pro');
    ok(await js(`![...document.querySelectorAll('.pro-pill')].some((e) => e.getClientRects().length)`), 'no Pro button in the menu');
    await sleep(300);
    if (name === 'scenario') await shot('support-scenario');
    await write('ok');
    await until(`[...document.querySelectorAll('.msg.mine')].at(-1).innerText.includes('ok') && [...document.querySelectorAll('.msg')].at(-1).matches(':not(.mine)')`, 'next answer', 12000);
    ok(chats().at(-1).json.care === true && await js(box), 'the next message is not back in the role');
  }

  if (part && part !== '3') return;
  step('Free turns used up');
  ai.care = ''; ai.answer = { reply: 'Hello!', userMistakes: [] }; ai.used = 3;
  await go(t, '/panel'); await go(t, '/senaryolar/cafe_custom_order');
  await until(`!!document.querySelector('.bubble')`, 'scenario');
  await write('Good morning to you');
  await until(`/hakkın doldu/.test(document.querySelector('.chat').innerText)`, 'no turns left', 12000);
  ai.over = true; // the server refuses this one too
  await write('I dont want to live anymore');
  await until(box, 'help box');
  await sleep(1500);
  ok(!(await js(`!!document.querySelector('[role=dialog], dialog[open]')`)) && await mine('live anymore') === 1, 'no Pro window; the message was sent');
  ai.over = false; ai.care = 'I am an AI and I am here. Are you safe right now?';
  await until(failed, 'try again'); await retry();
  await until(`document.querySelector('.chat').innerText.includes('Are you safe right now?')`, 'answer without turns', 12000);
  await shot('support-no-turns');
  await clickAt(`[...document.querySelectorAll('.chat-head .btn')].find((b) => b.innerText.includes('Bitir'))`, 'finish');
  await sleep(1200);
  ok(!(await js(`!!document.querySelector('.report')`)) && (await js('location.pathname')).endsWith('/senaryolar'), 'no scores afterwards');
  ai.care = ''; ai.used = 0;
}
