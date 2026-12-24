// Desktop profile and settings: every section has its own address.
import React from 'react';
import LanguageModal from '../../components/LanguageModal';
import LearnedWordsModal from '../../components/LearnedWordsModal';
import ListeningVoicePicker from '../../components/ListeningVoicePicker';
import SubscriptionCard from './SubscriptionCard';
import { useAuth } from '../../context/AuthContext';
import useFriendNotes, { notesTexts } from '../../hooks/useFriendNotes';
import { useNav } from '../../context/NavigationContext';
import { Avatar, Button, Dialog, Icon, Link, PageHead, ProTag, Switch, Tabs, cx, useText } from '../ui';

const Setting = ({ title, text, children }) => <div className="setting"><div><h3>{title}</h3>{text && <p>{text}</p>}</div>{children}</div>;
const Card = ({ title, text, children, className }) => <section className={cx('card stack', className)}>{title && <header><h2>{title}</h2>{text && <p className="muted">{text}</p>}</header>}{children}</section>;

function About({ p }) {
  const { user, isPro } = useAuth();
  const { t, L } = useText();
  const { bio } = p;
  return (
    <>
      <Card>
        <div className="person"><Avatar src={p.avatar} size={96} /><div className="grow"><h2>{user?.username} {isPro && <ProTag />}</h2><p className="muted">{user?.email}</p></div><Button icon="image-outline" onClick={() => p.onPickAvatar(true)}>{L('Fotoğrafı değiştir', 'Change photo')}</Button></div>
        <dl className="figures four">
          <div><dt>{t('knownWordsLabel')}</dt><dd>{p.knownWords || 0}</dd></div><div><dt>{t('streak')}</dt><dd>{p.streak || 0} <small className="muted small">{t('daysUnit')}</small></dd></div>
          <div><dt>{t('followers')}</dt><dd>{p.followers.length}</dd></div><div><dt>{t('following')}</dt><dd>{p.following.length}</dd></div>
        </dl>
      </Card>
      <Card title={t('aboutMeTitle')} text={L('Dil partnerleri profilinde bunu görür.', 'Language partners see this on your profile.')}>
        <form className="stack tight" onSubmit={(e) => { e.preventDefault(); bio.onSave(); }}>
          <textarea className="input" maxLength={160} aria-label={t('aboutMeTitle')} placeholder={t('aboutMePlaceholder')} value={bio.text} onChange={(e) => bio.onChange(e.target.value)} />
          <div className="row"><span className="muted small grow" role="status">{bio.notice || `${bio.text.length}/160`}</span>{bio.text !== bio.saved && <Button kind="ghost" onClick={bio.onReset}>{t('cancelBtn')}</Button>}<Button type="submit" kind="primary" disabled={bio.text === bio.saved}>{L('Kaydet', 'Save')}</Button></div>
        </form>
      </Card>
      {p.following.length > 0 && <Card title={L('Takip ettiklerin', 'People you follow')}><div className="grid g2">{p.following.map((f) => { const name = typeof f === 'string' ? f : f.username; return <Link key={name} to="OtherProfile" params={{ targetUsername: name }} className="option"><Icon name="person-outline" /><span>{name}</span></Link>; })}</div></Card>}
    </>
  );
}

function Preferences({ p }) {
  const { t, L } = useText();
  return (
    <>
      <Card title={t('langPreference')} text={L('Ana dilin sitenin dilini, öğrendiğin dil kelime listesini ve dil partnerlerini belirler.', 'Your native language sets the site language; the one you learn sets the word list and partners.')}><LanguageModal inline /></Card>
      <Card title={L('Bildirimler ve ses', 'Notifications and voice')}>
        <div className="settings">
          <Setting title={L('Bildirimler', 'Notifications')} text={L('Mesajlar, seri hatırlatmaları ve duyurular', 'Messages, streak reminders and announcements')}><Switch label={L('Bildirimler', 'Notifications')} checked={p.notificationsEnabled !== false} onChange={(v) => p.toggleNotifications?.(v)} /></Setting>
          <ListeningVoicePicker variant="row" />
        </div>
      </Card>
    </>
  );
}

