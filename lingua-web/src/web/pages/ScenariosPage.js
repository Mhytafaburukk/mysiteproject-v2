// Desktop scenario overview: tutors and free practice on top, then a filterable grid.
import React, { useState } from 'react';
import { useNav } from '../../context/NavigationContext';
import { SCENARIOS } from '../../data/scenarios';
import { TrialNote } from '../talk';
import { Button, Dialog, Icon, Link, PageHead, Section, Tabs, useText } from '../ui';
import { ScenarioCard } from './PanelPage';

export function ScenarioForm({ role, setting, goal, onRole, onSetting, onGoal, busy, error, onCreate, isPro }) {
  const { L } = useText();
  const { navigate } = useNav();
  const examples = [
    [L('Ev sahibi', 'Landlord'), L('Ev gösterimi', 'Apartment viewing'), L('Kira ve depozitoyu konuş', 'Discuss rent and deposit')],
    [L('İK uzmanı', 'Recruiter'), L('Görüntülü iş görüşmesi', 'Video job interview'), L('Kendini tanıt, maaş beklentini anlat', 'Introduce yourself and state your salary expectation')],
    [L('Seyahat danışmanı', 'Travel agent'), L('Seyahat acentesi', 'Travel agency'), L('Uygun bir tatil bul, fiyatta pazarlık yap', 'Find a holiday and negotiate the price')],
  ];
  const field = (label, value, onChange, placeholder, area) => (
    <label className="field"><span>{label}</span>{area ? <textarea className="input" required value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} /> : <input className="input" required value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />}</label>
  );
  return (
    <>
      <PageHead back={<Link to="VideoCall" className="crumb"><Icon name="arrow-back" size={15} />{L('Senaryolar', 'Scenarios')}</Link>} title={L('Kendi senaryonu oluştur', 'Create your own scenario')} text={L('Karşındaki kişiyi, yeri ve hedefini yaz. Karakter ve görevler buna göre hazırlanır.', 'Describe the person, the place and your goal. The character and tasks are prepared from that.')} />
      <div className="split">
        <form className="card stack" onSubmit={(e) => { e.preventDefault(); if (!busy) onCreate(); }}>
          {!isPro && <div className="note warn"><Icon name="diamond" /><span>{L('Kendi senaryonu oluşturmak bir Pro özelliği.', 'Creating scenarios is a Pro feature.')} <Link to="Pro" className="text-link">{L('Pro’yu incele', 'About Pro')}</Link></span></div>}
          <fieldset className="plain stack" disabled={!isPro || busy}>
            {field(L('Karşındaki kişi', 'The other person'), role, onRole, L('ör. ev sahibi', 'e.g. landlord'))}
            {field(L('Konuşmanın yeri', 'The place'), setting, onSetting, L('ör. ev gösterimi', 'e.g. apartment viewing'))}
            {field(L('Hedefin', 'Your goal'), goal, onGoal, L('ör. kirayı ve depozitoyu konuşmak', 'e.g. discuss rent and deposit'), true)}
            {error && <div className="note bad" role="alert"><Icon name="alert-circle-outline" /><span>{error}</span></div>}
            <Button type="submit" kind="primary" size="lg" busy={busy} className="fit">{busy ? L('Senaryo hazırlanıyor…', 'Preparing the scenario…') : error ? L('Tekrar dene', 'Try again') : L('Oluştur ve başla', 'Create and start')}</Button>
          </fieldset>
        </form>
        <aside className="card stack">
          <h2>{L('Örnekler', 'Examples')}</h2>
          <div className="stack tight">{examples.map(([a, b, c]) => <button key={a} type="button" className="option" disabled={!isPro || busy} onClick={() => { onRole(a); onSetting(b); onGoal(c); }}><span><b>{a}</b><small className="muted">{b}. {c}</small></span></button>)}</div>
        </aside>
      </div>
    </>
  );
}

