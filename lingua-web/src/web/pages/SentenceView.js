// Desktop "write a sentence with this word" exercise.
import React from 'react';
import { speakWord } from '../../services/speech';
import { Button, Icon, Words, useText } from '../ui';

export default function SentenceView({ cefr, word, meaning, input, setInput, busy, result, check, next, onWord }) {
  const { L } = useText();
  return (
    <div className="split">
      <section className="card study">
        <span className="tag accent">{cefr}</span>
        <div className="row prompt-row"><h2 className="prompt">{word}</h2><Button kind="ghost" icon="volume-high-outline" aria-label={L('Dinle', 'Listen')} title={L('Dinle', 'Listen')} onClick={() => speakWord(word, 'auto')} /></div>
        <p className="muted">{meaning}</p>
        <label className="field"><span>{L('Bu kelimeyle bir cümle yaz', 'Write a sentence with this word')}</span>
          <textarea className="input" rows={4} value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); check(); } }} />
        </label>
        <div className="row"><Button kind="primary" busy={busy} disabled={!input.trim()} onClick={check}>{L('AI ile kontrol et', 'Check with AI')}</Button><Button onClick={next}>{L('Sonraki kelime', 'Next word')}</Button><span className="keys end"><kbd>Enter</kbd> {L('kontrol et', 'check')}</span></div>
      </section>
      <aside className="card stack" aria-live="polite">
        <h2>{L('Değerlendirme', 'Feedback')}</h2>
        {!result ? <p className="muted">{L('Cümleni gönderdiğinde puanın ve daha doğal bir söyleyiş burada görünür.', 'Your score and a more natural phrasing appear here.')}</p> : (
          <>
            <div className="row"><b className="score num">{result.score}<small>/100</small></b><span className={`tag ${result.isCorrect ? 'ok' : 'warn'}`}>{result.isCorrect ? L('Doğal ve doğru', 'Natural and correct') : L('Geliştirilebilir', 'Can be improved')}</span></div>
            {result.feedback && <p>{result.feedback}</p>}
            {result.betterVersion && <div className="note ok"><div className="grow"><b className="small">{L('Daha doğal söyleyiş', 'More natural phrasing')}</b><p><Words text={result.betterVersion} onWord={onWord} /></p></div><Button size="sm" kind="ghost" icon="volume-high-outline" aria-label={L('Dinle', 'Listen')} onClick={() => speakWord(result.betterVersion, 'auto')} /></div>}
          </>
        )}
      </aside>
    </div>
  );
}
