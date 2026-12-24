// Desktop words pages: search, keyboard quiz, matching and history.
import { go, signIn } from './e2e.site.mjs';

export default async function run(t) {
  const { js, until, has, shot, ok, step, send, sleep, clickAt } = t;
  const key = async (k) => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: k, text: type === 'keyDown' && k.length === 1 ? k : undefined, windowsVirtualKeyCode: k === 'Enter' ? 13 : k === 'Escape' ? 27 : k.toUpperCase().charCodeAt(0) }); await sleep(150); };
  await signIn(t);
  step('Word list');
  await go(t, '/kelimeler');
  await until(`document.querySelectorAll('.word').length === 60`, 'word cards');
  await key('/');
  ok(await js(`document.activeElement.type === 'search'`), '"/" moves to the search field');
  await send('Input.insertText', { text: 'water' });
  await until(`document.querySelectorAll('.word').length < 20 && [...document.querySelectorAll('.word h3')].some((h) => h.textContent === 'water')`, 'search result');
  await js(`[...document.querySelectorAll('.word')].find((c) => c.querySelector('h3').textContent === 'water').querySelector('[aria-pressed]').click()`);
  await js(`[...document.querySelectorAll('.toolbar .tabs button')][2].click()`);
  await until(`document.querySelectorAll('.word').length === 1`, 'favourites filter');
  ok(true, 'search, favourite and filter work');
  step('Quiz by keyboard');
  await clickAt(`document.querySelector('.subnav a[href="/app/kelimeler/test"]')`, 'quiz link');
  await until(`location.pathname === '/app/kelimeler/test' && document.querySelectorAll('.answer').length === 4`, 'quiz');
  await key('1');
  ok(await js(`document.querySelectorAll('.answer.right').length === 1`), 'number key answers');
  await shot('quiz-answered');
  await key('Enter');
  await until(has('Soru 2'), 'second question');
  ok(true, 'Enter opens the next question');
  for (let i = 0; i < 40 && !(await js(`!!document.querySelector('.result')`)); i += 1) { await key('2'); await key('Enter'); }
  await sleep(1500);
  await shot('quiz-result');
  ok(await js(`!!document.querySelector('.result')`), 'quiz reaches the result page');
  while (await js(`!!document.querySelector('[aria-modal=true]')`)) { await shot('quiz-streak'); await key('Escape'); await sleep(400); if (await js(`!!document.querySelector('[aria-modal=true]')`)) { await js(`[...document.querySelectorAll('[aria-modal=true] [tabindex="0"], [aria-modal=true] button')].at(-1).click()`); await sleep(400); } }
  step('History');
  await js('history.back()');
  await until(`location.pathname === '/app/kelimeler' && !!document.querySelector('.toolbar')`, 'browser back');
  ok(true, 'Back returns to the word list');
  await send('Page.reload');
  await until(`location.pathname === '/app/kelimeler' && !!document.querySelector('.word')`, 'reload', 12000);
  ok(true, 'refresh keeps the page');
  step('Matching');
  await go(t, '/kelimeler/eslestirme');
  await until(`document.querySelectorAll('.match .answer').length === 10`, 'match');
  await key('1'); await key('q');
  ok(await js(`document.querySelectorAll('.match .answer:is(.right, .wrong)').length > 0`), 'matching works by keyboard');
}
