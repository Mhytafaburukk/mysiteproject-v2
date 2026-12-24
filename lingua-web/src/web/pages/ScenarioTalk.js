// Inside a scenario or a free talk: chat plus goals, hints and settings. Ends with a report.
import React from 'react';
import LinguaMascot from '../../components/LinguaMascot';
import { FREE_TALK_HELPERS, CEFR_LEVELS } from '../../features/videocall/utils/voiceConstants';
import Talk, { Recording, TalkNotes, TrialNote } from '../talk';
import { Button, Dialog, Icon, Link, Photo, Progress, cx, useText } from '../ui';

const clean = (title) => String(title || '').replace(/^Custom:\s*/i, '');

function Report({ p }) {
  const { t, L } = useText();
  const s = p.scores;
  const pro = p.isPro;
  const spoken = s.turnsCount > 0;
  const fixes = pro ? p.mistakes : p.mistakes.slice(0, 1);
  return (
    <Dialog
      open={p.reportOpen} onClose={p.onReportClose} title={t('reportCardTitle')} width={820}
      footer={<>{p.done && <Button onClick={p.onContinue}>{t('continueChatBtn')}</Button>}<Button icon="refresh" onClick={p.onRestart}>{t('practiceAgainBtn')}</Button><Button kind="primary" data-autofocus onClick={p.onLeave}>{L('Senaryolara dön', 'Back to scenarios')}</Button></>}
    >
      <div className="report">
        <div className="stack center tight"><LinguaMascot variant={spoken && s.fluencyScore >= 20 ? 'random' : 'crying'} entrance="dropIn" size={150} proAura={pro && spoken} /><h3>{clean(p.scenario.title)}</h3>{!spoken && <p className="muted small">{L('Bu görüşmede hiç cümle göndermedin.', 'You did not send any sentences this time.')}</p>}</div>
        <div className="stack">
          <dl className="figures"><div><dt>{L('Gönderdiğin cümle', 'Your turns')}</dt><dd>{s.turnsCount}</dd></div><div><dt>{p.scenario.isFreeTalk ? L('Kelime', 'Words') : t('completedTasksStat')}</dt><dd>{p.scenario.isFreeTalk ? s.totalWords : `${p.doneIds.length}/${p.tasks.length}`}</dd></div><div><dt>{t('correctionsStat')}</dt><dd>{p.mistakes.length}</dd></div></dl>
          {spoken && (pro ? (
            <ul className="meters">{[['fluencyLabel', s.fluencyScore], ['grammarLabel', s.grammarScore], ['idiomRichnessLabel', s.idiomScore], ['naturalToneLabel', s.toneScore]].map(([k, v]) => <li key={k}><span>{t(k)}</span><Progress value={v} label={t(k)} /><b className="num">%{v}</b></li>)}</ul>
          ) : <div className="note"><Icon name="lock-closed-outline" /><span>{L('Akıcılık, dil bilgisi, ifade ve üslup puanları ile tüm düzeltmeler Pro’da.', 'Fluency, grammar, idiom and tone scores and all corrections are part of Pro.')} <Link to="Pro" className="text-link">{L('Pro’yu incele', 'About Pro')}</Link></span></div>)}
          {fixes.length > 0 ? <div><h3>{L('Düzeltmeler', 'Corrections')}</h3><ul className="rows">{fixes.map((m, i) => <li key={i}><div className="grow"><p className="bad-text">{m.original}</p><p className="ok-text">{m.corrected}</p>{m.explanation && <p className="muted small">{m.explanation}</p>}</div></li>)}</ul></div>
            : spoken && <div className="note ok"><Icon name="checkmark-circle" />{L('Cümlelerinde düzeltilecek bir şey bulunmadı.', 'No corrections were needed.')}</div>}
        </div>
      </div>
    </Dialog>
  );
}

