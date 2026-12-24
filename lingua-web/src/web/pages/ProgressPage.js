// Desktop progress: figures and charts, weak spots, daily coaching and past reports. Everything comes from recorded practice.
import React, { useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useNav } from '../../context/NavigationContext';
import { getCategoryLabelTr } from '../../config/placementConfig';
import { computeAiSkillProfile } from '../../features/progress/utils/progressMetrics';
import { speakWord } from '../../services/speech';
import { ColumnChart, ScoreChart } from '../charts';
import { Button, Dialog, Empty, Icon, Link, PageHead, Progress, Section, Tabs, Words, cx, useKeys, useText } from '../ui';

const DAY = 86400000;
const BANDS = [{ from: 0, name: 'A1' }, { from: 36, name: 'A2' }, { from: 54, name: 'B1' }, { from: 72, name: 'B2' }, { from: 87, name: 'C1' }, { from: 100, name: 'C2' }];
const SPOKEN = ['scenario', 'freetalk', 'mentor'];
const REAL_SCORES = ['scenario', 'freetalk'];
const KINDS = {
  scenario: ['chatbubbles-outline', 'Senaryo', 'Scenario'], freetalk: ['mic-outline', 'Serbest konuşma', 'Free talk'], mentor: ['school-outline', 'Mentor', 'Mentor'],
  quiz: ['help-circle-outline', 'Kelime testi', 'Word quiz'], gapfill: ['create-outline', 'Boşluk doldurma', 'Gap-fill'], match: ['git-compare-outline', 'Eşleştirme', 'Matching'],
  sentence: ['text-outline', 'Cümle kurma', 'Sentence building'], mix: ['shuffle-outline', 'Karışık', 'Mixed'],
};
const dayKey = (d) => new Date(d).toLocaleDateString('sv');
/** Older entries carry their time only in the id. */
const timeOf = (r) => Date.parse(r.createdAt) || Number(String(r.id || '').match(/\d{13}/)?.[0]) || 0;

const Listen = ({ text }) => { const { L } = useText(); return <Button kind="ghost" size="sm" icon="volume-high-outline" aria-label={L('Dinle', 'Listen')} title={L('Dinle', 'Listen')} onClick={() => speakWord(text, 'en')} />; };
const Locked = ({ title, text }) => {
  const { L } = useText();
  return <div className="card"><Empty icon="lock-closed-outline" title={title} text={text}><Link to="Pro" className="btn btn-secondary">{L('Pro’ya bak', 'See Pro')}</Link></Empty></div>;
};
const Fix = ({ item, onWord, children }) => {
  const { L } = useText();
  return (
    <div className="fix-row">
      <div className="grow stack tight">
        <p><small>{item.example ? L('Örnek cümle', 'Example') : L('Senin cümlen', 'Your sentence')}</small><Words text={item.original} onWord={onWord} /></p>
        <p className="strong"><small>{L('Doğrusu', 'Better')}</small><Words text={item.corrected} onWord={onWord} /></p>
        {item.explanation && <p className="muted small">{item.explanation}</p>}
        {children}
      </div>
      <Listen text={item.corrected} />
    </div>
  );
};

