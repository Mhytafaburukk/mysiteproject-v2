// First visit on desktop: what Lingua is on the left, the two language questions on the right.
import React, { useLayoutEffect } from 'react';
import { useFullPage } from '../../hooks/useWebLayout';
import { Button, Icon, Progress, cx, useText, useThemeVars } from '../ui';

const mascot = require('../../../assets/mascot_hero.png');
const logo = require('../../../assets/icon.png');

export default function OnboardingPage({ step, onStep, languages, nativeLang, learningLang, onNative, onLearning, consent, consentError, onConsent, onFinish }) {
  const { t, L } = useText();
  useThemeVars();
  useFullPage();
  useLayoutEffect(() => {
    document.documentElement.classList.add('site');
    document.title = 'Lingua';
    return () => document.documentElement.classList.remove('site');
  }, []);
  const native = step === 1;
  const services = [['book-outline', 1], ['mic-outline', 2], ['people-outline', 3]];
  return (
    <div className="site-root welcome">
      <header className="navbar"><div className="navbar-in"><span className="brand"><img src={logo?.uri || logo} alt="" /><span>Lingua</span></span></div></header>
      <main className="welcome-in">
        <section>
          <h1>{t('onbHeroLine1')} {t('onbHeroAccent')}</h1>
          <p>{t('onbHeroSub')}</p>
          <ul>{services.map(([icon, n]) => <li key={n}><span className="tile"><Icon name={icon} size={20} /></span><div><h3>{t(`onbSvc${n}Title`)}</h3><p>{t(`onbSvc${n}Desc`)}</p></div></li>)}</ul>
        </section>
        {step === 0 ? (
          <section className="card stack center start"><img src={mascot?.uri || mascot} alt="" /><h2>{L('İki soruyla başla', 'Start with two questions')}</h2><p className="muted">{L('Ana dilini ve öğrenmek istediğin dili seç.', 'Choose your native language and the one you want to learn.')}</p><Button kind="primary" size="lg" onClick={() => onStep(1)}>{L('Başla', 'Get started')}</Button></section>
        ) : (
          <form className="card stack" onSubmit={(e) => { e.preventDefault(); if (native) onStep(2); else onFinish(); }}>
            <div className="row"><Button kind="ghost" size="sm" icon="arrow-back" aria-label={L('Geri', 'Back')} onClick={() => onStep(step - 1)} /><div className="grow"><Progress value={step * 50} label={L('Adım', 'Step')} /></div><span className="muted small">{step}/2</span></div>
            <div><h2>{native ? t('onbNativeTitle') : t('onbLearningTitle')}</h2><p className="muted">{native ? t('onbNativeSub') : t('langModalCommunityNote')}</p></div>
            <div className="choices"><div>{languages.filter((l) => native || l.code !== nativeLang).map((l) => { const on = (native ? nativeLang : learningLang) === l.code; return <button key={l.code} type="button" className={cx('option', on && 'on')} aria-pressed={on} onClick={() => (native ? onNative : onLearning)(l.code)}><b className="code">{l.flag}</b><span>{t(`langName_${l.code}`)}</span>{on && <Icon name="checkmark" />}</button>; })}</div></div>
            {!native && <div className="stack tight"><label className="row top small"><input type="checkbox" checked={consent} onChange={onConsent} /><span>{t('onbAiDataNotice')}</span></label><a className="text-link small fit" href="https://linguaweb.onrender.com/privacy" target="_blank" rel="noreferrer">{t('privacyPolicyBtn')}</a>{consentError && <p className="bad-text small" role="alert">{t('onbConsentRequired')}</p>}</div>}
            <Button type="submit" kind="primary" size="lg">{native ? L('Devam et', 'Continue') : L('Tamamla', 'Finish')}</Button>
          </form>
        )}
      </main>
    </div>
  );
}
