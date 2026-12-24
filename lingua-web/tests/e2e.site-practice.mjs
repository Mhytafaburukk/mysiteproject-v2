// Desktop practice: scenarios, free talk, mentor and interview.
import { go, signIn } from './e2e.site.mjs';

export default async function run(t) {
  const { js, until, shot, ok, step, send, sleep, clickAt, calls } = t;
  const enter = async () => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: type === 'keyDown' ? '\r' : undefined }); await sleep(120); };
  const say = async (text) => {
    await js(`(() => { const e = document.querySelector('.composer textarea'); e.focus(); e.select(); })()`); await send('Input.insertText', { text }); await enter();
    // The answer is the last message and follows the sent one.
    await until(`(() => { const all = [...document.querySelectorAll('.msg')], n = all.findLastIndex((m) => m.matches('.mine') && m.innerText.includes(${JSON.stringify(text)})); return n >= 0 && all.slice(n + 1).some((m) => m.querySelector('.msg-foot')); })()`, 'answer', 12000);
  };
  await signIn(t);
  step('Scenarios');
  await go(t, '/senaryolar');
  await clickAt(`document.querySelector('a[href="/app/senaryolar/cafe_custom_order"]')`, 'scenario card');
  await until(`location.pathname.endsWith('/cafe_custom_order') && !!document.querySelector('.goals')`, 'scenario');
  await clickAt(`document.querySelector('.goals summary')`, 'hints');
  await clickAt(`document.querySelector('.goals .option')`, 'hint');
  ok(await js(`document.querySelector('.composer textarea').value.length > 10`), 'a hint fills the text field');
  await say('I would like a latte');
  ok(calls.some((c) => c.path === '/api/ai/groq/chat'), 'the character answers');
  await shot('practice-scenario');
  await clickAt(`[...document.querySelectorAll('.chat-head button')].at(-1)`, 'finish');
  await until(`!!document.querySelector('.dialog .report')`, 'report');
  await sleep(900); await shot('practice-report');
  await clickAt(`[...document.querySelectorAll('.dialog-foot button')].at(-1)`, 'back to scenarios');
  await until(`location.pathname === '/app/senaryolar' && !document.querySelector('.dialog')`, 'list');
  await js('history.back()');
  await until(`location.pathname.endsWith('/cafe_custom_order')`, 'back');
  await go(t, '/senaryolar/free_talk');
  await say('Hello Alex');
  ok(true, 'free talk answers');
  await shot('practice-freetalk');
  step('Mentor');
  await go(t, '/egitmen');
  await until(`!!document.querySelector('.bubble')`, 'greeting', 12000);
  await clickAt(`document.querySelector('.talk-side .option')`, 'suggestion');
  await say('Is this right: I goed home?');
  await shot('practice-mentor');
  ok(true, 'mentor answers');
  step('Interview');
  await go(t, '/mulakat');
  await clickAt(`document.querySelector('.grid .card')`, 'topic');
  await until(`/mulakat\\/mode-/.test(location.pathname) && !!document.querySelector('.bubble')`, 'interview');
  await say('I trained a detector and shipped it.');
  await clickAt(`[...document.querySelectorAll('.chat-head button')].at(-1)`, 'evaluate');
  await until(`!!document.querySelector('.debrief')`, 'evaluation', 12000);
  ok(!(await js(`document.querySelector('.debrief').innerText.includes('90 / 100')`)), 'evaluation comes from the AI, not from a template');
  await shot('practice-interview');
  step('Unknown scenario');
  await go(t, '/senaryolar/yok');
  await until(`location.pathname === '/app/senaryolar' && !!document.querySelector('.photo-card')`, 'list instead');
  ok(true, 'an unknown address leads to the list');
}