function Overview({ p, reports }) {
  const { isPro, knownWords, streak, streakCompletedToday, wrongWordsCount, masteredWords, savedWords } = useAuth();
  const { t, tr, L, locale } = useText();
  const { profile, placementState, telemetry } = p;
  const [log, setLog] = useState(false);
  const day = (d, o) => new Date(d).toLocaleDateString(locale, o);

  const days = useMemo(() => {
    const list = Array.from({ length: 30 }, (_, i) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - 29 + i); return { key: dayKey(d), label: day(d, { day: 'numeric', month: 'long', weekday: 'long' }), short: day(d, { day: 'numeric', month: 'short' }), values: [0, 0] }; });
    const byKey = new Map(list.map((d) => [d.key, d]));
    reports.forEach((r) => { const at = timeOf(r); const d = at && byKey.get(dayKey(at)); if (d) d.values[SPOKEN.includes(r.activityType) ? 1 : 0] += 1; });
    return list;
  }, [reports, locale]);
  const total = days.reduce((n, d) => n + d.values[0] + d.values[1], 0);
  const active = days.filter((d) => d.values[0] + d.values[1]).length;

  // The score after each recorded activity, last one of each day. A new level test starts a new line.
  const points = useMemo(() => {
    const since = Date.parse(placementState?.completedAt) || 0;
    const perDay = new Map();
    [...(telemetry.scoreHistory || [])].reverse().filter((ev) => Date.parse(ev.at) >= since).forEach((ev) => {
      const value = computeAiSkillProfile({ performanceAdjustment: ev.nextAdjustment, placementCefr: placementState?.cefr || null, skillBaseline: placementState?.skillBaseline || null }).composite;
      perDay.set(dayKey(ev.at), { label: day(ev.at, { day: 'numeric', month: 'long' }), short: day(ev.at, { day: 'numeric', month: 'short' }), value, note: BANDS.filter((b) => b.from <= value).at(-1).name });
    });
    return [...perDay.values()];
  }, [telemetry.scoreHistory, placementState, locale]);

  const known = placementState?.completed || (isPro && reports.length > 0);
  const level = isPro ? (known ? profile.cefr : null) : placementState?.cefr;
  const skills = [[L('Kelime', 'Vocabulary'), profile.vocabScore], [L('Dil bilgisi', 'Grammar'), profile.grammarScore], [L('Akıcılık', 'Fluency'), profile.fluencyScore], [L('Telaffuz', 'Pronunciation'), profile.pronunciationScore]];
  const Stat = ({ icon, label, value, unit, children }) => <article className="card stat"><Icon name={icon} size={20} /><h2>{label}</h2><b>{value}{unit && <small> {unit}</small>}</b><p>{children}</p></article>;

  return (
    <>
      <div className="grid g4 four">
        <Stat icon="ribbon-outline" label={L('Seviye', 'Level')} value={level || '-'}>{level ? (isPro ? L(`Genel puan ${profile.composite}/100`, `Overall score ${profile.composite}/100`) : L('Seviye testinin sonucu', 'From your level test')) : t('levelNotDetermined')}</Stat>
        <Stat icon="book-outline" label={L('Bilinen kelime', 'Words learned')} value={knownWords || 0}>{masteredWords?.length ? <Link to="Profile" params={{ section: 'kelimeler' }} className="text-link">{L('Kelimeleri gör', 'See the words')}</Link> : L(`${savedWords?.length || 0} kelime kaydettin`, `${savedWords?.length || 0} words saved`)}</Stat>
        <Stat icon="flame-outline" label={L('Seri', 'Streak')} value={streak || 0} unit={t('daysUnit')}>{streakCompletedToday ? L('Bugün tamam', 'Done for today') : L('Bugün henüz çalışmadın', 'No practice yet today')}</Stat>
        <Stat icon="alert-circle-outline" label={L('Yanlış kelime', 'Missed words')} value={wrongWordsCount || 0}><Link to="Progress" params={{ section: 'zayif' }} className="text-link">{L('Eksiklerini gör', 'See weak spots')}</Link></Stat>
      </div>

      <section className="card chart-card">
        <div className="section-head"><div><h2>{L('Son 30 gün', 'Last 30 days')}</h2><p>{total ? L(`${active} günde ${total} çalışma`, `${total} sessions on ${active} days`) : L('Tamamladığın her çalışma burada görünür.', 'Every session you finish appears here.')}</p></div></div>
        {total ? <ColumnChart days={days} label={L('Son 30 günde günlük çalışma sayısı', 'Sessions per day in the last 30 days')} series={[{ name: L('Kelime ve test', 'Words and quizzes'), color: 'var(--c1)' }, { name: L('Konuşma ve yazma', 'Speaking and writing'), color: 'var(--c2)' }]} />
          : <Empty icon="bar-chart-outline" title={L('Son 30 günde kayıtlı çalışma yok', 'No sessions in the last 30 days')}><Link to="WordQuiz" className="btn btn-primary">{L('Kelime testine başla', 'Start a word quiz')}</Link></Empty>}
      </section>

      <div className="split below">
        <section className="card chart-card">
          <div className="section-head"><div><h2>{L('Puanının değişimi', 'How your score changed')}</h2><p>{L('Her günün son puanı', 'Last score of each day')}</p></div>{isPro && telemetry.scoreHistory?.length > 0 && <Button size="sm" onClick={() => setLog(true)}>{L('Puan geçmişi', 'Score history')}</Button>}</div>
          {!isPro ? <Empty icon="lock-closed-outline" title={L('Puan takibi Pro’da', 'Score tracking is part of Pro')} text={L('Her çalışmadan sonra puanının ve seviyenin nasıl değiştiğini gösterir.', 'Shows how your score and level move after each session.')}><Link to="Pro" className="btn btn-secondary">{L('Pro’ya bak', 'See Pro')}</Link></Empty>
            : points.length > 1 ? <ScoreChart points={points} bands={BANDS} color="var(--c1)" label={L('Güne göre puan', 'Score by day')} />
              : <Empty icon="trending-up-outline" title={L('Grafik için iki farklı gün gerekiyor', 'The chart needs two different days')} text={L('Farklı günlerde çalıştıkça puanının değişimi burada çizilir.', 'Practise on another day to see your score change here.')} />}
        </section>
        <section className="card stack level-side">
          <h2>{L('Seviye testi', 'Level test')}</h2>
          <p className="muted">{placementState?.completed ? L(`Son sonucun: ${placementState.cefr}`, `Last result: ${placementState.cefr}`) + (placementState.completedAt ? `, ${day(placementState.completedAt, { day: 'numeric', month: 'long', year: 'numeric' })}` : '') : L('Kelime, dil bilgisi, okuma, dinleme, yazma ve konuşma alanlarında seviyeni ölç.', 'Measure vocabulary, grammar, reading, listening, writing and speaking.')}</p>
          {isPro && known && <ul className="meters">{skills.map(([name, value]) => <li key={name}><span>{name}</span><Progress value={value} label={name} /><b className="num">{value}</b></li>)}</ul>}
          {(isPro || !placementState?.completed) && <Button kind={placementState?.completed ? 'secondary' : 'primary'} onClick={p.onPlacement}>{placementState?.completed ? L('Testi tekrar çöz', 'Take the test again') : L('Seviyeni ölç', 'Test your level')}</Button>}
          {isPro && profile.cefr !== 'C1' && <Button onClick={p.onLevelUp}>{t('levelUpExamBtn')} ({profile.cefr} → {profile.nextCefr})</Button>}
        </section>
      </div>

      <Dialog open={log} onClose={() => setLog(false)} title={L('Puan geçmişi', 'Score history')} width={680}>
        <p className="gap-below">{L('A1 0–35, A2 36–53, B1 54–71, B2 72–86, C1 87–100', 'A1 0–35, A2 36–53, B1 54–71, B2 72–86, C1 87–100')}</p>
        <ul className="rows">{(telemetry.scoreHistory || []).map((ev) => <li key={ev.id}><div className="grow"><b>{ev.reason}</b><p className="muted small">{new Date(ev.at).toLocaleString(locale, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</p></div><span className={cx('tag', ev.delta >= 0 ? 'ok' : 'bad')}>{ev.delta > 0 ? '+' : ''}{Math.round(ev.delta * 100) / 100}</span></li>)}</ul>
      </Dialog>
    </>
  );
}

function WeakSpots({ p }) {
  const { isPro } = useAuth();
  const { t, tr, L } = useText();
  const [all, setAll] = useState(false);
  const { telemetry, wrongWords, weakAnalysis } = p;
  const mistakes = (telemetry.scenarioMistakes || []).filter((m) => m?.original && m?.corrected && !['reading', 'listening'].includes(m.skill));
  const topics = weakAnalysis?.allCategories || [];
  const name = (c) => (tr ? getCategoryLabelTr(c) : String(c).replace(/_/g, ' '));
  return (
    <>
      <Section title={L(`Yanlış yaptığın kelimeler (${wrongWords.length})`, `Words you missed (${wrongWords.length})`)} text={L('Test ve eşleştirmelerde kaçırdıkların. Öğrendiğini listeden çıkar.', 'From quizzes and matching. Remove a word once you know it.')} action={wrongWords.length > 0 && <Link to="WordQuiz" className="btn btn-secondary btn-sm">{L('Teste git', 'Go to quiz')}</Link>}>
        {wrongWords.length === 0 ? <div className="card"><Empty icon="checkmark-circle-outline" title={L('Yanlış kelimen yok', 'No missed words')} text={L('Testte kaçırdığın kelimeler burada toplanır.', 'Words you miss in quizzes collect here.')}><Link to="WordQuiz" className="btn btn-primary">{L('Kelime testine başla', 'Start a word quiz')}</Link></Empty></div> : (
          <>
            <div className="grid g3">{(all ? wrongWords : wrongWords.slice(0, 12)).map((w) => (
              <article key={w.key || w.word} className="card missed"><div className="grow"><div className="row"><h3>{w.word}</h3>{w.cefr && <span className="tag">{w.cefr}</span>}{Number(w.count) > 1 && <span className="tag bad">{L(`${w.count} kez`, `${w.count} times`)}</span>}</div><p className="muted">{w.meaning}</p></div>
                <Listen text={w.enWord || w.word} /><Button kind="ghost" size="sm" icon="checkmark" aria-label={L(`${w.word}: öğrendim`, `${w.word}: learned`)} title={L('Öğrendim, çıkar', 'I know it, remove')} onClick={() => p.removeWrongWord?.(w.key || w.word)} /></article>
            ))}</div>
            {wrongWords.length > 12 && <div className="more"><Button onClick={() => setAll(!all)}>{all ? L('Daha az göster', 'Show fewer') : L(`Tümünü göster (${wrongWords.length})`, `Show all (${wrongWords.length})`)}</Button></div>}
          </>
        )}
      </Section>
      <Section title={L('Konulara göre hata', 'Mistakes by topic')}>
        {topics.length ? <div className="card"><ul className="meters wide">{topics.slice(0, 8).map((c) => { const cat = c.category || c.key || c.cat; return <li key={cat}><span>{name(cat)}</span><Progress value={c.errorRate} label={name(cat)} /><b className="num">%{c.errorRate}</b></li>; })}</ul></div>
          : <div className="card"><Empty icon="analytics-outline" title={L('Konu analizi için yeterli kayıt yok', 'Not enough records for topics yet')} text={L('Seviye testini çözdüğünde hangi konularda hata yaptığın burada görünür.', 'Take the level test to see which topics cost you points.')}>{(isPro || !p.placementState?.completed) && <Button onClick={p.onPlacement}>{L('Seviyeni ölç', 'Test your level')}</Button>}</Empty></div>}
      </Section>
      <Section title={L('Düzeltilen cümlelerin', 'Your corrected sentences')}>
        {!isPro ? <Locked title={L('Cümle düzeltmeleri Pro’da', 'Sentence corrections are part of Pro')} text={L('Senaryo ve sohbetlerde kurduğun cümlelerin düzeltilmiş hâli.', 'The corrected version of what you wrote and said in practice.')} />
          : mistakes.length === 0 ? <div className="card"><Empty icon="checkmark-done-outline" title={L('Düzeltilen cümle yok', 'No corrected sentences')} text={t('dailyNoMistakesYet')} /></div>
            : <div className="grid g2">{mistakes.slice(0, 12).map((m, i) => <article key={i} className="card"><Fix item={m} onWord={p.onWord}><span className="tag fit">{m.category ? name(m.category) : m.scenarioTitle || m.source || L('Cümle yapısı', 'Sentence structure')}</span></Fix></article>)}</div>}
      </Section>
    </>
  );
}

function Coach({ p }) {
  const { isPro } = useAuth();
  const { t, L } = useText();
  const { profile, drills, drillIdx, drillPicked, pack } = p;
  const q = drills[drillIdx] || drills[0];
  const pick = (opt) => { if (opt && !drillPicked) p.onDrillPick(opt, opt === q.correct); };
  const next = () => p.onDrillGo((drillIdx + 1) % drills.length);
  useKeys(isPro && q ? { 1: () => pick(q.options[0]), 2: () => pick(q.options[1]), 3: () => pick(q.options[2]), 4: () => pick(q.options[3]), Enter: () => { if (drillPicked) next(); } } : {});
  if (!isPro) return <Locked title={L('Günlük koç Pro’da', 'The daily coach is part of Pro')} text={L('Test, senaryo ve mentor çalışmalarındaki hatalarına göre her gün yenilenen sorular ve sesli pratik.', 'Questions and voice practice that change every day, based on mistakes in your tests, scenarios and mentor chats.')} />;
  const last = drillIdx + 1 >= drills.length;
  const Pack = ({ title, head, note, text }) => <article className="card stack tight"><div className="row"><h3 className="grow">{title}</h3><Listen text={text} /></div><p className="strong">{head}</p>{note && <p className="muted">{note}</p>}<p><Words text={text} onWord={p.onWord} /></p></article>;
  return (
    <>
      <div className="split">
        <section className="card study">
          <div className="row"><h2 className="grow">{t('dailyDrillsBtn')}</h2><span className="muted num">{drillIdx + 1}/{drills.length}, {L('doğru', 'correct')}: {p.drillCorrectCount}</span></div>
          <Tabs label={L('Beceri', 'Skill')} value={p.drillCategory} onChange={p.onDrillCategory} items={[{ id: 'all', label: L('Tümü', 'All') }, { id: 'grammar', label: L('Dil bilgisi', 'Grammar') }, { id: 'vocab', label: L('Kelime', 'Vocabulary') }, { id: 'speaking', label: L('Konuşma', 'Speaking') }]} />
          {q && <>
            <p className="question"><Words text={q.prompt} onWord={p.onWord} /></p>
            <div className="answers one">{(q.options || []).map((opt, i) => <button key={opt} type="button" className={cx('answer', drillPicked && opt === q.correct && 'right', drillPicked === opt && opt !== q.correct && 'wrong')} aria-disabled={Boolean(drillPicked)} onClick={() => pick(opt)}><kbd>{i + 1}</kbd><span>{opt}</span></button>)}</div>
            {drillPicked && <div className={cx('note', drillPicked === q.correct ? 'ok' : 'warn')} role="status"><p>{q.explanation}</p></div>}
            <div className="row study-foot"><span className="keys grow"><kbd>1</kbd>–<kbd>{q.options.length}</kbd> {L('seç', 'choose')}, <kbd>Enter</kbd> {L('sonraki', 'next')}</span><Button kind="primary" disabled={!drillPicked} onClick={next}>{last ? L('Baştan başla', 'Start again') : L('Sonraki soru', 'Next question')}</Button></div>
          </>}
        </section>
        <aside className="stack">
          <section className="card stack tight"><h2>{profile.cefr} → {profile.nextCefr}</h2><p className="muted">{t('dailyCoachSub')}</p><Button busy={p.loadingDynamicAi} icon="refresh" onClick={p.onRefresh}>{L('Yeni sorular hazırla', 'Prepare new questions')}</Button></section>
          <section className="card stack tight"><h2>{t('dailyVoiceBtn')}</h2><p className="muted">{L('Son hatalarına göre hazırlanan bir konuşma.', 'A conversation built around your recent mistakes.')}</p><Button kind="primary" icon="mic-outline" onClick={p.onVoice}>{L('Konuşmaya başla', 'Start talking')}</Button></section>
        </aside>
      </div>
      <Section title={t('sentenceUpgraderBtn')} text={L(`Yazdığın cümleyi ${profile.nextCefr} seviyesine taşır.`, `Rewrites your sentence at ${profile.nextCefr} level.`)}>
        <form className="card row upgrade" onSubmit={(e) => { e.preventDefault(); p.onUpgrade(); }}><input className="input" aria-label={L('Cümlen', 'Your sentence')} placeholder={L('İngilizce bir cümle yaz', 'Write a sentence in English')} value={p.customPhraseInput} onChange={(e) => p.setCustomPhraseInput(e.target.value)} /><Button type="submit" kind="primary" busy={p.loadingCustomAi} disabled={!p.customPhraseInput.trim()}>{L('Yükselt', 'Upgrade')}</Button></form>
        {p.customAiError && <p className="note bad below-top" role="alert">{L('Cümle şu an yükseltilemedi. Biraz sonra tekrar dene.', 'Could not rewrite the sentence. Try again shortly.')}</p>}
        <div className="grid g2 below-top">{p.rephraseItems.map((r, i) => <article key={i} className="card"><Fix item={{ example: r.example, original: r.userSaid, corrected: r.nativeUpgrade, explanation: r.why }} onWord={p.onWord}>{r.keyPoint && <span className="muted small"><b>{r.keyPoint}</b></span>}</Fix></article>)}</div>
      </Section>
      <Section title={L('Günün kalıpları', 'Expressions of the day')} action={<Button size="sm" icon="shuffle" busy={p.powerPackBusy} onClick={p.onNextPack}>{L('Yeni paket', 'New set')}</Button>}>
        <div className="grid g3">
          <Pack title={L('Doğal kalıp', 'Natural expression')} head={pack.idiom} note={pack.idiomTr} text={pack.idiomEx} />
          <Pack title={L('Üst seviye kelime', 'Stronger word')} head={`${pack.basicWord} → ${pack.powerWord}`} note={pack.powerWordTr} text={pack.powerWordEx} />
          <Pack title={L('Dil bilgisi', 'Grammar')} head={pack.grammarTitle} note={pack.grammarTip} text={pack.grammarEx} />
        </div>
        <form className="card stack tight below-top" onSubmit={(e) => { e.preventDefault(); p.onPowerTry(); }}>
          <label className="field"><span>{L(`"${pack.powerWord}" veya "${pack.idiom}" ile bir cümle kur`, `Write a sentence with "${pack.powerWord}" or "${pack.idiom}"`)}</span><div className="row"><input className="input" value={p.powerTryInput} onChange={(e) => p.setPowerTryInput(e.target.value)} /><Button type="submit" busy={p.powerTryBusy} disabled={!p.powerTryInput.trim()}>{L('Kontrol et', 'Check')}</Button></div></label>
          {p.powerTryFeedback && <div className={cx('note', p.powerTryFeedback.ok ? 'ok' : 'warn')} role="status"><div>{!p.powerTryFeedback.ok && <p className="strong">{p.powerTryFeedback.corrected}</p>}<p>{p.powerTryFeedback.explanation}</p></div></div>}
        </form>
      </Section>
    </>
  );
}

function Report({ r, p }) {
  const { L, locale } = useText();
  const words = ['quiz', 'gapfill', 'match', 'mix'].includes(r.activityType);
  const at = timeOf(r);
  const scores = REAL_SCORES.includes(r.activityType) ? [[L('Akıcılık', 'Fluency'), r.fluencyScore], [L('Dil bilgisi', 'Grammar'), r.grammarScore], [L('İfade', 'Phrasing'), r.idiomScore], [L('Üslup', 'Tone'), r.toneScore]].filter(([, v]) => Number(v) > 0) : [];
  return (
    <article className="card stack report-detail">
      <header><h2>{r.scenarioTitle}</h2><p className="muted">{[at && new Date(at).toLocaleString(locale, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }), r.tasksDone].filter(Boolean).join(', ')}</p></header>
      {scores.length > 0 && <ul className="meters">{scores.map(([name, v]) => <li key={name}><span>{name}</span><Progress value={v} label={name} /><b className="num">{v}</b></li>)}</ul>}
      {r.aiCoachNote && <p>{r.aiCoachNote}</p>}
      <div><h3>{words ? L('Kaçırdığın kelimeler', 'Words you missed') : L('Düzeltmeler', 'Corrections')} ({(r.mistakes || []).length})</h3>
        {!(r.mistakes || []).length && <p className="muted">{L('Bu çalışmada kayıtlı hata yok.', 'No mistakes were recorded in this session.')}</p>}
        <ul className="rows">{(r.mistakes || []).map((m, i) => {
          if (words) { const w = m.word || m.corrected || m.correctAnswer || ''; return <li key={i}><div className="grow"><b>{w}</b><p className="muted small">{m.meaning || m.corrected || m.correctAnswer}{(m.userAnswer || m.original) && L(`, senin cevabın: ${m.userAnswer || m.original}`, `, your answer: ${m.userAnswer || m.original}`)}</p></div><Listen text={w} /></li>; }
          const key = `${r.id}_${i}`, on = p.shadowingIdx === key, busy = p.shadowingBusyKey === key, heard = p.shadowingScoredMap[key], err = p.shadowingErrorMap[key];
          return <li key={i}><Fix item={m} onWord={p.onWord}>
            <div className="row"><Button size="sm" kind={on ? 'danger' : 'secondary'} icon={on ? 'stop' : 'mic-outline'} busy={busy} onClick={() => p.onShadow(key, m.corrected)}>{on ? L('Bitir', 'Finish') : heard ? L('Tekrar söyle', 'Say it again') : L('Sesli söyle', 'Say it out loud')}</Button>{heard && <span className="tag ok">{L(`Telaffuz ${heard.score}/100`, `Pronunciation ${heard.score}/100`)}</span>}</div>
            {heard && <p className="small">{L('Duyulan', 'Heard')}: {heard.transcript}<br /><span className="muted">{heard.feedback}</span></p>}{err && <p className="small bad-text" role="alert">{err}</p>}
          </Fix></li>;
        })}</ul>
      </div>
      {r.transcript?.length > 0 && <details><summary>{L(`Konuşma dökümü (${r.transcript.length})`, `Transcript (${r.transcript.length})`)}</summary><ul className="transcript">{r.transcript.map((l, i) => <li key={i}><b>{['You', 'Sen'].includes(l.sender) ? L('Sen', 'You') : l.sender}</b><Words text={l.text} onWord={p.onWord} /></li>)}</ul></details>}
    </article>
  );
}