export default function ScenarioTalk(p) {
  const { t, L } = useText();
  const sc = p.scenario;
  const next = p.tasks.find((x) => !p.doneIds.includes(x.id));
  const helpers = sc.isFreeTalk ? FREE_TALK_HELPERS[p.lang]?.[p.level] || [] : [];
  const name = sc.role.split('(')[0].trim();
  const status = p.speaking ? t('speakingNowAi') : p.transcribing ? t('aiListeningEvalText') : name;
  const finished = p.done && !p.continued && !p.serious;
  const suggestion = (text) => <button key={text} type="button" className="option" onClick={() => p.onText(text)}><span>{text}</span></button>;
  return (
    <>
      <Talk
        back={{ to: 'VideoCall' }} avatar={sc.avatar} title={sc.isFreeTalk ? t('freeTalkTitle') : clean(sc.title)} status={status} isPro={p.isPro} serious={p.serious} lang={sc.isFreeTalk ? p.lang : p.targetLang}
        actions={<><Button kind="ghost" icon={p.muted ? 'volume-mute-outline' : 'volume-high-outline'} aria-pressed={p.muted} aria-label={L('Sesli yanıt', 'Spoken replies')} title={p.muted ? L('Sesi aç', 'Unmute') : L('Sesi kapat', 'Mute')} onClick={p.onMute} /><Button onClick={p.onEnd}>{L('Bitir', 'Finish')}</Button></>}
        messages={p.messages} thinking={p.thinking || p.transcribing} onWord={p.onWord} onTranslate={p.onTranslate}
        note={<div className="chat-notes"><TalkNotes failed={p.failed} support={p.support} quiet={p.quiet} />{p.trial && <TrialNote compact {...p.trial} />}{p.micNote && <div className="note" role="status"><Icon name="information-circle-outline" />{p.micNote}</div>}</div>}
        instead={finished ? <div className="composer"><div className="note ok grow"><Icon name="checkmark-circle" />{t('allScenarioTasksDone')}</div><Button onClick={p.onContinue}>{t('continueChatBtn')}</Button><Button kind="primary" onClick={p.onReport}>{t('viewReportCardBtn')}</Button></div>
          : p.recording ? <Recording seconds={p.seconds} onCancel={p.onRecordCancel} onSend={p.onRecordSend} /> : null}
        composer={{
          value: p.text, onChange: p.onText, onSend: p.onSend, busy: p.thinking || p.transcribing, placeholder: L('Yanıtını yaz veya mikrofona konuş', 'Type your answer or speak'),
          after: <Button kind="primary" icon="mic" disabled={p.speaking || p.thinking || p.transcribing} aria-label={L('Konuş', 'Speak')} title={p.speaking ? t('speakingNowAi') : L('Konuş', 'Speak')} onClick={p.onRecord} />,
        }}
      >
        <div className="card scene"><Photo src={sc.avatar} /><div><div className="row wrap-row tight">{!sc.isFreeTalk && <span className="tag accent">{sc.level === 'CUSTOM' ? L('Kendi senaryon', 'Your scenario') : sc.level}</span>}<span className="tag">{name}</span></div><p className="small">{sc.isFreeTalk ? L('Günün, hobilerin, filmler, seyahat… İstediğin konudan başla.', 'Your day, hobbies, films, travel… Start with anything you like.') : sc.problem || sc.goalSummary || sc.setting}</p>{!sc.isFreeTalk && <p className="muted small">{sc.setting}</p>}</div></div>
        {sc.isFreeTalk ? (
          <>
            <div className="card stack">
              <label className="field"><span>{t('freeTalkLangTitle')}</span><select className="input" value={p.lang} onChange={(e) => p.onLang(e.target.value)}>{p.languages.map((l) => <option key={l.code} value={l.code}>{t(`langName_${l.code}`)}</option>)}</select><small>{L('Dili değiştirince konuşma baştan başlar.', 'Changing the language restarts the conversation.')}</small></label>
              <label className="field"><span>{L('Seviye', 'Level')}</span><select className="input" value={p.level} onChange={(e) => p.onLevel(e.target.value)}>{CEFR_LEVELS.map((l) => <option key={l}>{l}</option>)}</select></label>
            </div>
            {helpers.length > 0 && <div className="card stack tight"><h2>{L('Söze başlamak için', 'To get started')}</h2>{helpers.map(suggestion)}</div>}
          </>
        ) : !p.serious && (
          <div className="card stack">
            <div className="row"><h2>{L('Görevler', 'Goals')}</h2><b className="end num">{p.doneIds.length}/{p.tasks.length}</b></div>
            <Progress value={(p.doneIds.length / Math.max(1, p.tasks.length)) * 100} label={L('Görevler', 'Goals')} />
            <ol className="goals">{p.tasks.map((task, i) => {
              const ok = p.doneIds.includes(task.id);
              const now = task === next;
              return (
                <li key={task.id} className={cx(ok && 'ok', now && 'now')} aria-current={now ? 'step' : undefined}>
                  <i>{ok ? <Icon name="checkmark" size={14} /> : i + 1}</i>
                  <div className="grow"><p>{task.description}</p>{now && task.hints?.length > 0 && <details><summary>{L('Örnek cümleler', 'Example sentences')}</summary><div className="stack tight">{task.hints.map(suggestion)}</div></details>}</div>
                </li>
              );
            })}</ol>
          </div>
        )}
      </Talk>
      <Report p={p} />
    </>
  );
}
