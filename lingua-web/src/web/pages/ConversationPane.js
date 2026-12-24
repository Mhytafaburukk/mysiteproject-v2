// The open partner chat on the desktop page.
import React, { useState } from 'react';
import { useNav } from '../../context/NavigationContext';
import { speakWord } from '../../services/speech';
import { getUserAvatar } from '../../utils/avatar';
import { Bubble, Composer, DayMark, MessageList, MsgAction, clock } from '../chat';
import { ReportDialog } from '../dialogs';
import { Avatar, Button, Dialog, Empty, Icon, Link, Menu, MenuItem, ProTag, Words, cx, useText } from '../ui';

const length = (sec) => `${Math.floor((sec || 0) / 60)}:${String(Math.floor((sec || 0) % 60)).padStart(2, '0')}`;

function Message({ item, p, onWord }) {
  const { L } = useText();
  const { navigate } = useNav();
  const mine = item.sender === p.me;
  const id = item.id || `${item.createdAt}_${item.sender}`;
  const at = item.createdAt || item.created_at;
  const pro = <span className="tag warn pro-tag">Pro</span>;
  if (item.messageType === 'image') {
    return (
      <Bubble mine={mine} time={clock(at)}>
        <button type="button" className="photo" aria-label={L('Fotoğrafı büyüt', 'Enlarge photo')} onClick={() => p.onPhotoOpen(item)}>{item.mediaData ? <img src={item.mediaData} alt={L('Gönderilen fotoğraf', 'Photo')} /> : <Icon name="image-outline" size={28} />}</button>
      </Bubble>
    );
  }
  if (item.messageType === 'audio') {
    const playing = p.playingId === id;
    return (
      <Bubble
        mine={mine} time={clock(at)}
        actions={<>
          <MsgAction busy={p.transcribingId === id} onClick={() => (p.isPro ? p.onTranscribe(item, id) : navigate('Pro'))}>{L('Yazıya dök', 'Transcribe')}{!p.isPro && pro}</MsgAction>
          <MsgAction busy={p.translatingAudioId === id} onClick={() => (p.isPro ? p.onTranslateAudio(item, id) : navigate('Pro'))}>{L('Çevir', 'Translate')}{!p.isPro && pro}</MsgAction>
        </>}
      >
        <button type="button" className={cx('voice', playing && 'on')} onClick={() => p.onPlay(item)} aria-label={playing ? L('Durdur', 'Stop') : L('Sesli mesajı dinle', 'Play voice message')}><span className="play"><Icon name={playing ? 'stop' : 'play'} size={16} /></span><span>{L('Sesli mesaj', 'Voice message')}</span><span className="num">{length(item.audioDurationSec || 1)}</span></button>
        {p.transcripts[id] && <p className="extra"><Words text={p.transcripts[id]} onWord={onWord} /></p>}
        {p.audioTranslations[id] && <p className="extra">{p.audioTranslations[id]}</p>}
      </Bubble>
    );
  }
  return (
    <Bubble
      mine={mine} time={clock(at)}
      actions={!mine && item.content && <>
        <MsgAction busy={p.translatingId === id} onClick={() => (p.isPro ? p.onTranslate(item, id) : navigate('Pro'))}>{L('Çevir', 'Translate')}{!p.isPro && pro}</MsgAction>
        <MsgAction onClick={() => speakWord(item.content, 'auto')}>{L('Dinle', 'Listen')}</MsgAction>
      </>}
    >
      <Words text={item.content} onWord={onWord} />
      {p.translations[id] && <p className="extra">{p.translations[id]}</p>}
    </Bubble>
  );
}

function Support({ p }) {
  const { L } = useText();
  const { navigate } = useNav();
  const target = p.nativeLang === 'en' ? L('Türkçeye', 'Turkish') : L('İngilizceye', 'English');
  const options = [
    ['off', L('Kapalı', 'Off'), L('Mesajlar yazdığın gibi gider', 'Messages are sent as written')],
    ['ai', L('Otomatik çeviri', 'Automatic translation'), L(`Mesaj ve sesler ${target} çevrilir`, `Text and voice are translated to ${target}`)],
    ...(p.support.canClone ? [['clone', L('Kendi sesimle', 'In my own voice'), p.support.cloneReady === false ? L('Ses sunucusu şu an kapalı', 'The voice server is offline') : L('Çeviri kendi sesinle okunur', 'The translation is read in your voice')]] : []),
  ];
  const now = p.isPro ? p.support.mode : 'off';
  return (
    <Menu label={L('Çeviri desteği', 'Translation support')} className={cx('support', now !== 'off' && 'active')} align="up" onOpen={p.support.onOpen} trigger={<Icon name="language-outline" size={20} />}>
      <p className="menu-title">{L('Gönderirken çeviri', 'Translate while sending')}{!p.isPro && <ProTag />}</p>
      {options.map(([id, name, text]) => (
        <button key={id} type="button" role="menuitemradio" aria-checked={now === id} disabled={id === 'clone' && p.support.cloneReady === false} className="menu-item" onClick={() => (p.isPro || id === 'off' ? p.support.onMode(id) : navigate('Pro'))}>
          <span><b>{name}</b><small>{text}</small></span>{now === id && <Icon name="checkmark" size={16} />}
        </button>
      ))}
    </Menu>
  );
}

