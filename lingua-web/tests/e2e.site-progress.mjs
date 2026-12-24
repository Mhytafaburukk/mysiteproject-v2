// Desktop progress page: empty, free and Pro, with recorded practice in the browser.
import { go, overflow, signIn } from './e2e.site.mjs';

export default async function run(t) {
  const { ME, js, until, shot, ok, step, send, sleep, size, clickAt, users, errors } = t;
  const key = (name) => `lingua:${name}${ME.toLowerCase()}`;
  const text = (s) => js(`document.querySelector('#page').innerText.includes(${JSON.stringify(s)})`);
  await signIn(t);
  step('Without records');
  await go(t, '/gelisim'); await sleep(500);
  await until(`!!document.querySelector('.dialog')`, 'invitation to the level test');
  await js(`document.querySelector('.dialog-foot button').click()`);
  ok(!(await js(`!!document.querySelector('.chart')`)), 'no chart is drawn without data');
  await shot('progress-empty');
  await go(t, '/gelisim/raporlar');
  ok(!(await text('Havalimanı')), 'no sample reports');
  await shot('progress-reports-empty');

  const at = (days, h = 0) => new Date(Date.now() - days * 86400000 - h * 3600000).toISOString();
  const fix = { original: 'I want coffee without sugar', corrected: 'Could I have a coffee without sugar, please?', explanation: 'A polite request sounds more natural.' };
  const reports = [
    { id: 'r1', activityType: 'scenario', scenarioTitle: 'Coffee Shop Conversation & Service', createdAt: at(0), tasksDone: '4/6 goals', fluencyScore: 71, grammarScore: 64, idiomScore: 58, toneScore: 77, mistakes: [fix], transcript: [{ sender: 'AI', text: 'What can I get you?' }, { sender: 'You', text: 'I want coffee without sugar' }] },
    { id: 'rep_mentor_1', activityType: 'mentor', scenarioTitle: 'AI Mentor Chat Practice', createdAt: at(2), tasksDone: '5 messages', fluencyScore: 82, grammarScore: 80, mistakes: [] },
    ...[1, 1, 3, 4, 4, 4, 8, 9, 13, 14, 20, 21, 21, 27].map((d, i) => ({ id: `q${i}`, activityType: 'quiz', scenarioTitle: 'Vocabulary Quiz Session', createdAt: at(d, i % 3), tasksDone: '8/10 correct (80%)', fluencyScore: 80, grammarScore: 84, mistakes: [{ word: 'reliable', meaning: 'güvenilir', userAnswer: 'hızlı' }] })),
    { id: `sent_${Date.now() - 6 * 86400000}`, activityType: 'sentence', scenarioTitle: 'Cümle Kurma: "borrow"', fluencyScore: 75, mistakes: [] },
  ];
  const deltas = [1, 1, -2, 3, 4, -1, 6, 3, 5, -2, 6, 4];
  let sum = 0;
  const history = deltas.map((delta, i) => { sum += delta; return { id: `h${i}`, delta, reason: 'Vocabulary Quiz Session: 8/10 correct (80%)', source: 'Quiz', nextAdjustment: sum, at: at(26 - i * 2) }; }).reverse();
  const telemetry = { reportArchive: reports, scoreHistory: history, scenarioMistakes: [{ ...fix, category: 'modal_verbs' }], quizMistakes: [{ word: 'reliable', correctAnswer: 'güvenilir', category: 'topic_vocabulary' }], gapFillMistakes: [], performanceAdjustment: sum };
  const stats = Object.fromEntries([['modal_verbs', 5, 3], ['conditionals', 4, 1], ['tenses', 8, 3]].map(([k, attempts, errors]) => [k, { attempts, errors, levelBreakdown: {} }]));
  const placement = { completed: true, completedAt: at(29), schemaVersion: 2, cefr: 'B1', nextCefr: 'B2', overallScore: 61, categoryStats: stats, skillBaseline: { vocab: 64, grammar: 58, fluency: 55, pronunciation: 60 } };
  const wrong = ['reliable', 'borrow', 'although', 'schedule', 'improve'].map((word, i) => ({ key: word, word, enWord: word, meaning: ['güvenilir', 'ödünç almak', 'her ne kadar', 'program', 'geliştirmek'][i], cefr: 'B1', count: i + 1 }));
  await js(`(() => { const s = (k, v) => localStorage.setItem(k, JSON.stringify(v)); s(${JSON.stringify(key('@app_ai_telemetry_'))}, ${JSON.stringify(telemetry)}); s(${JSON.stringify(key('@app_placement_test_'))}, ${JSON.stringify(placement)}); s(${JSON.stringify(key('@lingua_wrong_words_v1_'))}, ${JSON.stringify(wrong)}); })()`);

  step('Free account');
  await go(t, '/gelisim'); await until(`!!document.querySelector('.chart svg path')`, 'activity chart'); await sleep(600);
  await shot('progress-free');
  await go(t, '/gelisim/raporlar'); await until(`document.querySelectorAll('.report-list li').length === ${reports.length}`, 'reports');
  ok(!(await js(`!!document.querySelector('.report-detail')`)), 'details stay locked without Pro');
  await go(t, '/gelisim/zayif'); await until(`document.querySelectorAll('.missed').length === 5`, 'missed words');
  await clickAt(`document.querySelector('.missed .btn:last-child')`, 'learned');
  await until(`document.querySelectorAll('.missed').length === 4`, 'word removed');
  ok(true, 'a learned word leaves the list');

  step('Pro account');
  users[ME].isPro = true;
  for (const width of [1440, 1024]) {
    await size(width, width === 1024 ? 768 : 900);
    for (const page of ['', '/zayif', '/kocluk', '/raporlar']) {
      await go(t, `/gelisim${page}`);
      await until(`!document.querySelector('#page [class*=lock-closed]') && document.querySelectorAll('${{ '': '.chart', '/zayif': '.fix-row', '/kocluk': '.answer', '/raporlar': '.report-detail' }[page]}').length > ${page ? 0 : 1}`, `Pro ${page}`, 12000);
      await sleep(500);
      const spill = await js(overflow);
      ok(!spill.length, `${width} ${page || 'overview'} ${spill.join(' | ')}`);
      const h = await js(`document.querySelector('#page').scrollHeight + 64`);
      await size(width, Math.min(3200, Math.max(900, h))); await sleep(300); await shot(`progress-${width}${page.replace('/', '-')}`); await size(width, width === 1024 ? 768 : 900);
    }
  }
  await size(1440, 900);
  await go(t, '/gelisim'); await until(`document.querySelectorAll('.chart').length > 1`, 'charts');
  await sleep(2500); // the splash picture fades out
  await js(`document.querySelectorAll('.chart-plot')[1].scrollIntoView({ block: 'center' })`);
  const [x, y] = await js(`(() => { const r = document.querySelectorAll('.chart-plot')[1].getBoundingClientRect(); return [r.x + r.width * .6, r.y + 90]; })()`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await sleep(200);
  ok(await js(`/\\/ 100/.test(document.querySelector('.chart-tip')?.innerText)`), 'pointing at the chart shows the value');
  await shot('progress-tip');
  await go(t, '/gelisim/kocluk'); await until(`!!document.querySelector('.answer')`, 'drill');
  const press = async (k) => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: k, text: type === 'keyDown' ? (k === 'Enter' ? '\r' : k) : undefined }); await sleep(150); };
  await press('1');
  ok(await js(`!!document.querySelector('.answer.right') && !!document.querySelector('.study .note')`), 'answering with the keyboard explains the answer');
  await press('Enter');
  ok(await js(`!document.querySelector('.answer.right')`), 'Enter opens the next question');
  ok(!errors.some((e) => !/Failed to load|\[Firestore|@firebase/i.test(e)), 'no page errors');
  users[ME].isPro = false;
}
