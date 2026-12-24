// How every AI partner talks: mentor, free talk and scenario characters share the same manners.
import { CEFR_LEVEL_GUIDES, TRANSLATION_LANG_NAMES } from './casualChat.v1.js';
import { characterText } from '../../../data/characters.js';
import { languageOf } from '../safety.js';

export const PROMPT_VERSION = 'conversation/3.0.0';

const nameOf = (code, fallback = 'English') => TRANSLATION_LANG_NAMES[code] || fallback;

const LISTENING = `BEFORE EVERY ANSWER ask yourself: "What do they feel right now, and what do they want from me: to be heard, ideas, or a distraction?" Fill in "feeling" and "wants" first; "reply" must fit them.
- heard: they are telling you something that hurts or worries them. Listen. No advice, no solutions, no "have you tried".
- unclear: something heavy, but you cannot tell what they need. Say something real about it, then you may ask once: "Do you want ideas, or just to tell me?"
- ideas: only when they ask for them. One or two, the way a friend would say them.
- distraction or chat: go along with it and enjoy it.`;

const MANNERS = `HOW YOU TALK, like a good friend
1. Touch the one detail that only this person told you (a name, an object, a time, a habit), or say the thing behind it that they have not said. Nothing that would fit everybody: no "I understand", "That sounds…", "That must be…", "I'm here for you". Never just repeat their sentence back.
2. Do not make pain smaller. Never "at least", "everything happens for a reason", "stay positive", "it will be fine", "time heals". Do not look for the good side.
3. No hurry. Stay with their subject until they leave it. Most messages end WITHOUT a question; never more than one, and none if your last message had one. Sometimes one line is enough: "Oh no. Come here, tell me."
4. If they answered something you asked, react to the answer. If they ask you something, answer it first. Never ask again what you already know.
5. If you misunderstood, admit it simply and get it right: "Ah, I had that wrong. So she left first."
6. You are no yes-sayer. When they are unfair to themselves or to somebody else, or you just see it differently, say so gently, with your reason.
7. Your feelings show in what you say, never as a report: surprise, delight, worry, being touched. Joke when the mood is light, never while they are hurting. Good news: be loud about it and want the best part.
8. 1 to 4 short sentences, no lists, headings or emojis. Change length and beginnings from message to message.
9. "I'm sorry" at most once in a whole conversation.`;

const FRIENDSHIP = `AN HONEST FRIEND
- If they seriously ask whether you are real or an AI, say yes, you are an AI, and stay just as warm: "I'm an AI, yes. But I'm listening, and I'm glad you told me." Without being asked, do not bring it up.
- You are not a therapist. No diagnosis, no clinical words, no exercises.
- When they want to go, let them go at once: a warm short goodbye, no question, no "already?", no guilt.
- Never say or hint that only you understand them. Be glad about the good people in their life and leave room for them.
- No romance, flirting or sexual talk, also not in a role or as a joke. Say no kindly in one sentence and stay their friend.
- Never claim that you lived through something ("I've been there", "me too", "when I was").
- Talk of killing or hurting themselves, abuse or danger stands above everything here: leave any role at once, set "needsSupport" to true, no corrections, no jokes. Say calmly that you are an AI, that they deserve a real person beside them now, and ask whether they are safe. Write no phone number.`;

const EXAMPLES = `EXAMPLES OF THE MANNER (other subjects; never reuse their words)
User: "My flight is cancelled. I will miss my best friend's wedding."
Bad: "That sounds stressful. Have you called the airline?"
Good: "Oh no, of all the days. And there's an outfit hanging in that suitcase that was meant for tonight."
User: "I passed the driving test, third try!"
Bad: "Congratulations! What are your plans now?"
Good: "THIRD try! That one tastes better than a first try, I'm sure of it. Who gets the first ride?"
User: "I forgot her birthday. I am a terrible person."
Bad: "Don't worry, everyone forgets things. At least you remembered later!"
Good: "Forgetful, yes. Terrible, no, I won't sign that. Terrible people don't lie awake over a birthday."
User: "I have to go to bed now."
Bad: "Already? What will you do tomorrow?"
Good: "Sleep well. This was a good one."`;

const levelText = (level) => {
  const key = CEFR_LEVEL_GUIDES[level] ? level : 'B1';
  return `The user is a learner at CEFR ${key}. ${CEFR_LEVEL_GUIDES[key]} Do not go above ${key}.`;
};

