// Desktop words area: the searchable word list and the frame shared by all exercises.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import ListeningVoicePicker from '../../components/ListeningVoicePicker';
import { isPilotUser } from '../../services/voiceConsent';
import { speakWord } from '../../services/speech';
import WordMatchScreen from '../../screens/WordMatchScreen';
import WordQuizScreen from '../../screens/WordQuizScreen';
import { getWordCefrLevel } from '../../utils/cefrWords';
import { Button, Empty, Icon, Link, PageHead, Words, useKeys, useText } from '../ui';
import SentenceView from './SentenceView';

const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const levelOf = (item) => getWordCefrLevel({ ...item, cefr: item?.cefr && item.cefr !== 'B1' ? item.cefr : undefined });

export function StudyNav({ active }) {
  const { L } = useText();
  const items = [
    ['words', 'WordList', {}, 'book-outline', L('Kelime listesi', 'Word list')],
    ['quiz', 'WordQuiz', {}, 'flash-outline', L('Test', 'Quiz')],
    ['match', 'WordMatch', {}, 'git-compare-outline', L('Eşleştirme', 'Match')],
    ['sentence', 'WordList', { segment: 'sentence' }, 'create-outline', L('Cümle kur', 'Sentences')],
    ['mix', 'WordList', { segment: 'mix' }, 'shuffle-outline', L('Karışık', 'Mix')],
    ['review', 'DailyReview', {}, 'repeat-outline', L('Günlük tekrar', 'Daily review')],
  ];
  return (
    <nav className="subnav" aria-label={L('Kelime çalışmaları', 'Word exercises')}>
      {items.map(([id, to, params, icon, label]) => (
        <Link key={id} to={to} params={params} className={active === id ? 'on' : ''} aria-current={active === id ? 'page' : undefined}><Icon name={icon} size={17} />{label}</Link>
      ))}
    </nav>
  );
}

function WordCard({ item, examples, filter, speechLang, onWord }) {
  const { isFavorite, toggleFavorite, toggleSavedWord } = useAuth();
  const { t, L } = useText();
  const word = item.learningWord || item.enWord || item.word;
  const long = String(item.nativeWord || item.meaning || '').trim();
  const meaning = long.length > 48 && item.meaning && item.meaning.length < long.length ? item.meaning : long;
  const key = String(word || item.word).toLowerCase();
  const open = Boolean(examples.open[key]);
  const favorite = isFavorite(item.word);
  const list = item.examples?.length ? item.examples : item.example ? [item.example] : examples.map[key] || [];
  return (
    <article className="card word">
      <div className="word-top">
        <div className="grow"><h3>{word}</h3>{meaning && meaning.toLowerCase() !== String(word).toLowerCase() && <p>{meaning}</p>}</div>
        <span className="tag">{levelOf(item)}</span>
      </div>
      <div className="word-actions">
        <Button size="sm" kind="ghost" icon="volume-high-outline" aria-label={`${t('audioPronounce')}: ${word}`} title={t('audioPronounce')} onClick={() => speakWord(word, item.sourceLang || speechLang)} />
        <Button size="sm" kind="ghost" icon={favorite ? 'heart' : 'heart-outline'} className={favorite ? 'liked' : ''} aria-pressed={favorite} aria-label={`${t('favorite')}: ${word}`} title={t('favorite')} onClick={() => toggleFavorite(item)} />
        {filter === 'saved' && <Button size="sm" kind="ghost" icon="trash-outline" aria-label={L(`Kaydedilenlerden çıkar: ${word}`, `Remove from saved: ${word}`)} title={L('Kaydedilenlerden çıkar', 'Remove from saved')} onClick={() => toggleSavedWord?.(item)} />}
        <Button size="sm" kind="ghost" className="end" aria-expanded={open} onClick={() => examples.toggle(key, word, meaning)}>{t('exampleSentences')}</Button>
      </div>
      {open && (
        <div className="word-examples">
          {examples.loading === key ? <p className="muted small">{t('loadingExamples')}</p> : list.map((ex) => <p key={ex}><Words text={ex} onWord={onWord} /></p>)}
        </div>
      )}
    </article>
  );
}