export default function ConversationPane(p) {
  const { t, L } = useText();
  const { navigate } = useNav();
  const [over, setOver] = useState(false);
  const onWord = (word, context) => p.onLookup(word, context);
  const shown = p.messages.slice(-p.visibleCount);
  const key = (m, i) => String(m?.id || `dm_${i}`);
  const dropped = (e) => { e.preventDefault(); setOver(false); const file = [...e.dataTransfer.files].find((f) => f.type.startsWith('image/')); if (file) p.onPhotoFile(file); };
  return (
    <div className={cx('chat', over && 'drop')} onDragOver={(e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); setOver(true); } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false); }} onDrop={dropped}>
      <header className="chat-head">
        <Link to="OtherProfile" params={{ targetUsername: p.partner }} className="row grow"><Avatar src={getUserAvatar(p.partnerInfo || p.partner)} size={42} online={p.online} /><span><b>{p.partner}</b><small>{p.online ? L('Çevrimiçi', 'Online') : L('Profili gör', 'View profile')}</small></span></Link>
        {p.voicePicker}
        <Button kind="ghost" icon="refresh" aria-label={L('Yenile', 'Refresh')} title={L('Yenile', 'Refresh')} onClick={p.onReload} />
        <Menu label={L('Sohbet seçenekleri', 'Chat options')} trigger={<Icon name="ellipsis-vertical" size={19} />}>
          <MenuItem icon="person-outline" onClick={() => navigate('OtherProfile', { targetUsername: p.partner })}>{L('Profili gör', 'View profile')}</MenuItem>
          <MenuItem icon="flag-outline" onClick={p.report.onOpen}>{L('Şikayet et', 'Report')}</MenuItem>
          <MenuItem icon={p.blocked ? 'lock-open-outline' : 'ban-outline'} danger={!p.blocked} onClick={p.onBlock}>{p.blocked ? L('Engeli kaldır', 'Unblock') : L('Engelle', 'Block')}</MenuItem>
        </Menu>
      </header>
      {p.loading ? <div className="loading grow"><span className="spinner" /></div> : p.messages.length === 0 ? (
        <Empty icon="chatbubbles-outline" title={t('noMessagesYet')} text={t('noMessagesWithPartner').replace('{partner}', p.partner)} />
      ) : (
        <MessageList
          label={L(`${p.partner} ile mesajlar`, `Messages with ${p.partner}`)} first={key(shown[0], 0)} last={key(shown.at(-1), shown.length)} lastMine={shown.at(-1)?.sender === p.me}
          hasOlder={p.visibleCount < p.messages.length} onOlder={p.onOlder} footer={p.sending && <p className="muted small sending" role="status">{t('sendingMsg')}</p>}
        >
          {shown.map((m, i) => <React.Fragment key={key(m, i)}><DayMark at={m.createdAt || m.created_at} before={shown[i - 1]?.createdAt || shown[i - 1]?.created_at} /><Message item={m} p={p} onWord={onWord} /></React.Fragment>)}
        </MessageList>
      )}
      {p.blocked ? <div className="composer"><div className="note bad grow"><Icon name="ban-outline" />{L('Bu üyeyi engelledin.', 'You blocked this member.')}<button type="button" className="text-link end" onClick={p.onBlock}>{L('Engeli kaldır', 'Unblock')}</button></div></div>
        : p.recording ? (
          <div className="composer recording" role="status"><i className="rec" /><span className="grow">{t('recordingVoiceLabel')} <b className="num">{length(p.seconds)}</b></span><Button onClick={p.onVoiceCancel}>{t('cancelBtn')}</Button><Button kind="primary" icon="send" data-autofocus onClick={p.onVoiceSend}>{L('Gönder', 'Send')}</Button></div>
        ) : (
          <Composer
            value={p.text} onChange={p.onText} onSend={p.onSend} busy={p.support.busy} disabled={p.sending} onFile={p.onPhotoFile}
            placeholder={p.support.busy ? L('Çevriliyor…', 'Translating…') : t('typeMessagePlaceholder')}
            before={<>
              <Menu label={t('pickPhotoTitle')} align="up" trigger={<Icon name="image-outline" size={21} />}>
                <MenuItem icon="images-outline" onClick={p.onGallery}>{L('Bilgisayardan seç', 'Choose from this computer')}</MenuItem>
                <MenuItem icon="camera-outline" onClick={p.onCamera}>{t('takePhotoBtn')}</MenuItem>
              </Menu>
              <Support p={p} />
            </>}
            after={<Button kind="primary" icon="mic" disabled={p.sending || p.support.busy} aria-label={L('Sesli mesaj kaydet', 'Record a voice message')} title={L('Sesli mesaj kaydet', 'Record a voice message')} onClick={p.onVoiceStart} />}
          />
        )}
      {over && <div className="drop-hint">{L('Fotoğrafı göndermek için bırak', 'Drop to send the photo')}</div>}
      <ReportDialog name={p.partner} {...p.report.form} />
      <Dialog open={Boolean(p.photo)} onClose={p.onPhotoClose} title={L('Fotoğraf', 'Photo')} width={1000} className="lightbox"><img src={p.photo} alt="" /></Dialog>
    </div>
  );
}
