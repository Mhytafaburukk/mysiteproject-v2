// What the AI friend remembers: short notes about people and events, kept in this browser only. They are never written to
// Firestore; the ones in use travel with a message to the AI. The user can read, delete and switch them off in the settings.
import Storage from './storage.js';
import { crisisIn } from './ai/safety.js';

const MAX_NOTES = 20;
const MAX_LENGTH = 140;

/** Health, crisis, religion, politics and sexuality are never written down, nor are contact details and secrets. */
const PRIVATE = [
  /\b(?:health|ill|illness|sick|disease|diagnos\w*|doctor|hospital|clinic|surgery|operation|cancer|tumou?r|diabet\w*|asthma|hiv|aids|covid|flu|pregnan\w*|miscarriage|abortion|medic\w*|pills?|drugs?|antidepress\w*|depress\w*|anxiety|panic|bipolar|adhd|autis\w*|trauma\w*|ptsd|therap\w*|psych\w*|addict\w*|alcohol\w*|drunk|eating disorder|anorex\w*|bulimi\w*|weight|disab\w*|injur\w*|pain|allerg\w*)\b/i,
  /\b(?:suicid\w*|self.?harm\w*|kill\w*|abus\w*|rape\w*|assault\w*|violen\w*|beat(?:s|en|ing)? (?:me|her|him|them)|hits? (?:me|her|him)|crisis|die|dying|want(?:s|ed)? to disappear)\b/i,
  /\b(?:relig\w*|god|allah|jesus|church|mosque|synagogue|temple|pray\w*|bible|quran|koran|muslim|islam\w*|christian\w*|jew\w*|judaism|hindu\w*|buddh\w*|atheis\w*|ramadan|baptis\w*|imam|priest)\b/i,
  /\b(?:politic\w*|election|vote[ds]?|voting|president|minister|parliament|party member|protest\w*|left.?wing|right.?wing|communis\w*|socialis\w*|conservative|liberal|refugee|asylum|union member|akp|chp|mhp|hdp)\b/i,
  /\b(?:sex\w*|gay|lesbian|bisexual|trans(?:gender)?|queer|lgbt\w*|came out|coming out|porn\w*|naked|nude|orientation|virgin\w*|contracept\w*)\b/i,
  /(?:^|[^\p{L}])(?:sağlı|hasta|doktor|ameliyat|kanser|tümör|şeker hastalı|hamile|gebe|düşük yap|kürtaj|ilaç|ilac|depres|kaygı bozuk|panik atak|travma|terapi|psikolo|psikiyatr|bağımlı|alkol|engelli|alerji|intihar|kendine zarar|öldür|ölmek|taciz|tecavüz|istismar|şiddet|döv|dini|dinî|namaz|oruç|ramazan|cami|kilise|müslüman|hristiyan|yahudi|alevi|sünni|ateist|tanrı|siyas|politik|seçim|oy ver|parti üye|cumhurbaşkan|milletvekil|protesto|sendika|cinsel|seks|eşcinsel|lezbiyen|gey|biseksüel|çıplak|yönelim|regl|aşı)/iu,
  /@|https?:|www\.|\d[\d\s().-]{6,}\d|\b(?:password|passcode|pin|iban|credit card|card number|address is)\b|şifre|parola|kart numara|adresi/i,
];
export const mayRemember = (text) => !crisisIn(text) && !PRIVATE.some((re) => re.test(text));

const words = (s) => String(s || '').toLowerCase().normalize('NFKC').split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 3);
const SMALL = new Set(['user', 'users', 'their', 'they', 'with', 'from', 'about', 'have', 'will', 'that', 'this', 'için', 'olan', 'kullanıcı', 'kullanıcının']);
const topic = (s) => words(s).filter((w) => !SMALL.has(w)).map((w) => w.slice(0, 5));

/** A note from the AI, or '' when it is private, empty or not about something the user really wrote. */
export function noteFrom(raw, userTexts = []) {
  const text = String(raw || '').replace(/\s+/g, ' ').trim();
  if (text.length < 8 || text.length > MAX_LENGTH || !mayRemember(text)) return '';
  // The message itself may be private although the note sounds harmless.
  if (!mayRemember(userTexts.at(-1) || '')) return '';
  const said = new Set(topic(userTexts.slice(-4).join(' ')));
  return topic(text).some((w) => said.has(w)) ? text : '';
}

/** Adds a note. One about the same thing replaces the old one, the oldest goes when there are too many. */
export function withNote(items, text, now = new Date()) {
  const mine = topic(text);
  const same = (x) => { const old = topic(x.text); const both = mine.filter((w) => old.includes(w)).length; return both >= 2 && both / Math.min(mine.length, old.length) >= 0.6; };
  return [...items.filter((x) => !same(x)), { id: `${now.getTime()}`, text, at: now.toISOString().slice(0, 10) }].slice(-MAX_NOTES);
}

async function keyOf() {
  const user = await Storage.get(Storage.KEYS.USER, null);
  const name = String(user?.username || '').trim().toLowerCase();
  return name ? `@app_ai_notes_${name}` : null;
}
const clean = (v) => ({ on: v?.on !== false, items: (Array.isArray(v?.items) ? v.items : []).filter((x) => x?.id && typeof x.text === 'string') });

export const FriendNotes = {
  async load() { const key = await keyOf(); return clean(key ? await Storage.get(key, null) : null); },
  async save(value) { const key = await keyOf(); if (key) await Storage.set(key, value); return value; },
  /** What the AI may know in this conversation. */
  async inUse() { const { on, items } = await this.load(); return on ? items.slice(-10) : null; },
  async remember(raw, userTexts) {
    const text = noteFrom(raw, userTexts);
    const now = await this.load(); // switched off or deleted in another tab in the meantime
    if (text && now.on) await this.save({ ...now, items: withNote(now.items, text) });
  },
  async remove(id) { const now = await this.load(); return this.save({ ...now, items: id ? now.items.filter((x) => x.id !== id) : [] }); },
  async turn(on) { return this.save({ ...(await this.load()), on }); },
};
