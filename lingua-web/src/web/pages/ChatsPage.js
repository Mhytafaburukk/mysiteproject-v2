// Desktop chats: conversations on the left, the open one on the right.
import React, { useState } from 'react';
import { useNav } from '../../context/NavigationContext';
import { getUserAvatar } from '../../utils/avatar';
import { AlertDialog, ReportDialog } from '../dialogs';
import { Avatar, Button, Empty, Icon, Link, Menu, MenuItem, cx, useText } from '../ui';

const when = (iso, locale) => {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return '';
  if (d.toDateString() === new Date().toDateString()) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return d.toLocaleDateString(locale, { day: 'numeric', month: 'short' });
};

export default function ChatsPage({ conversations, userMap, loading, partner, onReload, deleting, report, children }) {
  const { t, L, locale } = useText();
  const { navigate } = useNav();
  const [query, setQuery] = useState('');
  const label = (text) => ({ '📷 Photo': L('Fotoğraf', 'Photo'), '🎤 Voice message': L('Sesli mesaj', 'Voice message') }[text] || text || t('noMessagesYet'));
  const known = !partner || conversations.some((c) => c.partner === partner);
  const list = [...(known || loading ? [] : [{ pairId: 'new', partner, fresh: true }]), ...conversations]
    .filter((c) => c.partner.toLocaleLowerCase(locale).includes(query.trim().toLocaleLowerCase(locale)));

  return (
    <>
      {!loading && !conversations.length && !partner ? (
        <div className="card fill"><Empty icon="chatbubbles-outline" title={t('noChatsTitle')} text={L('Panelde dil partnerlerine göz at, birine ilk mesajını gönder. Konuşmaların burada listelenir.', 'Browse the language partners on the dashboard and send someone a first message.')}><Button kind="primary" onClick={() => navigate('Dashboard')}>{L('Dil partneri bul', 'Find a partner')}</Button></Empty></div>
      ) : (
        <div className="chats card">
          <aside className="chat-list" aria-label={t('tabChats')}>
            <div className="chat-list-head"><h1>{t('tabChats')}</h1><Button kind="ghost" size="sm" icon="refresh" aria-label={L('Yenile', 'Refresh')} title={L('Yenile', 'Refresh')} onClick={onReload} /></div>
            <div className="search"><Icon name="search" /><input className="input" type="search" placeholder={L('Kişi ara', 'Search people')} aria-label={L('Kişi ara', 'Search people')} value={query} onChange={(e) => setQuery(e.target.value)} /></div>
            <ul>
              {loading && !list.length ? <li className="loading"><span className="spinner" /></li> : list.map((c) => {
                const on = c.partner === partner;
                const unread = on ? 0 : c.unreadCount || 0;
                return (
                  <li key={c.pairId} className={cx('conv', on && 'on', unread > 0 && 'unread')}>
                    <Link to="DirectMessage" params={{ partner: c.partner }} aria-current={on ? 'true' : undefined}>
                      <Avatar src={getUserAvatar(userMap[c.partner.toLowerCase()] || c.partner)} size={46} />
                      <span className="grow"><span className="row"><b>{c.partner}</b><time>{when(c.createdAt, locale)}</time></span><span className="row"><span className="last">{c.fresh ? L('Yeni sohbet', 'New chat') : label(c.lastMessage)}</span>{unread > 0 && <i className="badge" aria-label={L(`${unread} okunmamış`, `${unread} unread`)}>{unread > 9 ? '9+' : unread}</i>}</span></span>
                    </Link>
                    {!c.fresh && (
                      <Menu label={L(`${c.partner} için seçenekler`, `Options for ${c.partner}`)} trigger={<Icon name="ellipsis-horizontal" />}>
                        <MenuItem icon="person-outline" onClick={() => navigate('OtherProfile', { targetUsername: c.partner })}>{L('Profili gör', 'View profile')}</MenuItem>
                        <MenuItem icon="flag-outline" onClick={() => report.onOpen(c)}>{L('Şikayet et', 'Report')}</MenuItem>
                        <MenuItem icon="trash-outline" danger onClick={() => deleting.onOpen(c)}>{L('Sohbeti sil', 'Delete chat')}</MenuItem>
                      </Menu>
                    )}
                  </li>
                );
              })}
              {!loading && !list.length && <li className="none">{L('Bu ada uyan sohbet yok.', 'No chat matches this name.')}</li>}
            </ul>
          </aside>
          <section className="chat-pane">
            {children || <Empty icon="chatbubble-ellipses-outline" title={L('Bir sohbet seç', 'Choose a chat')} text={L('Mesajlar burada açılır.', 'Messages open here.')} />}
          </section>
        </div>
      )}
      {deleting.target && (
        <AlertDialog
          title={L('Sohbet silinsin mi?', 'Delete this chat?')} message={L(`${deleting.target.partner} ile konuşman ve tüm mesajları kalıcı olarak silinir.`, `Your chat with ${deleting.target.partner} and all its messages will be deleted for good.`)}
          icon="trash-outline" destructive loading={deleting.busy} confirmText={L('Sohbeti sil', 'Delete chat')} cancelText={t('cancelBtn')} onCancel={deleting.onCancel} onConfirm={deleting.onConfirm}
        />
      )}
      <ReportDialog open={Boolean(report.target)} name={report.target?.partner} {...report.form} />
    </>
  );
}
