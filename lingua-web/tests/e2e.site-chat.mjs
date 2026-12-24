// Desktop chats: list beside the conversation, keyboard sending, menus, windows and history.
import { go, signIn } from './e2e.site.mjs';

export default async function run(t) {
  const { js, until, has, shot, ok, step, send, sleep, clickAt, PEER, messages, calls } = t;
  const enter = async (shift) => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: type === 'keyDown' ? '\r' : undefined, modifiers: shift ? 8 : 0 }); await sleep(120); };
  const esc = async () => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(200); };
  await signIn(t);
  step('Chats');
  await go(t, '/sohbetler');
  await until(`!!document.querySelector('.conv')`, 'conversation list');
  await clickAt(`document.querySelector('.conv a')`, 'conversation');
  await until(`decodeURIComponent(location.pathname) === '/app/sohbetler/${PEER}' && !!document.querySelector('.bubble')`, 'chat opens beside the list');
  ok(await js(`!!document.querySelector('.conv.on')`), 'list stays visible and marks the open chat');
  await clickAt(`document.querySelector('.composer textarea')`, 'message field');
  await send('Input.insertText', { text: 'first line' });
  await enter(true);
  await send('Input.insertText', { text: 'second line' });
  ok(await js(`document.querySelector('.composer textarea').value === 'first line\\nsecond line'`), 'Shift+Enter starts a new line');
  const before = messages.length;
  await enter(false);
  await until(`[...document.querySelectorAll('.mine .bubble')].some((b) => b.textContent.includes('second line'))`, 'own message');
  for (let i = 0; i < 40 && messages.length === before; i += 1) await sleep(100);
  ok(messages.length === before + 1 && !JSON.stringify(messages.at(-1)).includes('second line'), 'Enter sends; the stored message is encrypted');
  ok(calls.some((c) => c.method === 'POST' && c.path === '/api/dm/signal'), 'signal sent');
  ok(await js(`document.querySelector('.conv.on .last').textContent.includes('second line')`), 'the list shows the new message');
  step('Menus and windows');
  await clickAt(`document.querySelector('.chat-head .menu-trigger')`, 'chat menu');
  await until(has('Şikayet et'), 'menu');
  await shot('chat-menu');
  await clickAt(`[...document.querySelectorAll('[role=menuitem]')].find((b) => b.textContent.includes('Şikayet'))`, 'report');
  await until(`!!document.querySelector('.dialog .radios')`, 'report window');
  await shot('chat-report');
  await esc();
  ok(await js(`!document.querySelector('.dialog')`), 'Escape closes the window');
  await clickAt(`document.querySelector('.bubble .w')`, 'word');
  await until(`!!document.querySelector('.dialog')`, 'dictionary');
  await sleep(700); ok(!(await js(`document.querySelector('.dialog').innerText.includes('Invalid input')`)), 'a failed lookup shows a readable message');
  await shot('chat-word'); await esc();
  await clickAt(`document.querySelector('.composer [aria-label^="Sesli mesaj"]')`, 'record');
  await until(`!!document.querySelector('.composer.recording')`, 'recording');
  await sleep(1300); await shot('chat-recording');
  await clickAt(`[...document.querySelectorAll('.recording button')][0]`, 'cancel');
  await until(`!!document.querySelector('.composer textarea')`, 'recording cancelled');
  ok(true, 'voice message can be started and cancelled');
  await js('history.back()');
  await until(`location.pathname === '/app/sohbetler' && document.body.innerText.includes('Bir sohbet seç')`, 'back');
  ok(true, 'Back closes the conversation');
}