export default function ScenariosPage({ saved, onDelete, trial, hasKey, isPro, onKey }) {
  const { t, L } = useText();
  const { navigate } = useNav();
  const [level, setLevel] = useState('all');
  const [removing, setRemoving] = useState(null);
  const all = SCENARIOS.filter((s) => !s.isFreeTalk);
  const shown = all.filter((s) => level === 'all' || s.levelCategory === level);
  return (
    <>
      <PageHead title={L('Senaryolar', 'Scenarios')} text={L('Gerçek durumları bir karakterle yazarak veya konuşarak canlandır.', 'Act out real situations with a character, in writing or out loud.')}>
        {!isPro && <Button icon="key-outline" onClick={() => onKey(true)}>{hasKey ? L('API anahtarın kayıtlı', 'API key saved') : L('API anahtarı ekle', 'Add API key')}</Button>}
      </PageHead>
      {trial && <TrialNote {...trial} />}
      <div className="grid g3">
        <Link to="Mentor" className="card tutor"><span className="tile"><Icon name="school-outline" size={20} /></span><div><h3>{t('mentorChatCardTitle')}</h3><p>{L('Yazışarak pratik yap, soru sor, cümlelerini düzelttir.', 'Practise in writing, ask questions and get corrections.')}</p></div></Link>
        <Link to="VideoCall" params={{ scenarioId: 'free_talk' }} className="card tutor"><span className="tile"><Icon name="mic-outline" size={20} /></span><div><h3>{t('freeTalkTitle')}</h3><p>{L('Alex ile dilediğin dilde ve seviyede konuş.', 'Talk with Alex in the language and level you choose.')}</p></div></Link>
        <Link to="MockInterview" className="card tutor"><span className="tile"><Icon name="briefcase-outline" size={20} /></span><div><h3>{L('İngilizce teknik mülakat', 'Technical interview in English')}</h3><p>{L('Yazılım ve yapay zekâ pozisyonları için mülakat provası yap.', 'Rehearse interviews for software and machine learning jobs.')}</p></div></Link>
      </div>
      <Section title={L('Kendi senaryoların', 'Your own scenarios')} action={saved.length > 0 && <Button icon="add" onClick={() => navigate('VideoCall', { scenarioId: 'yeni' })}>{L('Yeni senaryo', 'New scenario')}</Button>}>
        {saved.length === 0 ? (
          <div className="card row"><span className="tile"><Icon name="create-outline" size={20} /></span><div className="grow"><h3>{L('Henüz kendi senaryon yok', 'You have no scenarios of your own yet')}</h3><p className="muted small">{L('Karşındaki kişiyi, yeri ve hedefi sen belirle.', 'Choose the person, the place and the goal.')}</p></div><Button icon="add" onClick={() => navigate('VideoCall', { scenarioId: 'yeni' })}>{L('Senaryo oluştur', 'Create a scenario')}</Button></div>
        ) : (
          <div className="grid g3">{saved.map((s) => (
            <article key={s.id} className="card own hover">
              <Link to="VideoCall" params={{ scenarioId: s.id }} className="cover"><h3>{String(s.title).replace(/^Custom:\s*/i, '')}</h3></Link>
              <p className="muted small">{s.setting}</p><p className="small clamp">{s.goalSummary || s.tasks?.[0]?.description}</p>
              <Button kind="ghost" size="sm" icon="trash-outline" aria-label={L('Senaryoyu sil', 'Delete scenario')} title={L('Senaryoyu sil', 'Delete scenario')} onClick={() => setRemoving(s)} />
            </article>
          ))}</div>
        )}
      </Section>
      <Section title={L('Hazır senaryolar', 'Ready-made scenarios')} action={<Tabs label={L('Seviye', 'Level')} value={level} onChange={setLevel} items={[{ id: 'all', label: L('Tümü', 'All'), count: all.length }, { id: 'basic', label: L('A2–B1', 'A2–B1') }, { id: 'advanced', label: L('B2–C1', 'B2–C1') }]} />}>
        <div className="grid g4">{shown.map((s) => <ScenarioCard key={s.id} scenario={s} />)}</div>
      </Section>
      <Dialog open={Boolean(removing)} onClose={() => setRemoving(null)} width={440} title={L('Senaryo silinsin mi?', 'Delete this scenario?')} footer={<><Button onClick={() => setRemoving(null)}>{t('cancelBtn')}</Button><Button kind="danger" data-autofocus onClick={() => { onDelete(removing.id); setRemoving(null); }}>{L('Sil', 'Delete')}</Button></>}>
        <p>{L('Bu senaryo listenden kalıcı olarak kaldırılır.', 'It will be removed from your list for good.')}</p>
      </Dialog>
    </>
  );
}