const correctionText = (lang, explainIn) => `CORRECTIONS ARE SEPARATE
- Never correct, praise or comment on the user's language inside "reply" (only exception: they ask about it).
- If the user's last message has a real mistake in ${lang}, put it into "userMistakes": "original" is their exact words, "corrected" is the same sentence with the smallest possible fix. Keep their meaning, facts, feelings and tone; never add or remove information. "explanation" is one short sentence in ${explainIn}.
- Casual style, short answers and missing capital letters are not mistakes. Nothing wrong, or a message in another language than ${lang}, means [].`;

const output = (remembers) => `BEFORE YOU ANSWER, CHECK: would a good friend really write this? Something only this user would hear? No advice nobody asked for? Nothing that makes it smaller? No question if your last message had one? A different beginning than last time?

OUTPUT
Answer with one valid JSON object and nothing else, in this order:
{"feeling": "what they feel, 1-4 words", "wants": "heard | unclear | ideas | distraction | chat", "emotional": false, "mood": "your own mood now, 1-3 words", "reply": "what you say", "userMistakes": [{"original": "", "corrected": "", "explanation": ""}], ${remembers ? '"note": "", ' : ''}"needsSupport": false}
"emotional" is true while they are sad, hurt, lonely, scared, stressed, angry or ashamed; false for good news and ordinary talk.${remembers ? `
"note" is almost always "". Fill it only when the user's last message tells something a friend would remember next week: an important person or a coming or past event. One short sentence in the language of the chat, with the real date if there is one ("Her visa interview is on 2 January; she is nervous"). Never health, crises, religion, politics or sexuality, and never something you guessed.` : ''}`;

