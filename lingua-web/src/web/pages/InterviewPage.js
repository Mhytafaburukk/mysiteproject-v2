// Technical interview practice in English: choose a topic, answer in writing, get an evaluation.
import React from 'react';
import { INTERVIEW_MODES } from '../../data/mockInterviews';
import Talk, { TalkNotes } from '../talk';
import { Button, Dialog, Icon, Link, PageHead, Words, useText } from '../ui';

const ICONS = { 'mode-1': 'eye-outline', 'mode-2': 'git-network-outline', 'mode-3': 'server-outline', 'mode-4': 'people-outline', 'mode-5': 'briefcase-outline' };
const TITLES = {
  'mode-1': ['Bilgisayarlı görü ve uç cihazlar', 'YOLO, TensorRT, gecikme ölçümü ve Jetson/ONNX üzerinde çalışan modeller.'],
  'mode-2': ['Üretken yapay zekâ ve ajanlar', 'RAG, vektör arama, ses akışı ve çoklu ajan sistemleri.'],
  'mode-3': ['Sistem tasarımı ve MLOps', 'Özellik depoları, model izleme, CI/CD ve yüksek trafik.'],
  'mode-4': ['Davranışsal sorular, STAR yöntemi', 'Anlaşmazlık çözme, sıkışık takvim ve uzaktan iletişim.'],
  'mode-5': ['Uçtan uca mülakat', 'Canlı kod, sistem tasarımı, davranışsal sorular ve hata ayıklama.'],
};

export default function InterviewPage(p) {
  const { L } = useText();
  const name = (m) => L(TITLES[m.id][0], m.title.replace(/^Mode \d: /, ''));
  if (!p.mode) {
    return (
      <>
        <PageHead back={<Link to="VideoCall" className="crumb"><Icon name="arrow-back" size={15} />{L('Senaryolar', 'Scenarios')}</Link>} title={L('İngilizce teknik mülakat', 'Technical interview in English')} text={L('Bir konu seç. Sorular İngilizce gelir, yanıtlarını İngilizce yazarsın; sonunda değerlendirme alırsın.', 'Choose a topic. You answer in English and get an evaluation at the end.')} />
        <div className="grid g3">{INTERVIEW_MODES.map((m) => <button key={m.id} type="button" className="card tutor" onClick={() => p.onStart(m)}><span className="tile"><Icon name={ICONS[m.id]} size={20} /></span><div><h3>{name(m)}</h3><p>{L(TITLES[m.id][1], m.description)}</p></div></button>)}</div>
      </>
    );
  }
  const answers = p.messages.filter((m) => m.mine).length;
  return (
    <>
      <Talk
        back={{ to: 'MockInterview', onClick: p.onQuit }} icon={ICONS[p.mode.id]} title={name(p.mode)} status={p.busy ? L('Mülakatçı yazıyor…', 'The interviewer is typing…') : L('Teknik mülakatçı', 'Technical interviewer')} isPro={p.isPro} serious={p.serious} lang="en"
        actions={!p.support && <Button disabled={!answers || p.busy} title={answers ? undefined : L('Önce en az bir soruyu yanıtla', 'Answer at least one question first')} onClick={p.onFinish}>{L('Bitir ve değerlendir', 'Finish and evaluate')}</Button>}
        messages={p.messages} thinking={p.busy} onWord={p.onWord} onTranslate={p.onTranslate}
        note={(p.support || p.error) && (p.support || p.onRetry ? <div className="chat-notes"><TalkNotes support={p.support} failed={p.error && { text: p.error, label: L('Tekrar dene', 'Try again'), onRetry: p.onRetry }} /></div> : <div className="chat-notes"><div className="note bad" role="alert"><Icon name="alert-circle-outline" /><span className="grow">{p.error}</span><button type="button" className="text-link" onClick={p.onKey}>{L('Seçenekler', 'Options')}</button></div></div>)}
        composer={{ value: p.text, onChange: p.onText, onSend: p.onSend, busy: p.busy, placeholder: L('Yanıtını İngilizce yaz', 'Write your answer in English') }}
      >
        <div className="card stack tight"><h2>{L('Bu mülakat', 'This interview')}</h2><p className="muted small">{L(TITLES[p.mode.id][1], p.mode.description)}</p><dl className="figures two"><div><dt>{L('Yanıtın', 'Your answers')}</dt><dd>{answers}</dd></div><div><dt>{L('Soru', 'Questions')}</dt><dd>{p.messages.length - answers}</dd></div></dl></div>
        <div className="card stack tight"><h2>{L('İyi bir yanıt için', 'For a good answer')}</h2><ul className="checks">{[L('Önce durumu ve hedefi bir cümleyle anlat.', 'Start with the situation and the goal in one sentence.'), L('Kararını ve vazgeçtiğin seçeneği söyle.', 'Name your decision and the option you gave up.'), L('Ölçülebilir bir sonuçla bitir.', 'End with a measurable result.')].map((x) => <li key={x}><Icon name="checkmark" size={16} />{x}</li>)}</ul></div>
      </Talk>
      <Dialog open={Boolean(p.debrief)} onClose={p.onQuit} title={L('Mülakat değerlendirmesi', 'Interview evaluation')} width={720} footer={<Button kind="primary" onClick={p.onQuit}>{L('Tamam', 'Done')}</Button>}><div className="stack debrief"><Words text={String(p.debrief || '').replace(/^#+\s*(.*)$/gm, '**$1**').replace(/^[-*] /gm, '• ')} onWord={p.onWord} /></div></Dialog>
    </>
  );
}