function Look({ p }) {
  const { isPro } = useAuth();
  const { t, L } = useText();
  const { navigate } = useNav();
  const { theme } = p;
  return (
    <Card title={L('Tema', 'Theme')} text={L('Seçimin tüm sayfalara uygulanır.', 'Your choice applies to every page.')}>
      <Tabs label={L('Görünüm', 'Appearance')} value={theme.mode === 'light' ? 'light' : 'dark'} onChange={(v) => { if ((theme.mode === 'light') !== (v === 'light')) theme.onMode(); }} items={[{ id: 'dark', label: L('Koyu', 'Dark'), icon: 'moon-outline' }, { id: 'light', label: L('Açık', 'Light'), icon: 'sunny-outline' }]} />
      <div className="grid g3">
        {theme.presets.map((x) => {
          const on = theme.current === x.id, locked = x.isPro && !isPro;
          return (
            <button key={x.id} type="button" className={cx('card theme-card', on && 'on')} aria-pressed={on} onClick={() => (locked ? navigate('Pro') : theme.onPick(x.id))}>
              <span className="swatch" style={{ background: `linear-gradient(120deg, ${x.bg.join(', ')})` }}><i style={{ background: x.accent }} /></span>
              <span className="row"><b className="grow">{x.name}</b>{locked ? <span className="tag warn"><Icon name="lock-closed" size={11} />Pro</span> : on ? <Icon name="checkmark-circle" /> : null}</span>
              {x.animated && <small className="muted">{L('Hareketli arka plan', 'Animated background')}</small>}
            </button>
          );
        })}
      </div>
      {!isPro && <p className="muted small">{L('Hareketli temalar Pro ile açılır.', 'Animated themes come with Pro.')} <Link to="Pro" className="text-link small">{L('Pro’ya bak', 'See Pro')}</Link></p>}
    </Card>
  );
}

function Notes() {
  const { L } = useText();
  const notes = useFriendNotes();
  const x = notesTexts(L('tr', 'en'));
  return (
    <Card title={x.title} text={x.about}>
      <div className="settings"><Setting title={x.switch} text={!notes.on && x.off}><Switch label={x.switch} checked={notes.on} onChange={notes.turn} /></Setting></div>
      {notes.items.length === 0 ? <p className="muted small">{x.empty}</p> : <ul className="rows friend-notes">{notes.items.map((n) => <li key={n.id}><div className="grow"><p>{n.text}</p></div><Button kind="ghost" icon="trash-outline" aria-label={x.remove} title={x.remove} onClick={() => notes.remove(n.id)} /></li>)}</ul>}
      {notes.items.length > 1 && <Button className="fit" onClick={notes.removeAll}>{x.all}</Button>}
    </Card>
  );
}

function Privacy({ p }) {
  const { user } = useAuth();
  const { t, L } = useText();
  return (
    <>
      <Card title={L('Gizlilik ve yapay zekâ izni', 'Privacy and AI permission')}>
        <div className="settings">
          <Setting title={L('Dil partnerleri arasında görün', 'Appear among language partners')} text={L('Kapalıyken diğer üyeler profilini Panel’de görmez.', 'When off, other members do not see your profile on their panel.')}><Switch label={t('communityVisibilityTitle')} checked={user?.showInCommunity !== false} onChange={(v) => p.toggleCommunityVisibility?.(v)} /></Setting>
          <Setting title={t('aiConsentToggleTitle')} text={t('aiConsentToggleDesc')}><Switch label={t('aiConsentToggleTitle')} checked={p.aiConsentEnabled !== false} onChange={(v) => p.toggleAiConsent?.(v)} /></Setting>
          <Setting title={t('adPreferencesBtn')}><Button onClick={p.onPrivacyOptions}>{L('Görüntüle', 'View')}</Button></Setting>
          <Setting title={L('Gizlilik politikası', 'Privacy policy')} text={L('Yeni sekmede açılır', 'Opens in a new tab')}><a className="btn btn-secondary" href="/app/gizlilik.html" target="_blank" rel="noreferrer">{L('Oku', 'Read')}</a></Setting>
        </div>
      </Card>
      <Notes />
    </>
  );
}