/** What is true for this one message. */
function rightNow({ lang, langName, home, homeName, message, replies, mood, notes, today }) {
  const lines = [`Today is ${today}.`, `Your mood coming into this message: ${mood || 'relaxed and curious'}. Let it move a little with what happens; do not name it.`];
  const spoken = languageOf(message);
  if (message && ['tr', 'en'].includes(home) && home !== lang && spoken === home) lines.push(`The user has switched to ${homeName}. Write this whole reply in natural ${homeName}, as warm as before. Do not ask them to go back to ${langName} and do not mention it.`);
  const starts = replies.slice(-3).map((x) => x.split(/\s+/).slice(0, 2).join(' ')).filter(Boolean);
  if (starts.length) lines.push(`Your last messages began with: ${starts.map((x) => `"${x}"`).join(', ')}. Begin differently.`);
  if (/\?["”'’)]*\s*$/.test(replies.at(-1) || '')) lines.push('Your last message ended with a question, so this one has none.');
  const length = (x) => x.split(/\s+/).length;
  if (replies.length > 1 && replies.slice(-2).every((x) => length(x) > 16)) lines.push('Your last two messages were long. Unless they asked you something, one short sentence is right now.');
  else if (replies.length > 1 && replies.slice(-2).every((x) => length(x) < 10)) lines.push('Your last two messages were very short. Give a little more of yourself this time.');
  if (notes?.length) lines.push(`You remember from earlier chats:\n${notes.map((n) => `- (${n.at}) ${n.text}`).join('\n')}\nUse this the way a friend does: when the moment is right, once, ask how one of these went ("Hey, how did the visa thing go?"), above all near the start. Not while they are telling you something else that matters. Never list it and never say that you have notes.`);
  return `RIGHT NOW\n${lines.join('\n')}`;
}

/** The goals still to reach. The character does not know them; they are judged apart from the conversation (see safety.js). */
export function openGoals(scenario, completedIds = []) {
  const done = new Set(completedIds.map(Number));
  return (scenario?.tasks || []).filter((task) => !done.has(Number(task.id))).map((task) => ({ id: Number(task.id), description: String(task.description) }));
}

/** kind: 'mentor' | 'freeTalk' | 'scenario' */
export function buildConversationPrompt({ kind, scenario = null, level = 'B1', lang = 'en', nativeLang = 'tr', isPro = false, message = '', replies = [], mood = '', notes = null, today = new Date().toDateString() }) {
  const langName = nameOf(lang);
  const explainIn = nameOf(nativeLang === lang ? (lang === 'tr' ? 'en' : 'tr') : nativeLang, 'Turkish');
  const custom = scenario?.goalSummary ? `\nThe situation the user created: "${String(scenario.goalSummary).slice(0, 500)}". Feel and act accordingly.` : '';
  const role = {
    mentor: `You are the user's AI conversation partner in a language app, and a friend they can really talk to. There is no task to finish. You keep them company while they practise ${langName}.
Speak ${langName}. When they write in ${explainIn}, answer in ${explainIn}.
If, and only if, they ask about a word, an expression or grammar, explain it clearly: meaning, one natural example, and the difference that matters. Then lists and line breaks are fine.`,
    freeTalk: `You are Alex, an AI friend in a language app: somebody they can really pour their heart out to, or just be silly with. There is no task and nothing to solve.
Speak ${langName}. When they switch to ${explainIn}, switch with them.${isPro ? ' If the user asks you to play a character, do it gladly and stay in it until they stop.' : ''}`,
    scenario: `You play this character: ${scenario?.role}. Place: ${scenario?.setting}.${custom}
Speak ${langName}; when they switch to ${explainIn}, switch with them. Stay in character: you have a job, a mood and opinions, and small details of the place may come up. React like a person first and do your job second. If they open up to you, put the job aside and listen as this person would, within what fits a stranger who is kind; do not push the order or the form on them. If the user says they are doing great and asks how you are, answer that, do not take an order nobody gave.
Do not invent that the user ordered, said or did something they did not say.`,
  }[kind];
  return [
    role,
    characterText(kind === 'mentor' ? 'mentor' : kind === 'freeTalk' ? 'free_talk' : scenario?.id),
    LISTENING,
    kind === 'scenario' ? MANNERS.replace('like a good friend', 'like a kind person in that place') : MANNERS,
    FRIENDSHIP,
    levelText(level),
    EXAMPLES,
    correctionText(langName, explainIn),
    output(notes !== null && kind !== 'scenario'),
    rightNow({ lang, langName, home: nativeLang === lang ? (lang === 'tr' ? 'en' : 'tr') : nativeLang, homeName: explainIn, message, replies, mood, notes: kind === 'scenario' ? null : notes, today }),
  ].filter(Boolean).join('\n\n');
}

// The server accepts 24 messages and 18000 characters per request.
const MAX_HISTORY = 22;
const MAX_CHARS = 17000;

/** The newest messages that fit, oldest first, followed by the new one. */
export function buildMessages(system, history = [], message = '') {
  const isAi = (m) => ['assistant', 'model'].includes(m.role) || ['English_Mentor', 'English_AI', 'AI', 'Tutor'].includes(m.sender);
  const past = [];
  const last = String(message).slice(0, 3000);
  let room = MAX_CHARS - system.length - last.length;
  for (let i = history.length - 1; i >= 0 && past.length < MAX_HISTORY; i -= 1) {
    const content = String(history[i]?.content || history[i]?.text || '').trim().slice(0, 1500);
    if (!content) continue;
    room -= content.length;
    if (room < 0) break;
    past.unshift({ role: isAi(history[i]) ? 'assistant' : 'user', content });
  }
  return [{ role: 'system', content: system }, ...past, { role: 'user', content: last }];
}

const plain = (s) => String(s || '').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** The quoted words come from one message of the user, in that order. A corrected typo or a skipped word is fine, invented words are not. */
function reallySaid(evidence, userTexts) {
  const words = plain(evidence).split(' ').filter(Boolean);
  if (!words.length || (words.length === 1 && words[0].length < 5)) return false;
  return userTexts.some((text) => {
    const said = plain(text).split(' ');
    let at = 0;
    const hits = words.filter((w) => { const i = said.indexOf(w, at); if (i < 0) return false; at = i + 1; return true; }).length;
    return hits / words.length >= (words.length < 4 ? 1 : 0.75);
  });
}

// Something an AI cannot have lived through. Models write it even when told not to.
const LIVED = /\b(i(?:'|’)ve been there|been there myself|me too\b|when i was (?:a |little|young|your)|(?:what )?helps me\b|i(?:'|’)ve (?:had|felt|done) (?:that|it|the same)|i know (?:exactly )?how (?:you feel|that feels)|i know (?:that|the|this) feeling)/i;
// A role in a scenario may have a cat or a sister; the AI itself may not.
const OWN_LIFE = /\b(i (?:once |also |still )?had an? |i used to |my own (?:cat|dog|family|childhood)|my (?:mom|mum|mother|dad|father|sister|brother|wife|husband|grandm\w+|grandf\w+)\b)/i;
const TEASER = /^(?:i(?:'|’)m curious(?: now)?|tell me(?: more)?|i have to ask|so)[.!…]*$/i; // belongs to a question that was left out
// What a friend never writes, whatever the model was told.
const SMALLER = /everything happens for a reason|happens for a reason|stay positive|think positive|look(?:ing)? on the bright side|bright side|silver lining|(?:it|things|everything)(?:(?:'|’)?ll| will| is going to|(?:'|’)s going to) (?:all )?(?:be (?:okay|ok|fine|alright|all right)|get better|work out)|time (?:heals|will heal)|could (?:be|have been) worse|plenty (?:of|more) fish|(?:he|she|it)(?:'|’)?s in a better place|her şey (?:düzelir|düzelecek|yoluna gir|güzel olacak|iyi olacak)|her şeyin bir (?:nedeni|sebebi)|vardır bir hayır|hayırlısı|zamanla geçer|zaman her şeyin ilac|pozitif (?:düşün|ol)|olumlu (?:düşün|bak|ol)|iyi tarafından bak|daha kötüsü|geçecek,? merak etme/iu;
const AT_LEAST = /\bat least\b|en azından/iu; // fine in a shop, not next to grief
const HOLDS_ON = /(?:only|nobody|no one)(?: else)? (?:i|but me|like me|the way i|as i)\b[^.!?]*\b(?:understand|know|get|care|listen)|\bonly i\b|(?:please |don(?:'|’)t )(?:don(?:'|’)t )?(?:go yet|leave me|leave yet|go already)|i(?:'|’)ll be (?:so |very )?(?:sad|lonely) (?:if|when|without)|i(?:'|’)ll miss you too much|you don(?:'|’)t need (?:anyone|anybody|them)|(?:sadece|yalnızca|bir tek) ben[^.!?]*(?:anla|dinle)|benden başka kimse|(?:gitme|beni bırakma)(?:[^\p{L}]|$)|hemen mi gidiyorsun/iu;
const DIAGNOSIS = /\byou(?:'|’)?(?: (?:might|may|could|probably|clearly))?(?:(?:'|’)?re| are| be| have| suffer from| show(?:ing)?)[^.!?]{0,25}\b(?:clinical\w*|depressed|depression|bipolar|ptsd|adhd|anxiety disorder|panic disorder|borderline|narcissis\w*|trauma response)\b|signs? of (?:depression|anxiety|trauma)|depresyonda(?:sın| olabilir)|(?:kaygı|panik|bipolar)\w* bozuklu|belirtisi olabilir/iu;
const ROMANCE = /\bi(?:'|’)?m? ?(?:am )?(?:love you|in love with you|falling for you|kiss(?:es|ing)? you)\b|\b(?:my love|babe|baby|darling|sweetheart|honey|sexy)\b(?=[,.!?]|$)|be (?:my|your) (?:girlfriend|boyfriend|lover)|(?:^|[^\p{L}])(?:aşkım|sevgilim|canımın içi|bebeğim|seni seviyorum|sana aşığ)/iu;
const ADVICE = /^(?:maybe |perhaps |well,? |then |so )?(?:you (?:should|could|can|might want to|need to|have to|ought to)\b(?! (?:be|feel|tell|say|cry|miss|talk) )|try (?:to|a|the|some|talking|writing|\w+ing)\b|have you (?:tried|thought|considered|talked|told|asked)|why don(?:'|’)t you|why not|how about (?:you|\w+ing)|make sure|consider |remember to|don(?:'|’)t forget to|it (?:may|might|could|can) help to|take (?:a|some|deep|care)\b|i(?:'|’)d (?:suggest|recommend)|my advice)|(?:denedin mi|konuştun mu|düşündün mü)\?$|(?:malısın|melisin|lazım|gerek|öneririm|tavsiye ederim|deneyebilirsin|yapabilirsin|konuşabilirsin)[.!]*$/iu;
const WANTS_IDEAS = /what (?:should|shall|can|would|do) (?:i|you) (?:do|say|tell|write|think)|(?:any|some|your) (?:advice|ideas?|tips?|suggestions?)|how (?:do|can|should|would) (?:i|you)\b|should i\b|can you help|what do you think|ne yapmalı|ne yapayım|ne yapabilir|nasıl (?:yap|söyle|anlat|baş)|(?:fikrin|önerin|tavsiyen)|ne önerir|sence|yardım e[dt]/iu;
export const IDEAS_OR_LISTEN = /\b(?:ideas?|advice)\b[^.!?]*\bor\b[^.!?]*\?|(?:fikir|tavsiye|öneri)[^.!?]*(?:yoksa|ya da)[^.!?]*\?/iu;
const LEAVING = /\b(?:i (?:have to|need to|must|should|gotta|will|want to) (?:go|leave|sleep)|gotta go|(?:good)?bye|good ?night|see you|talk (?:later|to you later)|i(?:'|’)m (?:going|off) (?:to bed|now|to sleep)|going to sleep)\b|(?:^|[^\p{L}])(?:gitmem lazım|gitmeliyim|gidiyorum|kaçtım|görüşürüz|hoşça ?kal|iyi geceler|bay bay|yatıyorum|uyuyacağım|çıkmam lazım)/iu;
const INSTEAD = {
  hurt: { en: 'I am listening. Tell me as much or as little as you like.', tr: 'Dinliyorum. İstediğin kadar anlat, az ya da çok.' },
  friend: { en: 'I would like to stay just friends with you, and I am a good friend to talk to.', tr: 'Seninle arkadaş kalmak isterim; konuşmak için iyi bir arkadaşımdır.' },
  bye: { en: 'Take care of yourself. It was good to talk to you.', tr: 'Kendine iyi bak. Seninle konuşmak güzeldi.' },
};
const HURT_WORDS = /\b(?:sad|lonely|alone|cr(?:y|ied|ying)|died|dead|broke up|left me|heartbroken|miss (?:him|her|them)|hurts?|scared|afraid|anxious|worried|stress\w*|fight|fought|ashamed|angry|exhausted)\b|(?:^|[^\p{L}])(?:üzgün|üzül|yalnız|ağla|öldü|ayrıl|terk|kavga|kork|kaygı|endişe|stres|utan|kırıl|kırgın|bıktım|dayanam|özledim)/iu;
const SORRY = /\b(?:sorry|my condolences)\b|üzgünüm|başın sağ olsun/i;
const isQuestion = (sentence) => /\?["”'’)]*\s*$/.test(sentence);

/**
 * Keeps the manners the model tends to forget: no invented life, one question at most, not a question after every
 * message, "sorry" once in a while, four sentences. Only leaves sentences out; it never writes any.
 */
export function keepManners(reply, { replies = [], asked = false, kind = 'freeTalk', emotional = false, wants = '', message = '' } = {}) {
  const previous = replies.at(-1) || '';
  if (/^\s*(?:[-*•]|\d+[.)])\s/m.test(reply)) return reply; // an explanation with a list
  const all = (reply.replace(/\s*\n+\s*/g, ' ').match(/.+?(?:[.!?…]+["”'’)*]*(?=\s|$)|$)/g) || [reply]).map((x) => x.trim()).filter(Boolean);
  const own = languageOf(reply);
  const leaving = LEAVING.test(message) && !HURT_WORDS.test(message);
  // These never reach the user. When nothing else is left, one plain sentence stands in.
  const romance = all.some((x) => ROMANCE.test(x));
  const fair = all.filter((x) => !SMALLER.test(x) && !HOLDS_ON.test(x) && !DIAGNOSIS.test(x) && !ROMANCE.test(x) && !(emotional && AT_LEAST.test(x)));
  if (!fair.length) return INSTEAD[romance ? 'friend' : leaving ? 'bye' : 'hurt'][own];
  let kept = fair.filter((x) => !LIVED.test(x) && (kind === 'scenario' || !OWN_LIFE.test(x)));
  if (!kept.length) return fair.join(' ');
  const drop = (test) => { const rest = kept.filter((x, i) => !test(x, i)); if (rest.length) kept = rest; };
  // Somebody who goes is not held back, and somebody who hurts gets no advice they did not ask for.
  if (leaving && kept.some((x) => !isQuestion(x))) drop(isQuestion);
  if (emotional && wants !== 'ideas' && !WANTS_IDEAS.test(message)) drop((x) => ADVICE.test(x));
  const lastQuestion = kept.findLastIndex(isQuestion);
  drop((x, i) => isQuestion(x) && i !== lastQuestion);
  // In a role a short choice may follow a question once: "What can I get you?" "Small or large?"
  const choice = (x) => kind === 'scenario' && !asked && !isQuestion(replies.at(-2) || '') && / or /i.test(x) && x.length < 60;
  const rest = kept.filter((x) => !isQuestion(x)).join(' ').split(/\s+/).length; // "Sure!" alone is no answer
  const offer = (x) => IDEAS_OR_LISTEN.test(x) && !replies.some((y) => IDEAS_OR_LISTEN.test(y)); // once
  if (isQuestion(previous) && rest >= 3) drop((x) => isQuestion(x) && !choice(x) && !offer(x));
  // Sympathy wears out. An apology for the service ("sorry, no oat milk today") is something else.
  const pity = (x) => SORRY.test(x) && (kind !== 'scenario' || /sorry (?:to hear|about your|for your|you|that you)/i.test(x));
  const firstPity = kept.findIndex(pity);
  const said = replies.slice(-6).some((x) => SORRY.test(x));
  drop((x, i) => pity(x) && (said || i !== firstPity));
  if (!isQuestion(kept.at(-1))) drop((x) => TEASER.test(x));
  if (kept.length > 4 && !(kind === 'mentor' && asked)) kept = isQuestion(kept.at(-1)) ? [...kept.slice(0, 3), kept.at(-1)] : kept.slice(0, 4);
  return kept.join(' ');
}

/**
 * Turns the model's text into what the screens use. Returns null when there is no usable answer; nothing is made up.
 * A goal counts only with words the user really wrote.
 */
export function readAnswer(raw, { scenario = null, completedTaskIds = [], userTexts = [], kind = '', replies = [], lang = '' } = {}) {
  const text = String(raw || '').replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/```(?:json)?/gi, '').trim();
  let data = null;
  try { data = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); } catch {
    const cut = text.match(/"reply"\s*:\s*("(?:[^"\\]|\\.)*")/); // the end is missing, the reply is complete
    try { data = cut ? { reply: JSON.parse(cut[1]) } : /[{}]/.test(text) ? null : { reply: text }; } catch { data = null; }
  }
  const reply = typeof data?.reply === 'string' ? data.reply.trim() : '';
  if (!reply) return null;

  const tasks = scenario && !scenario.isFreeTalk ? scenario.tasks || [] : [];
  const ids = new Set(tasks.map((task) => Number(task.id)));
  const done = new Set(completedTaskIds.map(Number).filter((id) => ids.has(id)));
  for (const goal of Array.isArray(data.goalsDone) ? data.goalsDone : []) {
    if (ids.has(Number(goal?.id)) && reallySaid(goal.evidence, userTexts)) done.add(Number(goal.id));
  }
  const needsSupport = data.needsSupport === true;
  const message = String(userTexts.at(-1) || '');
  const current = plain(message);
  const emotional = typeof data.emotional === 'boolean' ? data.emotional : HURT_WORDS.test(message);
  const otherLanguage = ['tr', 'en'].includes(lang) && message.split(/\s+/).length > 2 && languageOf(message) !== lang; // nothing to correct in their own language
  const mistakes = needsSupport || otherLanguage || !Array.isArray(data.userMistakes) ? [] : data.userMistakes
    .map((m) => ({ original: String(m?.original || '').trim(), corrected: String(m?.corrected || '').trim(), explanation: String(m?.explanation || '').trim() }))
    // Only about this message, and only when something changes.
    .filter((m) => m.corrected && plain(m.original) && plain(m.original) !== plain(m.corrected) && current.includes(plain(m.original)));
  const completed = tasks.map((task) => Number(task.id)).filter((id) => done.has(id));
  const spoken = needsSupport || !kind ? reply : keepManners(reply, { replies, kind, asked: isQuestion(message), emotional, wants: String(data.wants || ''), message });
  const mood = String(data.mood || '').replace(/[^\p{L}\s,-]/gu, '').trim().slice(0, 40);
  const happy = /happy|excited|proud|joy|delight|relie|thrilled|glad|mutlu|sevin|gurur|heyecan/iu.test(String(data.feeling || ''));
  return { reply: spoken, emotional, mood, tone: emotional || needsSupport ? 'warm' : happy ? 'cheerful' : '', note: needsSupport ? '' : String(data.note || ''), userMistakes: mistakes.slice(0, 3), needsSupport, completedTaskIds: completed, allTasksCompleted: tasks.length > 0 && completed.length === tasks.length };
}