function Reports({ p, reports }) {
  const { isPro } = useAuth();
  const { t, tr, L, locale } = useText();
  const [kind, setKind] = useState('all');
  const [range, setRange] = useState(0);
  const [shown, setShown] = useState(20);
  const [picked, setPicked] = useState(null);
  const groups = { all: null, scenario: ['scenario'], freetalk: ['freetalk'], words: ['quiz', 'gapfill', 'match', 'mix', 'sentence'], mentor: ['mentor'] };
  const list = reports.filter((r) => (!groups[kind] || groups[kind].includes(r.activityType)) && (!range || Date.now() - timeOf(r) < range * DAY));
  const current = list.find((r) => r.id === picked) || list[0];
  if (!reports.length) return <div className="card"><Empty icon="folder-open-outline" title={L('Henüz raporun yok', 'No reports yet')} text={L('Bir senaryo, mentor sohbeti veya kelime testi bitirdiğinde raporu burada açılır.', 'Finish a scenario, a mentor chat or a word quiz to see its report here.')}><Link to="VideoCall" className="btn btn-primary">{L('Senaryo seç', 'Choose a scenario')}</Link></Empty></div>;
  return (
    <>
      <div className="toolbar gap-below">
        <select className="input" aria-label={L('Tarih', 'Date')} value={range} onChange={(e) => setRange(Number(e.target.value))}><option value={0}>{L('Tüm tarihler', 'Any date')}</option><option value={7}>{L('Son 7 gün', 'Last 7 days')}</option><option value={30}>{L('Son 30 gün', 'Last 30 days')}</option></select>
        <Tabs label={L('Tür', 'Type')} value={kind} onChange={setKind} items={[{ id: 'all', label: t('filterAll') }, { id: 'scenario', label: t('filterScenarios') }, { id: 'freetalk', label: L('Serbest konuşma', 'Free talk') }, { id: 'words', label: L('Kelime ve test', 'Words and quizzes') }, { id: 'mentor', label: t('filterMentor') }]} />
      </div>
      {!list.length ? <div className="card"><Empty icon="filter-outline" title={L('Bu seçime uyan rapor yok', 'No reports match')}><Button onClick={() => { setKind('all'); setRange(0); }}>{L('Filtreleri temizle', 'Clear filters')}</Button></Empty></div> : (
        <div className="reports">
          <div><ul className="card report-list">{list.slice(0, shown).map((r) => {
            const [icon, trName, enName] = KINDS[r.activityType] || ['document-text-outline', 'Çalışma', 'Session'], at = timeOf(r);
            return <li key={r.id}><button type="button" className={current.id === r.id ? 'on' : ''} aria-pressed={current.id === r.id} onClick={() => setPicked(r.id)}><span className="tile"><Icon name={icon} size={18} /></span><span className="grow"><b>{r.scenarioTitle}</b><small>{tr ? trName : enName}{r.tasksDone ? `, ${r.tasksDone}` : ''}</small></span><time>{at ? new Date(at).toLocaleDateString(locale, { day: 'numeric', month: 'short' }) : r.dateLabel}</time></button></li>;
          })}</ul>{list.length > shown && <div className="more"><Button onClick={() => setShown(shown + 20)}>{t('loadMoreReports')} ({list.length - shown})</Button></div>}</div>
          {isPro ? <Report key={current.id} r={current} p={p} /> : <Locked title={L('Ayrıntılı rapor Pro’da', 'Detailed reports are part of Pro')} text={L(`${current.scenarioTitle}: puanlar, düzeltmeler ve konuşma dökümü.`, `${current.scenarioTitle}: scores, corrections and transcript.`)} />}
        </div>
      )}
    </>
  );
}

