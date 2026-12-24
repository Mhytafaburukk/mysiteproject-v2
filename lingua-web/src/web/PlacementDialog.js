// Level test on desktop: one wide window, answers with the mouse or the keys 1-5 and Enter.
import React, { useEffect, useRef } from 'react';
import { Button, Dialog, Empty, Icon, Progress, Words, cx, useText } from './ui';

const SECTIONS = { grammarVocab: ['Dil bilgisi ve kelime', 'Grammar and vocabulary'], reading: ['Okuma', 'Reading'], listening: ['Dinleme', 'Listening'], writing: ['Yazma', 'Writing'], speaking: ['Konuşma', 'Speaking'] };

export default function PlacementDialog({ open, onClose, target, stage, stageNo, progress, question, writing, speaking, result, onRefresh, refreshing, onWord }) {
  const { tr, L } = useText();
  const name = (key) => (SECTIONS[key] ? SECTIONS[key][tr ? 0 : 1] : key);
  const q = question;
  const options = q ? [...q.options, q.unknown] : [];
  const keys = useRef(null);
  keys.current = (e) => {
    if (!open || !q || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    if (![...document.querySelectorAll('[aria-modal=true]')].at(-1)?.classList.contains('placement')) return; // a word window lies on top
    const opt = options[Number(e.key) - 1];
    if (opt && q.picked == null) { e.preventDefault(); q.onPick(opt); }
    if (e.key === 'Enter' && q.picked != null && !e.target.closest?.('button')) { e.preventDefault(); q.onNext(); }
  };
  useEffect(() => {
    const on = (e) => keys.current(e);
    document.addEventListener('keydown', on);
    return () => document.removeEventListener('keydown', on);
  }, []);
  const title = target?.to ? L(`Seviye atlama sınavı: ${target.from} → ${target.to}`, `Level-up exam: ${target.from} → ${target.to}`) : L('Seviye testi', 'Level test');
  const right = q && q.picked === q.correct;
  return (
    <Dialog
      open={open} onClose={onClose} title={title} width={820} className="placement"
      footer={stage === 'result' ? <Button kind="primary" onClick={onClose}>{L('Bitti', 'Done')}</Button>
        : q ? <><span className="keys grow"><kbd>1</kbd>–<kbd>{options.length}</kbd> {L('seç', 'choose')}, <kbd>Enter</kbd> {L('sonraki', 'next')}</span><Button icon="refresh" busy={refreshing} disabled={q.picked != null} onClick={onRefresh}>{L('Soruyu değiştir', 'Change question')}</Button><Button kind="primary" disabled={q.picked == null} onClick={q.onNext}>{q.last ? L('Sonraki bölüm', 'Next section') : L('Sonraki soru', 'Next question')}</Button></>
          : stage === 'writing' && writing ? <><Button kind="ghost" disabled={writing.busy} onClick={writing.onSkip}>{L('Bu bölümü atla', 'Skip this section')}</Button><Button kind="primary" busy={writing.busy} disabled={!writing.text.trim()} onClick={writing.onSubmit}>{L('Gönder', 'Submit')}</Button></>
            : speaking ? <>{!speaking.result && <Button kind="ghost" disabled={speaking.busy || speaking.recording} onClick={speaking.onSkip}>{L('Bu bölümü atla', 'Skip this section')}</Button>}{speaking.result ? <Button kind="primary" onClick={speaking.onNext}>{L('Sonucu gör', 'See the result')}</Button> : <Button kind={speaking.recording ? 'danger' : 'primary'} icon={speaking.recording ? 'stop' : 'mic'} busy={speaking.busy} onClick={speaking.recording ? speaking.onStop : speaking.onStart}>{speaking.recording ? L('Kaydı bitir', 'Finish recording') : L('Kaydı başlat', 'Start recording')}</Button>}</> : null}
    >
      {stage !== 'result' && <div className="stack tight gap-below"><div className="row"><span className="grow strong">{L(`Bölüm ${stageNo}/5: ${name(stage)}`, `Section ${stageNo}/5: ${name(stage)}`)}</span><span className="muted small">{L('Yaklaşık 10-12 dakika', 'About 10-12 minutes')}</span></div><Progress value={progress} label={L('İlerleme', 'Progress')} /></div>}
      {q && (
        <div className={cx('exam', q.passage && 'with-passage')}>
          {q.passage && <article className="passage"><h3>{q.passageTitle}</h3><p><Words text={q.passage} onWord={onWord} /></p></article>}
          <div className="stack">
            <span className="muted small">{q.label}</span>
            {q.audio && <Button icon="volume-high-outline" className="fit" disabled={q.audio.played && q.audio.replayed} onClick={q.audio.onPlay}>{!q.audio.played ? L('Kaydı dinle', 'Play the recording') : q.audio.replayed ? L('Dinleme hakkın bitti', 'No plays left') : L('Bir kez daha dinle', 'Play once more')}</Button>}
            <p className="question"><Words text={q.text} onWord={onWord} /></p>
            <div className="answers one">{options.map((opt, i) => { const skip = opt === q.unknown; return <button key={`${opt}${i}`} type="button" className={cx('answer', skip && 'skip', q.picked != null && opt === q.correct && 'right', q.picked === opt && opt !== q.correct && 'wrong')} aria-disabled={q.picked != null} onClick={() => { if (q.picked == null) q.onPick(opt); }}><kbd>{i + 1}</kbd><span>{skip ? L('Bilmiyorum', 'I don’t know') : opt}</span></button>; })}</div>
            {q.picked != null && <div className={cx('note', right ? 'ok' : 'warn')} role="status"><div><p className="strong">{right ? L('Doğru', 'Correct') : L(`Doğru cevap: ${q.correct}`, `Correct answer: ${q.correct}`)}</p>{q.explanation && <p>{q.explanation}</p>}</div></div>}
          </div>
        </div>
      )}
      {stage === 'writing' && writing && <label className="stack tight"><h3>{writing.title}</h3><span>{tr ? writing.promptTr : writing.promptEn}</span><textarea className="input" rows={7} data-autofocus placeholder={writing.placeholder} value={writing.text} onChange={(e) => writing.onText(e.target.value)} /></label>}
      {stage === 'speaking' && speaking && (
        <div className="stack">
          <h3>{speaking.title}</h3><p className="muted">{speaking.instruction}</p><blockquote>{speaking.text}</blockquote>
          {speaking.recording && <p className="row"><i className="rec" />{L('Kaydediliyor', 'Recording')}</p>}
          {speaking.error && <p className="note bad" role="alert">{speaking.error}</p>}
          {speaking.result && <div className="note ok" role="status"><div><p>{speaking.result.transcript}</p><p className="muted small">{L('Akıcılık', 'Fluency')} {speaking.result.fluencyScore}/100, {L('telaffuz', 'pronunciation')} {speaking.result.pronunciationScore}/100</p></div></div>}
        </div>
      )}
      {stage === 'result' && result && (
        <div className="stack">
          <div className="report"><div className="stack center tight"><b className="big-level">{result.cefr}</b><p className="strong">{result.title}</p><p className="muted small">{L(`Güven: %${result.confidenceScore}`, `Confidence: ${result.confidenceScore}%`)}{result.isPartialConfidence ? L(', atlanan bölüm var', ', some sections skipped') : ''}</p></div>
            <ul className="meters">{Object.entries(result.sectionScores || {}).map(([key, v]) => <li key={key}><span>{name(key)}</span>{v === null ? <><span className="muted">{L('Atlandı', 'Skipped')}</span><b /></> : <><Progress value={v} label={name(key)} /><b className="num">{v}</b></>}</li>)}</ul></div>
          {result.sectionGapNote && <p className="note"><Icon name="information-circle-outline" />{result.sectionGapNote}</p>}
          <dl className="figures two"><div><dt>{L('En güçlü alan', 'Strongest area')}</dt><dd>{result.strongArea?.label}</dd></div><div><dt>{L('Geliştirilecek alan', 'Area to improve')}</dt><dd>{result.weakArea?.label}</dd></div></dl>
          {result.mistakes?.length > 0 && <div><h3>{L(`Yanlış yaptığın sorular (${result.mistakes.length})`, `Questions you missed (${result.mistakes.length})`)}</h3><ul className="rows">{result.mistakes.map((m, i) => <li key={i}><div><p className="strong">{m.original}</p>{m.userAnswer && <p className="small bad-text">{L('Senin cevabın', 'Your answer')}: {m.userAnswer}</p>}<p className="small ok-text">{L('Doğrusu', 'Correct')}: {m.corrected}</p>{m.explanation && <p className="muted small">{m.explanation}</p>}</div></li>)}</ul></div>}
        </div>
      )}
      {!q && !writing && !speaking && stage !== 'result' && <Empty icon="hourglass-outline" title={L('Sorular hazırlanıyor', 'Preparing questions')} />}
    </Dialog>
  );
}
