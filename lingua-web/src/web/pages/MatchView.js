// Desktop matching game: words on the left, meanings on the right.
import React from 'react';
import LinguaMascot from '../../components/LinguaMascot';
import { Button, Icon, Progress, cx, useKeys, useText } from '../ui';

const RIGHT = ['q', 'w', 'e', 'r', 't'];

export default function MatchView({ deck, words, meanings, matched, word, meaning, wrong, round, score, done, isPro, onWord, onMeaning, onNext }) {
  const { t, L } = useText();
  const keys = { Enter: () => done && onNext() };
  RIGHT.forEach((k, i) => {
    keys[i + 1] = () => words[i] && onWord(words[i]);
    keys[k] = () => meanings[i] && onMeaning(meanings[i]);
  });
  useKeys(keys);
  const Column = ({ title, items, id, label, selected, onPick, hint }) => (
    <div className="stack tight"><h3 className="muted small">{title}</h3>
      {items.map((it, i) => {
        const ok = matched.includes(it[id]);
        const on = selected === it[id];
        return <button key={`${it[id]}_${i}`} type="button" aria-pressed={on} disabled={ok} className={cx('answer', ok && 'right', on && 'on', on && wrong && 'wrong')} onClick={() => onPick(it)}><kbd>{hint(i)}</kbd><span>{it[label]}</span>{ok && <Icon name="checkmark-circle" />}</button>;
      })}
    </div>
  );
  return (
    <div className="split">
      <section className="card study">
        {done ? (
          <div className="stack center"><LinguaMascot key={round} variant="random" entrance="dropIn" size={170} proAura={isPro} /><h2>{t('greatJobRoundDone')}</h2><p className="muted">{t('allWordsMatchedSub')}</p><Button kind="primary" data-autofocus onClick={onNext}>{t('nextRoundBtn').replace(' →', '')}</Button></div>
        ) : (
          <div className="grid g2 match">
            {Column({ title: t('wordsLabel').replace(':', ''), items: words, id: 'word', label: 'word', selected: word, onPick: onWord, hint: (i) => i + 1 })}
            {Column({ title: t('meaningsLabel').replace(':', ''), items: meanings, id: 'id', label: 'meaning', selected: meaning, onPick: onMeaning, hint: (i) => RIGHT[i].toUpperCase() })}
          </div>
        )}
      </section>
      <aside className="card stack">
        {deck && <span className="tag accent">{deck}</span>}
        <div className="stack tight"><b>{t('matched')}: {matched.length}/{words.length}</b><Progress value={(matched.length / Math.max(1, words.length)) * 100} label={t('matched')} /></div>
        <dl className="figures two"><div><dt>{t('roundLabel')}</dt><dd>{round}</dd></div><div><dt>{t('score')}</dt><dd>{score}</dd></div></dl>
        <p className="muted small">{L('Bir kelime, sonra anlamını seç.', 'Choose a word, then its meaning.')}</p>
        <ul className="keys key-list"><li><kbd>1</kbd>–<kbd>5</kbd> {L('kelime seç', 'choose a word')}</li><li><kbd>Q</kbd>–<kbd>T</kbd> {L('anlam seç', 'choose a meaning')}</li></ul>
      </aside>
    </div>
  );
}
