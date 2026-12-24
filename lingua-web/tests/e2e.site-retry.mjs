// The AI does not answer: no invented reply, the message stays, nothing is counted, and trying again works.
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

  for (const [path, name] of [['/senaryolar/cafe_custom_order', 'scenario'], ['/senaryolar/free_talk', 'free talk'], ['/egitmen', 'mentor']]) {
    step(`No answer: ${name}`);
    ai.down = true;
    await go(t, path);
    await until(`!!document.querySelector('.bubble')`, 'greeting', 12000);
    const before = await js(`document.querySelectorAll('.msg:not(.mine)').length`);
    const trial = await js(`document.querySelector('.chat-notes')?.innerText || ''`);
    await write("I'm doing great. How about you?");
    await until(failed, 'message with try again', 15000);
    ok(await js(`document.querySelectorAll('.msg:not(.mine)').length`) === before && await mine('doing great') === 1, 'no invented reply, my message stays');
    ok(!trial || (await js(`document.querySelector('.chat-notes').innerText`)).includes(trial.split('\n')[0]), 'free turns unchanged');
    await shot(`retry-${name.replace(' ', '-')}`);
    answer('Doing well, thanks for asking!', { userMistakes: [{ original: "I'm doing great.", corrected: "I'm doing really great.", explanation: 'x' }] });
    await retry();
    await until(`[...document.querySelectorAll('.msg')].at(-1).innerText.includes('Doing well')`, 'answer after trying again', 12000);
    ok(await mine('doing great') === 1 && !(await js(failed)), 'the message is not doubled, the notice is gone');
    ok(await js(`!!document.querySelector('.msg.mine .fix') && !document.querySelector('.msg:not(.mine) .fix')`), 'the correction stands apart from the conversation');
  }

  step('Goals and memory');
  ai.used = 0;
  await go(t, '/senaryolar/cafe_custom_order');
  await until(`!!document.querySelector('.goals')`, 'scenario');
  answer('Ha, the queue starts at seven.');
  await write('This is a long friendly sentence about the busy morning in here');
  await until(`document.querySelector('.chat').innerText.includes('queue starts')`, 'answer');
  ok(await js(`document.querySelectorAll('.goals .ok').length`) === 0, 'a long sentence alone completes no goal');
  answer('One flat white, coming up.', { goalsDone: [{ id: 1, evidence: 'like a flat white with oat' }, { id: 5, evidence: 'I pay by card' }] });
  await write("I'd like a flat white with oat milk");
  await until(`document.querySelectorAll('.goals .ok').length === 1`, 'one goal');
  ok(true, 'only the goal proved by my own words is ticked');
  const sent = chats().at(-1).json.messages;
  ok(chats().at(-1).json.goals?.length === 6 && !sent[0].content.includes('goalsDone'), 'the goals travel apart from the conversation');
  ok(sent.some((m) => m.role === 'assistant' && m.content.includes('queue starts')) && sent.at(-1).content === "I'd like a flat white with oat milk", 'the AI receives the earlier messages');

  step('Serious situation');
  answer('I am so glad you told me.', { needsSupport: true });
  await write('It is a very bad week');
  await until(`!!document.querySelector('.note.support')`, 'support note');
  ok(await js(`document.querySelector('.note.support').innerText.includes('112')`), 'a way to real help is shown');
  await shot('retry-support');

  step('Interview');
  ai.down = true; ai.answer = null;
  await go(t, '/mulakat/mode-1');
  await until(`!!document.querySelector('.bubble')`, 'interview');
  await write('I trained a detector.');
  await until(failed, 'interview: try again', 15000);
  ai.down = false;
  await retry();
  await until(`document.querySelectorAll('.msg.mine').length === 1 && [...document.querySelectorAll('.msg')].at(-1).matches(':not(.mine)')`, 'interviewer answers', 12000);
  ok(true, 'interview can be tried again');
  answer('Let us leave the interview for a moment.', { needsSupport: true });
  await write('My days are very dark');
  await until(`!!document.querySelector('.note.support')`, 'interview: the AI noticed');
  ok(!(await js(`document.querySelector('.chat').innerText`)).includes('needsSupport'), 'interview: help box, and the answer is plain text');
  ai.answer = null;

  step('Phone view');
  ai.down = true;
  await js(`location.href = '/app/egitmen'`);
  await size(390, 844);
  await sleep(1500);
  await until(`!!document.querySelector('textarea')`, 'mentor');
  await sleep(1500);
  await js(`document.querySelector('textarea').focus()`); await send('Input.insertText', { text: 'Hello there friend' });
  await clickAt(`[...document.querySelectorAll('textarea')].at(-1).parentElement.querySelector('[tabindex="0"]:not(textarea)')`, 'send');
  await until(has('Tekrar dene'), 'try again', 15000);
  await shot('retry-phone');
  answer('Hey you!');
  await t.click('Tekrar dene');
  await until(has('Hey you!'), 'answer', 12000);
  ok(true, 'phone view can try again');
  ai.answer = null;
}