export default function ProgressPage(p) {
  const { screenParams: params } = useNav();
  const { L } = useText();
  const tabs = [[undefined, L('Genel bakış', 'Overview')], ['zayif', L('Eksiklerim', 'Weak spots')], ['kocluk', L('Günlük koç', 'Daily coach')], ['raporlar', L('Raporlar', 'Reports')]];
  const section = tabs.some(([id]) => id === params?.section) ? params.section : undefined;
  const reports = useMemo(() => [...(p.telemetry.reportArchive || [])].sort((a, b) => timeOf(b) - timeOf(a)), [p.telemetry.reportArchive]);
  return (
    <>
      <PageHead title={L('Gelişim', 'Progress')} text={L('Çalışmalarından çıkan sonuçlar ve üzerinde durman gereken yerler.', 'What your practice shows, and what to work on next.')} />
      <nav className="subnav" aria-label={L('Gelişim', 'Progress')}>{tabs.map(([id, name]) => <Link key={name} to="Progress" params={id ? { section: id } : {}} className={section === id ? 'on' : ''} aria-current={section === id ? 'page' : undefined}>{name}</Link>)}</nav>
      {!section && <Overview p={p} reports={reports} />}
      {section === 'zayif' && <div className="first-flat"><WeakSpots p={p} /></div>}
      {section === 'kocluk' && <Coach p={p} />}
      {section === 'raporlar' && <Reports p={p} reports={reports} />}
    </>
  );
}
