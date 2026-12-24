// Learned words: a section of the profile page, or a window on the words page.
import React, { useState } from 'react';
import { Button, Dialog, Empty, Icon, useText } from './ui';

export default function LearnedWords({ inline, open, onClose, words, total, isFavorite, toggleFavorite, expandedExamples, examplesMap, loadingExampleKey, onPractice, onExamples, onSpeak, onRemove, onStart }) {
  const { t, L } = useText();
  const [find, setFind] = useState('');
  const [shown, setShown] = useState(48);
  if (!inline && !open) return null;
  const q = find.trim().toLocaleLowerCase();
  const list = q ? words.filter((w) => `${w.learningWord} ${w.nativeWord}`.toLocaleLowerCase().includes(q)) : words;
  const body = words.length === 0 ? (
    <Empty icon="school-outline" title={L('Listede kelime yok', 'No words in the list')} text={total > 0 ? t('learnedAllDismissedText') : t('learnedWordsEmpty')}><Button kind="primary" onClick={onStart}>{L('Kelime testine başla', 'Start a word quiz')}</Button></Empty>
  ) : (
    <div className="stack">
      <div className="toolbar">
        <label className="search"><Icon name="search" /><input className="input" type="search" placeholder={L('Kelime ara', 'Search words')} value={find} onChange={(e) => setFind(e.target.value)} /></label>
        <Button icon="help-circle-outline" onClick={() => onPractice('WordQuiz')}>{L('Test et', 'Quiz')}</Button>
        <Button icon="git-compare-outline" disabled={words.length < 2} onClick={() => onPractice('WordMatch')}>{L('Eşleştir', 'Match')}</Button>
      </div>
      {total > words.length && <p className="muted small">{t('learnedLegacyCountNote')}</p>}
      {!list.length && <p className="muted">{L('Aramana uyan kelime yok.', 'No words match your search.')}</p>}
      <ul className="learned">
        {list.slice(0, shown).map((w, i) => {
          const key = String(w.enWord || w.learningWord || w.word).toLowerCase();
          const saved = isFavorite(w.learningWord) || isFavorite(w.word);
          const act = (icon, label, onClick, rest) => <Button kind="ghost" size="sm" icon={icon} aria-label={`${w.learningWord}: ${label}`} title={label} onClick={onClick} {...rest} />;
          return (
            <li key={`${key}_${i}`}>
              <div className="row"><div className="grow"><b>{w.learningWord}</b><p className="muted">{w.nativeWord}</p></div>
                {act('volume-high-outline', L('Dinle', 'Listen'), () => onSpeak(w))}
                {act('chatbox-ellipses-outline', t('exampleSentences'), () => onExamples(key, w.learningWord, w.nativeWord), { busy: loadingExampleKey === key, 'aria-expanded': Boolean(expandedExamples[key]) })}
                {act(saved ? 'bookmark' : 'bookmark-outline', saved ? L('Kaydı kaldır', 'Remove from saved') : L('Kaydet', 'Save'), () => toggleFavorite(w))}
                {act('trash-outline', L('Listeden çıkar', 'Remove from list'), () => onRemove(w))}
              </div>
              {expandedExamples[key] && (examplesMap[key] || []).map((ex, n) => <p key={n} className="small">{typeof ex === 'string' ? ex : <>{ex.en}<br /><span className="muted">{ex.tr}</span></>}</p>)}
            </li>
          );
        })}
      </ul>
      {list.length > shown && <div className="more"><Button onClick={() => setShown(shown + 48)}>{L('Daha fazla göster', 'Show more')}</Button></div>}
    </div>
  );
  return inline ? body : <Dialog open onClose={onClose} title={`${t('learnedWordsTitle')} (${total})`} width={860}>{body}</Dialog>;
}
