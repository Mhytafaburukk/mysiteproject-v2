// Desktop home: where the learner stands, what to do next, tutors, scenarios and partners.
import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useNav } from '../../context/NavigationContext';
import { SCENARIOS } from '../../data/scenarios';
import { getUserAvatar } from '../../utils/avatar';
import { Avatar, Button, Empty, Icon, Link, PageHead, Photo, ProTag, Section, useText } from '../ui';

const mascot = require('../../../assets/mascot_hero.png');

export const ScenarioCard = ({ scenario }) => (
  <Link to="VideoCall" params={{ scenarioId: scenario.id }} className="card photo-card">
    <Photo src={scenario.avatar} />
    <div>
      <span className="tag accent">{scenario.level}</span>
      <h3>{scenario.title}</h3>
      <p>{scenario.setting}</p>
    </div>
  </Link>
);

export default function PanelPage({ dueCount, needsPlacement, onPlacement, partners, loadingPartners, onReloadPartners, onLanguages }) {
  const { user, isPro, userCefrDisplay, userCefr, nextCefr, knownWords, savedWords, streak, streakCompletedToday } = useAuth();
  const { nativeLang, learningLang } = useLanguage();
  const { navigate } = useNav();
  const { t, L } = useText();
  const [all, setAll] = useState(false);

  const next = dueCount > 0
    ? { title: L(`${dueCount} kelime tekrar bekliyor`, `${dueCount} words are due for review`), text: L('Unutmadan önce kısa bir tekrar yap.', 'A short review now keeps them in memory.'), cta: L('Tekrara başla', 'Start review'), to: 'DailyReview' }
    : !streakCompletedToday
      ? { title: L('Bugünün alıştırması seni bekliyor', 'Your practice for today is ready'), text: streak > 0 ? t('streakReminderSubWithCount').replace('{streak}', streak) : t('streakReminderSubNew'), cta: t('streakReminderCta'), to: 'WordQuiz' }
      : { title: L('Bugünkü çalışman tamam', 'You are done for today'), text: L('Devam etmek istersen yeni kelimelere göz at.', 'Want more? Take a look at new words.'), cta: t('exploreWords').replace(' →', ''), to: 'WordList' };

  const scenarios = SCENARIOS.filter((s) => !s.isFreeTalk)
    .sort((a, b) => b.level.includes(userCefr) - a.level.includes(userCefr)).slice(0, 4);
  const isProUser = (u) => Boolean(u?.isPro || u?.isPremium || u?.subscriptionTier === 'pro');
  const people = [...partners].sort((a, b) => isProUser(b) - isProUser(a));
  const shown = all ? people : people.slice(0, 6);

  return (
    <>
      <PageHead title={`${t('hello')}, ${user?.username}`} />
      <div className="hero">
        <section className="card resume" aria-label={L('Çalışmaya devam', 'Continue')}>
          <div><h2>{next.title}</h2><p>{next.text}</p></div>
          <div className="row">
            <Button kind="primary" size="lg" onClick={() => navigate(next.to)}>{next.cta}</Button>
            {next.to !== 'WordList' && <Button kind="ghost" size="lg" onClick={() => navigate('WordList')}>{L('Kelimelere git', 'Browse words')}</Button>}
          </div>
          <img src={mascot?.uri || mascot} alt="" />
        </section>
        <section className="card level">
          <div className="row"><h2>{L('İlerlemen', 'Your progress')}</h2><Link to="Progress" className="text-link end">{L('Ayrıntılar', 'Details')}</Link></div>
          <div className="row">
            <span className="tile"><Icon name="ribbon-outline" size={20} /></span>
            <div><b>{userCefrDisplay || userCefr}</b><p className="muted small">{L(`Sıradaki seviye: ${nextCefr}`, `Next level: ${nextCefr}`)}</p></div>
            {needsPlacement && <Button size="sm" className="end" onClick={onPlacement}>{L('Seviyeni ölç', 'Test your level')}</Button>}
          </div>
          <dl>
            <div><dt>{L('Bilinen kelime', 'Words learned')}</dt><dd className="num">{knownWords || 0}</dd></div>
            <div><dt>{t('streak')}</dt><dd className="num">{streak || 0} <small className="muted small">{t('daysUnit')}</small></dd></div>
            <div><dt>{L('Kaydedilen', 'Saved')}</dt><dd className="num">{savedWords?.length || 0}</dd></div>
          </dl>
        </section>
      </div>

      <Section title={L('AI eğitmenler', 'AI tutors')}>
        <div className="grid g3">
          <Link to="Mentor" className="card tutor"><span className="tile"><Icon name="school-outline" size={20} /></span><div><h3>{nativeLang === 'en' ? 'Turkish Mentor' : 'English Mentor'}</h3><p>{L('Yazışarak pratik yap, soru sor, cümlelerini düzelttir.', 'Practise in writing, ask questions and get your sentences corrected.')}</p></div></Link>
          <Link to="VideoCall" params={{ scenarioId: 'free_talk' }} className="card tutor"><span className="tile"><Icon name="mic-outline" size={20} /></span><div><h3>{t('freeTalkTitle')}</h3><p>{L('Alex ile istediğin konuda sesli konuş.', 'Talk out loud with Alex about anything you like.')}</p></div></Link>
          <Link to="VideoCall" params={{ scenarioId: 'yeni' }} className="card tutor"><span className="tile"><Icon name="create-outline" size={20} /></span><div><h3>{L('Kendi senaryon', 'Your own scenario')}</h3><p>{L('Kişiyi, yeri ve hedefi sen belirle.', 'Choose the person, the place and the goal.')}</p></div></Link>
        </div>
      </Section>

      <Section title={L('Senaryolar', 'Scenarios')} action={<Link to="VideoCall" className="text-link">{L('Tüm senaryolar', 'All scenarios')}</Link>}>
        <div className="grid g4 four">{scenarios.map((s) => <ScenarioCard key={s.id} scenario={s} />)}</div>
      </Section>

      <Section
        title={t('langPartners')} text={t('nativeSpeakersOf').replace('{lang}', t(`langName_${learningLang}`))}
        action={<div className="row"><Button size="sm" icon="swap-horizontal" onClick={onLanguages}>{t(`langName_${nativeLang}`)} → {t(`langName_${learningLang}`)}</Button><Button size="sm" kind="ghost" icon="refresh" aria-label={L('Yenile', 'Refresh')} title={L('Yenile', 'Refresh')} onClick={onReloadPartners} /></div>}
      >
        {loadingPartners ? <div className="loading"><span className="spinner" /></div> : people.length === 0 ? (
          <div className="card"><Empty icon="people-outline" title={L('Henüz eşleşen kimse yok', 'No matches yet')} text={t('noMatchedUsers')}><Button onClick={onLanguages}>{t('changeLanguage')}</Button></Empty></div>
        ) : (
          <>
            <div className="grid g3">
              {shown.map((u) => (
                <article key={u.username} className="card partner">
                  <Avatar src={getUserAvatar(u)} size={52} online={Boolean(u.isOnline && Date.now() - Number(u.lastActiveAt || 0) < 90000)} />
                  <div className="grow">
                    <div className="row"><h3><Link to="OtherProfile" params={{ targetUsername: u.username }}>{u.username}</Link></h3>{isProUser(u) && <ProTag />}</div>
                    <p className="small">{t(`langName_${u.nativeLang}`)} → {t(`langName_${u.learningLang}`)}</p>
                    {u.bio?.trim() && <p>{u.bio}</p>}
                  </div>
                  <Button size="sm" icon="chatbubble-ellipses-outline" aria-label={`${t('sendMessage')}: ${u.username}`} title={t('sendMessage')} onClick={() => navigate('DirectMessage', { partner: u.username })} />
                </article>
              ))}
            </div>
            {people.length > 6 && <div className="more"><Button onClick={() => setAll(!all)}>{all ? L('Daha az göster', 'Show fewer') : L(`Tümünü göster (${people.length})`, `Show all (${people.length})`)}</Button></div>}
          </>
        )}
      </Section>
    </>
  );
}
