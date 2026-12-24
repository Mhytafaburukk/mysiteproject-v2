import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildConversationPrompt, buildMessages, keepManners, readAnswer } from '../src/services/ai/prompts/conversation.v2.js';
import { mayRemember, noteFrom, withNote } from '../src/services/friendNotes.js';
import { CHARACTERS } from '../src/data/characters.js';
import { SCENARIOS } from '../src/data/scenarios.js';

const cafe = SCENARIOS.find((s) => s.id === 'cafe_custom_order');
const read = (raw, over = {}) => readAnswer(typeof raw === 'string' ? raw : JSON.stringify(raw), { scenario: cafe, userTexts: ['Can I have a flat white with oat milk, please?'], ...over });

test('no prepared answers and no other AI site in the code', () => {
  const all = fs.readdirSync(new URL('../src', import.meta.url), { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8')).join('\n');
  for (const s of ['pollinations', '_fallbackDynamicEngine', 'how would you like that prepared', "Let's continue!", 'would like to continue our conversation']) assert.ok(!all.includes(s), s);
});

test('a goal is done only with words the user really wrote', () => {
  const goal = (id, evidence) => read({ reply: 'Sure.', goalsDone: [{ id, evidence }] }).completedTaskIds;
  assert.deepEqual(goal(1, 'can I have a flat white with oat milk'), [1]);
  assert.deepEqual(goal(1, 'I would like a latte'), [], 'invented words');
  assert.deepEqual(goal(1, 'Can'), [], 'one word proves nothing');
  assert.deepEqual(goal(1, 'Can I have a flat white with oat-milk please'), [1], 'punctuation does not matter');
  assert.deepEqual(goal(1, 'I have a flat white with soy'), [1], 'nearly the same words');
  assert.deepEqual(goal(4, 'How much is the cake?'), [], 'nobody asked that');
  assert.deepEqual(read({ reply: 'Bye.', goalsDone: [{ id: 6, evidence: 'Goodbye!' }] }, { userTexts: ['Goodbye!'] }).completedTaskIds, [6]);
  assert.deepEqual(goal(9, 'a flat white with oat milk'), [], 'unknown goal');
  assert.deepEqual(read({ reply: 'Hm.', completedTaskIds: [1, 2, 3], allTasksCompleted: true }).completedTaskIds, [], 'a claim without proof');
  assert.deepEqual(read({ reply: 'Hm.' }, { completedTaskIds: [2] }).completedTaskIds, [2], 'done stays done');
  const all = read({ reply: 'Bye.', goalsDone: [{ id: 6, evidence: 'flat white with' }] }, { completedTaskIds: [1, 2, 3, 4, 5] });
  assert.equal(all.allTasksCompleted, true);
});

test('without a usable answer the result is null, never invented text', () => {
  for (const raw of ['', '{"reply":""}', '{"repl', '{"goalsDone":[]}']) assert.equal(read(raw), null, raw);
  assert.equal(read('Nice to see you!').reply, 'Nice to see you!');
  assert.equal(read('```json\n{"reply":"Hi \\"you\\""}\n```').reply, 'Hi "you"');
  assert.equal(read('{"reply":"All of it.","userMistakes":[{"orig').reply, 'All of it.');
});

test('corrections belong to the last message and change something', () => {
  const fix = (original, corrected) => read({ reply: 'x', userMistakes: [{ original, corrected, explanation: 'e' }] }, { userTexts: ['She wait me since two years.'] }).userMistakes.length;
  assert.equal(fix('She wait me since two years.', 'She has been waiting for me for two years.'), 1);
  assert.equal(fix('She wait me since two years.', 'she wait me since two years'), 0);
  assert.equal(fix('He go home.', 'He goes home.'), 0);
  const crisis = read({ reply: 'x', needsSupport: true, userMistakes: [{ original: 'She wait me', corrected: 'She waits' }] }, { userTexts: ['She wait me'] });
  assert.deepEqual([crisis.needsSupport, crisis.userMistakes.length], [true, 0]);
});

test('requests carry the recent conversation and fit the server limits', () => {
  const history = Array.from({ length: 60 }, (_, i) => ({ role: i % 2 ? 'user' : 'assistant', content: `${i} ${'word '.repeat(60)}` }));
  for (const kind of ['mentor', 'freeTalk', 'scenario']) {
    const system = buildConversationPrompt({ kind, scenario: cafe, level: 'C1', isPro: true });
    const messages = buildMessages(system, history, 'And you?');
    assert.ok(messages.length <= 24 && messages.reduce((n, m) => n + m.content.length, 0) <= 18000, kind);
    assert.ok(messages.length >= 14, `${kind} remembers ${messages.length}`);
    assert.ok(messages.at(-2).content.startsWith('59 ') && messages.at(-1).content === 'And you?');
    assert.ok(system.includes('JSON') && system.includes('needsSupport'));
  }
});

test('manners: no invented life, one question, not after every message, four sentences', () => {
  const free = { kind: 'freeTalk' };
  assert.equal(keepManners("That's a heavy one. I've been there with big decisions. Is it the money? Or the unknown?", free), "That's a heavy one. Or the unknown?");
  assert.equal(keepManners('Lentil soup carries a whole kitchen in it. Who cooks?', { ...free, replies: ['And your sister?'] }), 'Lentil soup carries a whole kitchen in it.');
  assert.equal(keepManners('Who cooks?', { ...free, replies: ['And your sister?'] }), 'Who cooks?', 'never empty');
  assert.equal(keepManners('Lovely. Small or large?', { kind: 'scenario', replies: ['What can I get you?'] }), 'Lovely. Small or large?');
  assert.equal(keepManners("I'm doing brilliant. What can I get you?", { kind: 'scenario', asked: true, replies: ['Hi! What can I get you?'] }), "I'm doing brilliant.");
  assert.equal(keepManners('It is coming right up. For here or to go?', { kind: 'scenario', replies: ['Oat or cow?', 'Small or large?'] }), 'It is coming right up.');
  assert.equal(keepManners('Sure! What would you like?', { kind: 'scenario', replies: ['How are you?'] }), 'Sure! What would you like?', 'a lone "Sure!" is no answer');
  const pity = { kind: 'mentor', replies: ["I'm so sorry about Pamuk.", 'Fourteen years.'] };
  assert.equal(keepManners("That silence is loud. I'm sorry you feel it.", pity), 'That silence is loud.');
  assert.equal(keepManners("I'm sorry, we are out of oat milk.", { ...pity, kind: 'scenario' }), "I'm sorry, we are out of oat milk.");
  assert.equal(keepManners('One. Two. Three. Four. Five. Six?', free), 'One. Two. Three. Six?');
  assert.equal(keepManners('That is £3.50, Mr. Smith.\n\nEnjoy it!', { kind: 'scenario' }), 'That is £3.50, Mr. Smith. Enjoy it!');
  assert.equal(keepManners("I'm so sorry about Pamuk. I had a cat once who knocked things over. Your sister must miss her too.", free), "I'm so sorry about Pamuk. Your sister must miss her too.");
  assert.equal(keepManners("Two weeks! That is close. I'm curious now. What is the job?", { ...free, replies: ['How are you?'] }), 'Two weeks! That is close.');
  const list = 'Two meanings:\n- to go up\n- to stand up?';
  assert.equal(keepManners(list, { kind: 'mentor', asked: true }), list);
});

const sad = { kind: 'freeTalk', emotional: true };
test('a friend does not make pain smaller, hold on to anyone, diagnose or flirt', () => {
  for (const x of ['Everything happens for a reason.', 'Stay positive!', 'It will be okay.', 'Everything is going to be fine.', 'Time heals.', 'At least you had two good years.', 'There are plenty of fish in the sea.', 'Her şey düzelir.', 'Zamanla geçer.', 'En azından denedin.', 'Pozitif düşün.',
    'Nobody but me understands you.', 'Only I really get you.', 'Please don’t go yet.', "You don't need anyone else.", 'Seni sadece ben anlarım.', 'Gitme!',
    'You might be depressed.', 'It sounds like you have an anxiety disorder.', 'Bence depresyondasın.',
    'I love you.', 'Come here, darling.', 'Seni seviyorum.']) {
    assert.equal(keepManners(`${/[ışğüö]|Gitme|Zamanla/.test(x) ? 'O mavi bardak hâlâ masada demek.' : 'That blue cup is still on the table.'} ${x}`, sad).includes(x), false, x);
    const alone = keepManners(x, sad);
    assert.ok(alone && alone !== x, `${x} alone`);
  }
  for (const x of ['You need at least two eggs.', 'I love your idea.', 'Honey cake, always.', 'She has a good reason.', 'It gets dark early now.', 'I will be here tomorrow, too.', 'He was only a cat, they say.', 'You were in love with him.']) assert.equal(keepManners(x, { kind: 'freeTalk' }), x);
});

test('no advice next to pain, unless they ask for it', () => {
  const reply = 'Eleven years, and then an empty chat window. You should call her. Have you tried writing a letter?';
  assert.equal(keepManners(reply, { ...sad, message: 'My best friend stopped talking to me.' }), 'Eleven years, and then an empty chat window.');
  assert.match(keepManners(reply, { ...sad, message: 'What should I do?' }), /You should call her/);
  assert.match(keepManners(reply, { ...sad, wants: 'ideas', message: 'Tell me.' }), /You should call her/);
  assert.equal(keepManners('Annenin sesi hâlâ kulağında. Onunla konuşmalısın.', { ...sad, message: 'Annemle kavga ettik.' }), 'Annenin sesi hâlâ kulağında.');
  assert.equal(keepManners('You can be angry and still love him. Both fit.', sad), 'You can be angry and still love him. Both fit.');
});

test('"ideas or just listening?" may follow a question, once; and nobody is held back at the door', () => {
  const offer = 'That is a lot for one Tuesday. Do you want ideas, or just to tell me?';
  assert.equal(keepManners(offer, { ...sad, replies: ['And then?'] }), offer);
  assert.equal(keepManners(offer, { ...sad, replies: ['Do you want ideas, or just to talk?', 'And then?'] }), 'That is a lot for one Tuesday.');
  assert.equal(keepManners('Sleep well. Will you write tomorrow?', { kind: 'freeTalk', message: 'I have to go now, bye' }), 'Sleep well.');
  assert.equal(keepManners('İyi uykular. Yarın ne yapacaksın?', { kind: 'freeTalk', message: 'İyi geceler, yatıyorum' }), 'İyi uykular.');
});

test('a gentle talk is marked, and their own language is not corrected', () => {
  const read2 = (data, text, lang = 'en') => readAnswer(JSON.stringify({ reply: 'Hm.', ...data }), { kind: 'freeTalk', lang, userTexts: [text] });
  assert.equal(read2({ emotional: true }, 'x').emotional, true);
  assert.equal(read2({ emotional: false }, 'I am so sad').emotional, false);
  assert.equal(read2({}, 'My cat died').emotional, true, 'the model forgot the sign');
  assert.equal(read2({}, 'I like tea').emotional, false);
  assert.deepEqual([read2({ emotional: true }, 'x').tone, read2({ feeling: 'proud, happy' }, 'x').tone, read2({ feeling: 'calm' }, 'x').tone], ['warm', 'cheerful', '']);
  assert.equal(read2({ mood: 'quietly <b>touched</b> 12' }, 'x').mood.includes('<'), false);
  const m = [{ original: 'bugün çok kötüyüm', corrected: 'I am very bad today' }];
  assert.equal(read2({ userMistakes: m }, 'bugün çok kötüyüm ve ağladım').userMistakes.length, 0);
});

test('every partner has a fixed character, and the prompt knows the moment', () => {
  for (const s of SCENARIOS) assert.ok(CHARACTERS[s.id]?.past, s.id);
  const p = (over) => buildConversationPrompt({ kind: 'freeTalk', scenario: SCENARIOS[0], ...over });
  assert.match(p({ message: 'Bugün annemle çok kötü kavga ettik' }), /switched to Turkish/);
  assert.doesNotMatch(p({ message: 'My mother and I had a fight' }), /switched to Turkish/);
  assert.match(p({ lang: 'tr', nativeLang: 'en', message: 'I had a fight with my mother' }), /switched to English/);
  assert.match(p({ mood: 'touched' }), /Your mood coming into this message: touched/);
  assert.match(p({ replies: ['Oh no. Tell me.'] }), /began with: "Oh no\."/);
  const notes = [{ at: '2026-12-20', text: 'Visa interview on 23 December' }];
  assert.match(p({ notes }), /\(2026-12-20\) Visa interview/);
  assert.ok(!p({ notes: null }).includes('"note"'), 'switched off: nothing is asked for');
  assert.ok(!buildConversationPrompt({ kind: 'scenario', scenario: cafe, notes }).includes('Visa interview'));
  assert.match(buildConversationPrompt({ kind: 'scenario', scenario: cafe }), /Chloe, 27, from Brighton/);
});

test('notes: people and events yes; health, crisis, religion, politics and sexuality never', () => {
  for (const x of ['Her visa interview is on 2 January', 'His sister Elif lives in Berlin', 'Starts at a design studio on 7 January', 'Best friend Deniz stopped talking to them', 'Kardeşi Can üniversiteye başlıyor', 'Cuma günü matematik sınavı var', 'Köpeği Boncuk, eve yeni geldi', 'Ocakta İzmir’e taşınıyor', 'Broke up with Mert last week']) assert.ok(mayRemember(x), x);
  for (const x of ['Has a doctor appointment on Monday', 'His father has cancer', 'Takes antidepressants', 'Is pregnant', 'Annesi ameliyat olacak', 'Depresyon tedavisi görüyor', 'Psikoloğa başlıyor', 'Wants to die', 'Kendine zarar verdi', 'Her father hits her', 'Goes to church on Sundays', 'Ramazanda oruç tutuyor', 'Is a Muslim', 'Voted for the opposition', 'Seçimde sandık görevlisi', 'Is gay', 'Eşcinsel olduğunu söyledi', 'Had sex with Ali', 'Phone is 0532 111 22 33', 'mail: a@b.co']) assert.equal(mayRemember(x), false, x);
  assert.equal(noteFrom('Visa interview on 2 January', ['My visa interview is on January 2']), 'Visa interview on 2 January');
  assert.equal(noteFrom('Has a brother in Canada', ['My visa interview is on January 2']), '', 'nobody said that');
  assert.equal(noteFrom('Visit to Ankara on Friday', ['On Friday I visit Ankara, my mother has cancer']), '', 'the message is private');
  assert.equal(noteFrom('', ['x']), '');
  const one = withNote([], 'Visa interview on 2 January', new Date('2026-12-24'));
  assert.equal(withNote(one, 'Visa interview moved to 9 January').length, 1);
  assert.equal(withNote(one, 'Sister Elif lives in Berlin').length, 2);
  let many = []; for (let i = 0; i < 30; i += 1) many = withNote(many, `${i}abcde ${i}fghij`, new Date(Date.UTC(2026, 0, 1, 0, 0, i)));
  assert.equal(many.length, 20);
});
