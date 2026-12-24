// Desktop frame: fixed navigation bar across the window, the page below it.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useNav } from '../context/NavigationContext';
import { useTheme } from '../context/ThemeContext';
import useInbox from '../hooks/useInbox';
import LanguageModal from '../components/LanguageModal';
import ProAuraBackground from '../components/ProAuraBackground';
import { getUserAvatar } from '../utils/avatar';
import { Avatar, Button, Dialog, Icon, Link, Menu, MenuItem, cx, useText, useThemeVars } from './ui';
import './site.css';

const mascot = require('../../assets/icon.png');

// The app's own tab names are kept for the other languages; these two read better in a menu bar.
const NAMES = {
  tr: { panel: 'Panel', tabWords: 'Kelimeler', tabChats: 'Sohbetler', tabScenarios: 'Senaryolar', progressTitle: 'Gelişim' },
  en: { panel: 'Dashboard', tabWords: 'Words', tabChats: 'Chats', tabScenarios: 'Scenarios', progressTitle: 'Progress' },
};
const useNavNames = () => {
  const { t, locale } = useText();
  return (key) => NAMES[locale]?.[key] || t(key);
};

const NAV = [
  { to: 'Dashboard', key: 'panel', on: ['Dashboard'] },
  { to: 'WordList', key: 'tabWords', on: ['WordList', 'WordQuiz', 'WordMatch', 'DailyReview'] },
  { to: 'Sohbetler', key: 'tabChats', on: ['Sohbetler', 'DirectMessage'] },
  { to: 'VideoCall', key: 'tabScenarios', on: ['VideoCall', 'Mentor', 'Chat', 'MockInterview'] },
  { to: 'Progress', key: 'progressTitle', on: ['Progress'] },
];

function Notifications() {
  const { t, L } = useText();
  const { unreadCount, streakCompletedToday } = useAuth();
  const { items, markSeen } = useInbox();
  const dot = unreadCount > 0 || !streakCompletedToday;
  return (
    <Menu label={t('notifications')} panelRole="dialog" className="notif" onOpen={markSeen} trigger={<><Icon name="notifications-outline" size={20} />{dot && <i className="dot" />}</>}>
      <h2>{t('notifications')}</h2>
      <div className="notif-list">
        {items.map((it) => (
          <article key={it.id}>
            <span className="tile"><Icon name={it.type === 'global' ? 'megaphone-outline' : 'notifications-outline'} /></span>
            <div><b>{it.title || L('Lingua duyurusu', 'Lingua announcement')}</b><p>{it.message}</p>{it.createdAt && <time>{new Date(it.createdAt).toLocaleDateString()}</time>}</div>
          </article>
        ))}
        {!streakCompletedToday && (
          <article>
            <span className="tile warn"><Icon name="flame-outline" /></span>
            <div><b>{t('streakNotifTitle')}</b><p>{t('streakNotifBody')}</p><Link to="WordQuiz" data-close className="text-link">{t('streakReminderCta')}</Link></div>
          </article>
        )}
        {items.length === 0 && streakCompletedToday && <p className="notif-empty">{L('Yeni bildirimin yok.', 'You have no new notifications.')}</p>}
      </div>
    </Menu>
  );
}

