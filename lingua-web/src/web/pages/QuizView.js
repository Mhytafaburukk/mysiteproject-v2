// Desktop quiz: question on the left, session on the right, answerable from the keyboard.
import React from 'react';
import LinguaMascot from '../../components/LinguaMascot';
import { useNav } from '../../context/NavigationContext';
import { speakWord } from '../../services/speech';
import { Button, Icon, Progress, Tabs, Words, cx, useKeys, useText } from '../ui';

function Result({ correct, total, accuracy, fresh, mistakes, isSaved, onToggleSaved, onAgain, isPro }) {
  const { navigate } = useNav();
  const { t, L } = useText();
  return (
    <div className="result">
      <section className="card stack center">
        <LinguaMascot variant={correct === 0 || accuracy < 55 ? 'crying' : 'random'} entrance="dropIn" size={170} proAura={isPro && accuracy >= 55} />
        <h2>{t('quizCompleteTitle')}</h2>
        <dl className="figures"><div><dt>{t('quizCorrectStat')}</dt><dd>{correct}/{total}</dd></div><div><dt>{t('quizAccuracyStat')}</dt><dd>%{accuracy}</dd></div><div><dt>{t('quizNewWordsStat')}</dt><dd>{fresh}</dd></div></dl>
        <div className="row"><Button kind="primary" onClick={onAgain}>{t('quizPracticeAgainBtn')}</Button><Button onClick={() => navigate('WordList')}>{L('Kelimelere dön', 'Back to words')}</Button></div>
      </section>
      <section className="card stack">
        <h2>{t('quizMistakesTitle')}</h2>
        {mistakes.length === 0 ? <div className="note ok"><Icon name="checkmark-circle" />{t('quizAllPerfectTitle')}</div> : (
          <ul className="rows">
            {mistakes.map((m) => {
              const saved = isSaved(m.enWord || m.learningWord || m.word);
              return (
                <li key={m.id}>
                  <div className="grow"><b>{m.word}</b><p className="small bad-text">{t('quizYourAnswerLabel')}: {m.userAnswer}</p><p className="small ok-text">{t('quizCorrectAnswerLabel')}: {m.correctAnswer}</p></div>
                  <Button size="sm" kind="ghost" icon="volume-high-outline" aria-label={L('Dinle', 'Listen')} onClick={() => speakWord(m.learningWord || m.word, m.sourceLang === 'auto' ? 'en' : m.sourceLang)} />
                  <Button size="sm" kind="ghost" icon={saved ? 'bookmark' : 'bookmark-outline'} className={saved ? 'active' : ''} aria-pressed={saved} aria-label={t('lookupSaveBtn')} title={t('lookupSaveBtn')} onClick={() => onToggleSaved(m)} />
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

export default function QuizView(p) {
  const { t, L } = useText();
  const pick = (i) => { if (!p.done && !p.answered && p.options[i]) p.onSelect(p.options[i]); };
  const next = () => { if (!p.done && p.answered) p.onNext(); };
  useKeys({
    1: () => pick(0), 2: () => pick(1), 3: () => pick(2), 4: () => pick(3), Enter: next, ArrowRight: next,
    l: () => !p.done && p.onSpeak && p.onSpeak(), s: () => !p.done && p.canSave && p.onSave(),
  });
  if (p.done) return <Result {...p} />;
  const [before, after] = String(p.sentence?.text || '').split('_____');
  return (
    <div className="split">
      <section className="card study" aria-live="polite">
        {!p.ready ? <div className="loading"><span className="spinner" /></div> : (
          <>
            <div className="row">
              <span className="tag accent">{p.deck || (p.gap ? t('sentenceFillBadge') : t('vocabQuestionBadge'))}</span>{p.isAi && <span className="tag">AI</span>}
              <span className="end" />
              {p.onSpeak && <Button size="sm" kind="ghost" icon="volume-high-outline" aria-label={L('Dinle', 'Listen')} title={`${L('Dinle', 'Listen')} (L)`} onClick={p.onSpeak} />}
              {p.canSave && <Button size="sm" kind="ghost" icon={p.saved ? 'bookmark' : 'bookmark-outline'} busy={p.saving} className={p.saved ? 'active' : ''} aria-pressed={p.saved} aria-label={t('lookupSaveBtn')} title={`${t('lookupSaveBtn')} (S)`} onClick={p.onSave} />}
            </div>
            {p.gap ? (
              <div className="gap">
                {p.answered && after !== undefined
                  ? <p><Words text={before} onWord={p.onLookup} /><button type="button" className="filled" onClick={() => p.onLookup(p.sentence.targetWord)}>{p.sentence.targetWord}</button><Words text={after} onWord={p.onLookup} /></p>
                  : <p><Words text={p.sentence?.text} onWord={p.onLookup} /></p>}
              </div>
            ) : (
              <div><p className="muted">{t('questionLabel')} {t('questionSuffix')}</p><button type="button" className="prompt" title={L('Kelimeyi kaydet', 'Save the word')} onClick={() => p.onLookup(p.prompt)}>{p.prompt}</button></div>
            )}
            <div className="answers">
              {p.options.map((o, i) => {
                const mine = p.answered && p.selected === o.label;
                return (
                  <button key={`${o.label}_${i}`} type="button" className={cx('answer', p.answered && o.isCorrect && 'right', mine && !o.isCorrect && 'wrong')} aria-disabled={p.answered} onClick={() => pick(i)}>
                    <kbd>{i + 1}</kbd><span>{o.label}</span>{p.answered && o.isCorrect && <Icon name="checkmark-circle" />}{mine && !o.isCorrect && <Icon name="close-circle" />}
                  </button>
                );
              })}
            </div>
            {p.answered && p.gap && p.sentence?.translatedSentence && <div className="note"><Icon name="language-outline" /><div><b className="small">{t('sentenceMeaningTitle')}</b><p>{p.sentence.translatedSentence}</p></div></div>}
            <div className="row study-foot">
              <span className="muted small">{p.answered ? (p.status === 'new_mastered' ? t('quizNewMasteredBadge') : p.status === 'already_mastered' ? t('quizAlreadyMasteredBadge') : L('Yanlış cevaplar günlük tekrarına eklenir.', 'Missed words are added to your daily review.')) : L('Quiz bitince bakmak için kelimeye tıklayıp kaydet.', 'Click the word to save it for after the quiz.')}</span>
              <Button kind="primary" className="end" disabled={!p.answered} onClick={next}>{p.index >= p.total ? t('quizFinishBtn') : t('nextQuestionBtn').replace(' →', '')}</Button>
            </div>
          </>
        )}
      </section>
      <aside className="card stack">
        {!p.deck && <Tabs label={L('Test türü', 'Quiz type')} value={p.mode} onChange={p.onMode} items={[{ id: 'classic', label: L('Kelime', 'Words') }, { id: 'ai', label: L('Boşluk doldurma', 'Gap fill') }]} />}
        <div className="stack tight"><div className="row"><b>{t('quizQuestionCounter').replace('{cur}', p.index).replace('{total}', p.total)}</b>{p.loadingAi && <span className="spinner end" />}</div><Progress value={((p.index - (p.answered ? 0 : 1)) / p.total) * 100} label={L('İlerleme', 'Progress')} /></div>
        <dl className="figures"><div><dt>{t('quizCorrectStat')}</dt><dd>{p.correct}</dd></div><div><dt>{L('Üst üste', 'In a row')}</dt><dd>{p.streak}</dd></div><div><dt>{L('Yeni', 'New')}</dt><dd>{p.fresh}</dd></div></dl>
        <ul className="keys key-list"><li><kbd>1</kbd>–<kbd>4</kbd> {L('cevapla', 'answer')}</li><li><kbd>Enter</kbd> {L('sonraki soru', 'next question')}</li><li><kbd>L</kbd> {L('dinle', 'listen')}</li><li><kbd>S</kbd> {L('kelimeyi kaydet', 'save the word')}</li></ul>
        {(p.index > 1 || p.answered) && <Button onClick={p.onFinish}>{t('quizFinishBtn')}</Button>}
      </aside>
    </div>
  );
}
