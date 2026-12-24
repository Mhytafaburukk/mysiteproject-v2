// Desktop page of another member.
import React from 'react';
import { ReportDialog } from '../dialogs';
import { Avatar, Button, Empty, Icon, Link, ProTag, Menu, MenuItem, Section, useText } from '../ui';

export default function MemberPage({ name, member, avatar, loading, isPro, isAi, isSelf, isBlocked, blockBusy, isFollowing, followers, onFollow, onMessage, onBlock, report }) {
  const { t, L } = useText();
  if (loading) return <div className="loading"><span className="spinner" /></div>;
  if (!member || member.missing) return <div className="card"><Empty icon="person-outline" title={L('Üye bulunamadı', 'Member not found')} text={L('Adresi kontrol et veya dil partnerlerine dön.', 'Check the address or go back to your language partners.')}><Link to="Dashboard" className="btn btn-primary">{L('Panele dön', 'Back to the panel')}</Link></Empty></div>;
  const bio = member.bio?.trim();
  return (
    <>
      <Link to="Sohbetler" className="crumb"><Icon name="arrow-back" size={15} />{L('Sohbetler', 'Chats')}</Link>
      <section className="card stack member">
        <div className="person">
          <Avatar src={avatar} size={104} online={Boolean(member.isOnline && Date.now() - Number(member.lastActiveAt || 0) < 90000)} />
          <div className="grow"><h1>{name} {isPro && <ProTag />} {isAi && <span className="tag accent">{t('aiTutorBadge')}</span>}</h1><p className="muted">{t(`langName_${member.nativeLang || 'tr'}`)} → {t(`langName_${member.learningLang || 'en'}`)}</p></div>
          {!isSelf && !isBlocked && <div className="row">{!isAi && <Button icon={isFollowing ? 'checkmark' : 'person-add-outline'} aria-pressed={isFollowing} onClick={onFollow}>{isFollowing ? t('followingBtn') : t('followBtn')}</Button>}<Button kind="primary" icon="chatbubble-ellipses-outline" onClick={onMessage}>{t('sendMessage')}</Button></div>}
          {isSelf && <Link to="Profile" className="btn btn-secondary">{L('Profilini düzenle', 'Edit your profile')}</Link>}
          {!isSelf && !isAi && <Menu label={L('Diğer işlemler', 'More actions')} trigger={<Icon name="ellipsis-vertical" />}><MenuItem icon={isBlocked ? 'lock-open-outline' : 'ban-outline'} disabled={blockBusy} onClick={onBlock}>{isBlocked ? L('Engeli kaldır', 'Unblock') : L('Engelle', 'Block')}</MenuItem><MenuItem icon="flag-outline" danger onClick={() => report.onOpen(true)}>{L('Şikayet et', 'Report')}</MenuItem></Menu>}
        </div>
        {isBlocked && <div className="note bad"><Icon name="ban-outline" /><p className="grow">{L('Bu üyeyi engelledin. Mesajları ve içerikleri gizleniyor.', 'You blocked this member. Their messages and content are hidden.')}</p><button type="button" className="text-link" disabled={blockBusy} onClick={onBlock}>{L('Engeli kaldır', 'Unblock')}</button></div>}
        <dl className="figures four">
          <div><dt>{L('Bilinen kelime', 'Words learned')}</dt><dd>{member.knownWords || 0}</dd></div><div><dt>{t('followers')}</dt><dd>{followers}</dd></div>
          <div><dt>{t('following')}</dt><dd>{member.following?.length || 0}</dd></div>
        </dl>
      </section>
      <div className="grid g2 below-top">
        <section className="card stack tight"><h2>{L('Hakkında', 'About')}</h2><p className={bio ? 'pre' : 'muted'}>{bio || (isAi ? t('aiMentorRole') : L('Henüz bir şey yazmadı.', 'Nothing written yet.'))}</p></section>
        <section className="card stack tight"><h2>{L('Diller', 'Languages')}</h2><dl className="figures two"><div><dt>{L('Öğreniyor', 'Learning')}</dt><dd>{t(`langName_${member.learningLang || 'en'}`)}</dd></div><div><dt>{L('Ana dili', 'Native language')}</dt><dd>{t(`langName_${member.nativeLang || 'tr'}`)}</dd></div></dl></section>
      </div>
      <ReportDialog {...report} name={name} onClose={() => report.onOpen(false)} />
    </>
  );
}