function Navbar({ onLanguages }) {
  const { user, isPro, logout } = useAuth();
  const { uiLangMode, altUiLang, toggleUiLangMode, nativeLang, learningLang } = useLanguage();
  const { themeMode, toggleThemeMode } = useTheme();
  const { currentScreen, resetTo, navigate } = useNav();
  const { t, L } = useText();
  const navName = useNavNames();
  const [leaving, setLeaving] = useState(false);
  const other = String(altUiLang || 'tr').toUpperCase();
  return (
    <nav className="navbar" aria-label={L('Ana menü', 'Main')}>
      <div className="navbar-in">
        <Link to="Dashboard" className="brand"><img src={mascot?.uri || mascot} alt="" /><span>Lingua</span></Link>
        <div className="nav-links">
          {NAV.map((n) => {
            const on = n.on.includes(currentScreen);
            return <Link key={n.to} to={n.to} className={on ? 'on' : ''} aria-current={on ? 'page' : undefined}>{navName(n.key)}</Link>;
          })}
        </div>
        <div className="nav-right">
          <Menu label={t('langPreferenceTitle')} className="lang" trigger={<><Icon name="globe-outline" size={18} /><b>{uiLangMode === 'en' ? 'EN' : other}</b><Icon name="chevron-down" size={13} /></>}>
            <p className="menu-title">{L('Site dili', 'Site language')}</p>
            {[['native', other], ['en', 'EN']].map(([mode, code]) => {
              const on = (uiLangMode === 'en') === (mode === 'en');
              return <button key={mode} type="button" role="menuitemradio" aria-checked={on} className="menu-item" onClick={() => { if (!on) toggleUiLangMode(); }}><span>{t(`langName_${code.toLowerCase()}`)}</span>{on && <Icon name="checkmark" size={16} />}</button>;
            })}
            <hr />
            <MenuItem icon="swap-horizontal" onClick={onLanguages}>{t(`langName_${nativeLang}`)} → {t(`langName_${learningLang}`)}</MenuItem>
          </Menu>
          <Link to="Pro" className={cx('pro-pill', currentScreen === 'Pro' && 'on')}><Icon name="diamond" size={14} />Pro</Link>
          <Notifications />
          <Menu label={L('Profil menüsü', 'Profile menu')} className="account" trigger={<><Avatar src={getUserAvatar(user)} size={34} /><Icon name="chevron-down" size={13} /></>}>
            <div className="menu-user"><Avatar src={getUserAvatar(user)} size={40} /><div><b>{user?.username}</b><small>{isPro ? 'Pro' : user?.email}</small></div></div>
            <hr />
            <MenuItem icon="person-outline" onClick={() => navigate('Profile')}>{t('profile')}</MenuItem>
            <MenuItem icon="settings-outline" onClick={() => navigate('Profile', { section: 'tercihler' })}>{L('Ayarlar', 'Settings')}</MenuItem>
            <MenuItem icon={themeMode === 'light' ? 'moon-outline' : 'sunny-outline'} onClick={toggleThemeMode}>{themeMode === 'light' ? L('Koyu görünüm', 'Dark mode') : L('Açık görünüm', 'Light mode')}</MenuItem>
            <hr />
            <MenuItem icon="log-out-outline" danger onClick={() => setLeaving(true)}>{t('logout')}</MenuItem>
          </Menu>
        </div>
      </div>
      <Dialog
        open={leaving} onClose={() => setLeaving(false)} title={t('logout')} width={420}
        footer={<><Button onClick={() => setLeaving(false)}>{t('cancelBtn')}</Button><Button kind="danger" data-autofocus onClick={async () => { await logout(); resetTo('Dashboard'); }}>{t('logout')}</Button></>}
      >
        <p>{L('Bu tarayıcıdaki oturumun kapatılacak.', 'You will be signed out in this browser.')}</p>
      </Dialog>
    </nav>
  );
}

export default function SiteShell({ children, fixed }) {
  const theme = useThemeVars();
  const { isPro } = useAuth();
  const { currentScreen, screenParams } = useNav();
  const { t } = useLanguage();
  const navName = useNavNames();
  const [languages, setLanguages] = useState(false);
  useLayoutEffect(() => {
    document.documentElement.classList.add('site');
    return () => document.documentElement.classList.remove('site');
  }, []);
  useEffect(() => {
    const name = screenParams?.partner || screenParams?.targetUsername || (currentScreen === 'Pro' ? 'Pro' : currentScreen === 'Profile' ? t('profile') : navName(NAV.find((n) => n.on.includes(currentScreen))?.key || 'panel'));
    document.title = `${name} · Lingua`;
  }, [currentScreen, screenParams, navName]);
  // A new page starts at its content, as after a normal page load, not on the link that was clicked.
  const shown = useRef(window.location.pathname);
  useEffect(() => {
    if (shown.current === window.location.pathname) return;
    shown.current = window.location.pathname;
    if (!document.activeElement?.closest('#page input, #page textarea, [aria-modal=true]')) document.getElementById('page')?.focus({ preventScroll: true });
  }, [currentScreen, screenParams]);
  return (
    <div className="site-root">
      <div className="site-bg"><ProAuraBackground active={isPro || Boolean(theme?.animated)} theme={theme} /></div>
      <Navbar onLanguages={() => setLanguages(true)} />
      <main id="page" className={fixed ? 'fixed' : ''} tabIndex={-1}><div className="wrap">{children}</div></main>
      <LanguageModal visible={languages} onClose={() => setLanguages(false)} />
    </div>
  );
}