function Account({ p }) {
  const { user } = useAuth();
  const { t, L } = useText();
  const { email } = p;
  return (
    <>
      <Card title={t('emailCardTitle')}>
        <form className="stack tight" onSubmit={(e) => { e.preventDefault(); email.onSave(); }}>
          <div className="row"><input className="input" type="email" autoComplete="email" aria-label={t('emailCardTitle')} placeholder={t('emailPlaceholder')} value={email.text} onChange={(e) => email.onChange(e.target.value)} />{email.editing && <Button kind="ghost" onClick={email.onReset}>{t('cancelBtn')}</Button>}<Button type="submit" kind="primary" busy={p.savingEmail} disabled={!email.editing || email.text.trim() === (user?.email || '')}>{L('Güncelle', 'Update')}</Button></div>
          <div role="status">{p.emailNotice ? <p className="ok-text">{p.emailNotice}</p> : user?.email && <span className={cx('tag', user.emailVerified ? 'ok' : 'warn')}>{user.emailVerified ? t('emailVerifiedBadge') : t('emailUnverifiedBadge')}</span>}</div>
        </form>
        {user?.email && !user.emailVerified && (
          <form className="stack tight" onSubmit={(e) => { e.preventDefault(); p.onVerify(p.code); }}>
            <p className="muted">{t('emailPendingVerifyHint')}</p>
            <div className="row wrap-row"><input className="input code-input" inputMode="numeric" autoComplete="one-time-code" aria-label={L('6 haneli kod', '6-digit code')} placeholder={L('6 haneli kod', '6-digit code')} value={p.code} onChange={(e) => p.onCode(e.target.value)} /><Button type="submit" kind="primary" busy={p.checkingEmailVerify} disabled={p.code.length < 6}>{L('Kodu onayla', 'Confirm code')}</Button><Button disabled={p.checkingEmailVerify} onClick={() => p.onVerify('')}>{t('emailCheckVerifiedBtn')}</Button><Button kind="ghost" busy={p.resendingEmailVerify} onClick={p.onResend}>{t('emailResendBtn')}</Button></div>
          </form>
        )}
      </Card>
      <Card title={L('Oturum', 'Session')}><Setting title={L('Bu tarayıcıdan çık', 'Sign out of this browser')} text={`@${user?.username}`}><Button icon="log-out-outline" onClick={p.onLogout}>{t('logout')}</Button></Setting></Card>
      <Card title={L('Hesabı sil', 'Delete account')}><Setting text={L('Profilin, öğrendiğin kelimeler, serin, mesajların ve medya dosyaların kalıcı olarak silinir. Pro aboneliğin varsa önce iptal edilir. Geri alınamaz.', 'Your profile, learned words, streak, messages and media files are permanently erased. A Pro subscription is cancelled first. This cannot be undone.')}><Button kind="danger" icon="trash-outline" busy={p.deletingAccount} onClick={p.onDelete}>{L('Hesabımı sil', 'Delete my account')}</Button></Setting></Card>
    </>
  );
}

export default function ProfilePage(p) {
  const { screenParams } = useNav();
  const { t, L } = useText();
  const items = [[undefined, 'person-outline', t('profile')], ['kelimeler', 'book-outline', L('Öğrendiğin kelimeler', 'Learned words')], ['tercihler', 'options-outline', L('Tercihler', 'Preferences')], ['tema', 'color-palette-outline', L('Tema', 'Theme')], ['gizlilik', 'shield-checkmark-outline', L('Gizlilik', 'Privacy')], ['abonelik', 'diamond-outline', L('Abonelik', 'Subscription')], ['hesap', 'key-outline', L('Hesap', 'Account')]];
  const section = items.some(([id]) => id === screenParams?.section) ? screenParams.section : undefined;
  return (
    <>
      <PageHead title={L('Profil ve ayarlar', 'Profile and settings')} />
      <div className="settings-page">
        <nav className="side-nav" aria-label={L('Profil bölümleri', 'Profile sections')}>{items.map(([id, icon, name]) => <Link key={name} to="Profile" params={id ? { section: id } : {}} className={section === id ? 'on' : ''} aria-current={section === id ? 'page' : undefined}><Icon name={icon} />{name}</Link>)}</nav>
        <div className="stack">
          {!section && <About p={p} />}
          {section === 'kelimeler' && <Card title={L('Öğrendiğin kelimeler', 'Learned words')} text={L(`Toplam ${p.knownWords || 0} kelime`, `${p.knownWords || 0} words in total`)}><LearnedWordsModal inline /></Card>}
          {section === 'tercihler' && <Preferences p={p} />}
          {section === 'tema' && <Look p={p} />}
          {section === 'gizlilik' && <Privacy p={p} />}
          {section === 'abonelik' && <SubscriptionCard />}
          {section === 'hesap' && <Account p={p} />}
        </div>
      </div>
      <Dialog open={p.pickingAvatar} onClose={() => p.onPickAvatar(false)} title={t('changeAvatarTitle')} width={600}>
        <div className="stack">
          <Button icon="cloud-upload-outline" className="fit" onClick={p.onUpload}>{L('Bilgisayardan yükle', 'Upload from your computer')}</Button>
          <div className="avatars" role="group" aria-label={t('orPickCartoon')}>{p.avatars.map((uri, i) => <button key={uri} type="button" className={p.avatar === uri ? 'on' : ''} aria-pressed={p.avatar === uri} aria-label={L(`Çizim ${i + 1}`, `Illustration ${i + 1}`)} onClick={() => p.onAvatar(uri)}><img src={uri} alt="" loading="lazy" /></button>)}</div>
        </div>
      </Dialog>
    </>
  );
}
