// Desktop daily review of cards that are due.
import React from 'react';
import { useNav } from '../../context/NavigationContext';
import { speakWord } from '../../services/speech';
import { Button, Empty, PageHead, Progress, useKeys, useText } from '../ui';
import { StudyNav } from './WordsPage';

export default function ReviewPage({ loading, card, left, total, reviewed, open, onOpen, intervals, busy, onRate }) {
  const { navigate } = useNav();
  const { L } = useText();
  const rates = [['again', L('Tekrar', 'Again'), 'bad'], ['hard', L('Zor', 'Hard'), 'warn'], ['good', L('İyi', 'Good'), 'ok'], ['easy', L('Kolay', 'Easy'), 'accent']];
  const source = { favorite: L('Favorilerinden', 'From favourites'), drill_wrong: L('Yanlış yaptıklarından', 'From your mistakes') }[card?.source] || L('Kaydettiklerinden', 'From saved words');
  const keys = { ' ': () => card && !open && onOpen(), Enter: () => card && !open && onOpen(), l: () => card && speakWord(card.term, 'en') };
  rates.forEach(([id], i) => { keys[i + 1] = () => card && open && onRate(id); });
  useKeys(keys);
  return (
    <>
      <PageHead title={L('Günlük tekrar', 'Daily review')} text={L('Kelimeleri unutmaya başladığın anda karşına çıkarır.', 'Shows words again right when you are about to forget them.')} />
      <StudyNav active="review" />
      {loading ? <div className="loading"><span className="spinner" /></div> : !card ? (
        <section className="card">
          <Empty
            icon="checkmark-done-outline"
            title={reviewed > 0 ? L('Bugünkü tekrarın tamam', 'Today’s review is done') : total > 0 ? L('Bugün bekleyen kartın yok', 'Nothing is due today') : L('Henüz tekrar kartın yok', 'No review cards yet')}
            text={reviewed > 0 ? L(`${reviewed} kartı tekrar ettin.`, `You reviewed ${reviewed} cards.`) : L('Kaydettiğin, favorilediğin ve testte yanlış yaptığın kelimeler buraya eklenir.', 'Words you save, favourite or miss in a quiz are added here.')}
          ><Button kind="primary" onClick={() => navigate('WordQuiz')}>{L('Test çöz', 'Take a quiz')}</Button></Empty>
        </section>
      ) : (
        <div className="split">
          <section className="card study">
            <div className="row"><span className="tag accent">{source}</span><Button size="sm" kind="ghost" className="end" icon="volume-high-outline" aria-label={L('Dinle', 'Listen')} title={`${L('Dinle', 'Listen')} (L)`} onClick={() => speakWord(card.term, 'en')} /></div>
            <h2 className="prompt">{card.term}</h2>
            {open ? <div className="stack tight" aria-live="polite"><p className="meaning">{card.meaning || L('Anlam kaydedilmemiş', 'No meaning saved')}</p>{card.example && <p className="muted">“{card.example}”</p>}</div> : <Button kind="primary" size="lg" className="reveal" onClick={onOpen}>{L('Anlamı göster', 'Show meaning')}</Button>}
            {open && intervals && (
              <div className="stack tight study-foot"><p className="muted small">{L('Ne kadar kolay hatırladın?', 'How well did you remember it?')}</p>
                <div className="grid g4 four">{rates.map(([id, label, tone], i) => <button key={id} type="button" className={`answer rate ${tone}`} disabled={busy} onClick={() => onRate(id)}><kbd>{i + 1}</kbd><span><b>{label}</b><small>{intervals[id]}</small></span></button>)}</div>
              </div>
            )}
          </section>
          <aside className="card stack">
            <div className="stack tight"><b>{L(`${left} kart kaldı`, `${left} cards left`)}</b><Progress value={(reviewed / (reviewed + left)) * 100} label={L('İlerleme', 'Progress')} /></div>
            <dl className="figures two"><div><dt>{L('Tekrar edilen', 'Reviewed')}</dt><dd>{reviewed}</dd></div><div><dt>{L('Toplam kart', 'All cards')}</dt><dd>{total}</dd></div></dl>
            <ul className="keys key-list"><li><kbd>{L('Boşluk', 'Space')}</kbd> {L('anlamı göster', 'show meaning')}</li><li><kbd>1</kbd>–<kbd>4</kbd> {L('puanla', 'rate')}</li><li><kbd>L</kbd> {L('dinle', 'listen')}</li></ul>
          </aside>
        </div>
      )}
    </>
  );
}