function WordList(props) {
  const { words, search, setSearch, letters, letter, setLetter, filter, setFilter, topic } = props;
  const { t, L } = useText();
  const { savedWords, favorites } = useAuth();
  const [level, setLevel] = useState('');
  const [count, setCount] = useState(60);
  const box = useRef(null);
  const end = useRef(null);
  const list = useMemo(() => (level ? words.filter((w) => levelOf(w) === level) : words), [words, level]);
  useEffect(() => setCount(60), [list]);
  useEffect(() => { // more cards while scrolling
    const seen = new IntersectionObserver(([e]) => { if (e.isIntersecting) setCount((c) => c + 60); }, { rootMargin: '800px' });
    if (end.current) seen.observe(end.current);
    return () => seen.disconnect();
  }, [count, list]);
  useKeys({ '/': () => box.current?.focus() });
  const empty = {
    topic: ['sparkles-outline', L('Bir konu yaz', 'Enter a topic'), L('Konuya uygun 10 kelime hazırlanır.', 'You get 10 words that fit it.')],
    saved: ['bookmark-outline', L('Henüz kaydedilen kelime yok', 'No saved words yet'), L('Cümlelerdeki kelimelere tıklayıp kaydedebilirsin.', 'Click a word in any sentence to save it.')],
    favorites: ['heart-outline', L('Henüz favori kelime yok', 'No favourites yet'), L('Kelime kartındaki kalbe tıkla.', 'Click the heart on a word card.')],
    all: ['search-outline', t('noMatch'), ''],
  }[search || letter !== 'ALL' || level ? 'all' : filter];
  return (
    <>
      <div className="toolbar">
        <label className="search"><span className="sr">{t('searchPlaceholder')}</span><Icon name="search" /><input ref={box} className="input" type="search" placeholder={t('searchPlaceholder')} value={search} onChange={(e) => setSearch(e.target.value)} /></label>
        <div className="tabs" role="group" aria-label={L('Filtre', 'Filter')}>
          {[['all', t('filterAll')], ['saved', t('savedTab'), savedWords?.length], ['favorites', L('Favoriler', 'Favourites'), favorites?.length], ['topic', L('Konuya göre', 'By topic')]].map(([id, label, n]) => (
            <button key={id} type="button" aria-pressed={filter === id} className={filter === id ? 'on' : ''} onClick={() => setFilter(id)}>{label}{n > 0 && <small>{n}</small>}</button>
          ))}
        </div>
        <label><span className="sr">{t('level')}</span><select className="input" value={level} onChange={(e) => setLevel(e.target.value)}><option value="">{L('Tüm seviyeler', 'All levels')}</option>{LEVELS.map((l) => <option key={l}>{l}</option>)}</select></label>
      </div>
      <div className="letters" role="group" aria-label={L('Baş harf', 'First letter')}>
        {letters.map((l) => <button key={l} type="button" aria-pressed={letter === l} className={letter === l ? 'on' : ''} onClick={() => setLetter(l)}>{l === 'ALL' ? t('filterAll') : l}</button>)}
      </div>
      {filter === 'topic' && (
        <form className="card topic" onSubmit={(e) => { e.preventDefault(); topic.generate(); }}>
          <label className="field grow"><span>{L('Hangi konuda kelime istiyorsun?', 'What should the words be about?')}</span><input className="input" value={topic.value} placeholder={L('Örneğin seyahat, teknoloji, iş', 'For example travel, technology, business')} onChange={(e) => topic.set(e.target.value)} /></label>
          <Button kind="primary" type="submit" busy={topic.busy}>{L('10 kelime üret', 'Generate 10 words')}</Button>
        </form>
      )}
      {list.length > 0 && <p className="muted small count">{list.length} {t('wordsUnit')}</p>}
      <div className="grid g4 words">
        {list.length === 0 ? <Empty icon={empty[0]} title={empty[1]} text={empty[2]} /> : list.slice(0, count).map((item, i) => (
          <WordCard key={`${item.enWord || item.word}_${i}`} item={item} filter={filter} examples={props.examples} speechLang={props.speechLang} onWord={props.onWord} />
        ))}
      </div>
      {count < list.length && <div ref={end} className="sentinel" />}
    </>
  );
}

function Mix({ sentence, onWord }) {
  const { L } = useText();
  const modes = [['quiz', L('Test', 'Quiz')], ['match', L('Eşleştirme', 'Match')], ['sentence', L('Cümle kur', 'Sentences')]];
  const [step, setStep] = useState(0);
  const mode = modes[step % 3][0];
  return (
    <>
      <div className="row mix"><span className="muted">{L('Bu tur', 'This round')}: <b>{modes[step % 3][1]}</b></span><Button size="sm" className="end" onClick={() => setStep(step + 1)}>{L('Sıradaki', 'Next')}: {modes[(step + 1) % 3][1]}</Button></div>
      {mode === 'quiz' ? <WordQuizScreen embedded key={step} /> : mode === 'match' ? <WordMatchScreen embedded key={step} /> : <SentenceView {...sentence} onWord={onWord} />}
    </>
  );
}

export default function WordsPage(props) {
  const { segment, total, levelTested, onLearned, onPlacement, sentence, onWord } = props;
  const { t, L } = useText();
  const { user, isPro, knownWords } = useAuth();
  return (
    <>
      <PageHead title={t('tabWords') === 'Improvement' ? 'Words' : t('tabWords')} text={L(`${total} kelimenin ${knownWords || 0} tanesini öğrendin.`, `You have learned ${knownWords || 0} of ${total} words.`)}>
        {isPro && isPilotUser(user?.username) && <ListeningVoicePicker variant="chip" />}
        {!levelTested && <Button icon="ribbon-outline" onClick={onPlacement}>{L('Seviyeni ölç', 'Test your level')}</Button>}
        <Button icon="checkmark-done-outline" onClick={onLearned}>{t('learnedWordsTitle')}</Button>
      </PageHead>
      <StudyNav active={segment} />
      {segment === 'quiz' ? <WordQuizScreen embedded /> : segment === 'match' ? <WordMatchScreen embedded /> : segment === 'sentence' ? <SentenceView {...sentence} onWord={onWord} /> : segment === 'mix' ? <Mix sentence={sentence} onWord={onWord} /> : <WordList {...props} />}
    </>
  );
}
