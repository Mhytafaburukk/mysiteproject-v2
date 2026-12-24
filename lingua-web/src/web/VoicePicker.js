// Listening voice and voice permissions (only for the accounts the feature is open to).
import React from 'react';
import { Button, Dialog, Icon, cx, useText } from './ui';

export default function VoicePicker({ variant, label, pending, open, onOpen, onClose, isCloneActive, isActive, consentData, voiceboxAvailable, loading, busyKey, targetOwnerName, approvedOutgoing, outgoingStatus, onAi, onClone, onRequest, onRespond }) {
  const { L } = useText();
  const Voice = ({ on, icon, title, text, onClick }) => <button type="button" className={cx('option', on && 'on')} aria-pressed={on} onClick={onClick}><Icon name={icon} /><span><b>{title}</b><small className="muted">{text}</small></span>{on && <Icon name="checkmark" />}</button>;
  const count = pending > 0 && <span className="badge">{pending}</span>;
  const requests = consentData.incomingRequests || [];
  return (
    <>
      {variant === 'row'
        ? <div className="setting"><div><h3>{L('Dinleme sesi ve izinler', 'Listening voice and permissions')} {count}</h3><p>{L(`Seçili ses: ${label}`, `Selected voice: ${label}`)}</p></div><Button onClick={onOpen}>{L('Değiştir', 'Change')}</Button></div>
        : <Button size="sm" icon={isCloneActive ? 'mic' : 'headset-outline'} onClick={onOpen}>{L(`Ses: ${label}`, `Voice: ${label}`)} {count}</Button>}
      <Dialog open={open} onClose={onClose} title={L('Dinleme sesi', 'Listening voice')}>
        <div className="stack tight">
          <p className="muted">{L('Çeviriler ve dinleme metinleri bu sesle okunur.', 'Translations and listening texts are read in this voice.')}</p>
          <Voice on={!isCloneActive} icon="sparkles-outline" title={L('Yapay zekâ sesi', 'AI voice')} text={L('Standart okuma sesi', 'Standard reading voice')} onClick={onAi} />
          {(consentData.approvedVoices || []).map((v) => <Voice key={v.ownerKey} on={isActive(v)} icon="mic-outline" title={L(`${v.ownerDisplay || v.ownerKey} sesi`, `${v.ownerDisplay || v.ownerKey}'s voice`)} text={voiceboxAvailable === false ? L('Ses servisi şu an kapalı', 'The voice service is offline') : L('Kullanım izni verildi', 'Permission granted')} onClick={() => onClone(v)} />)}
          {targetOwnerName && !approvedOutgoing && <div className="setting"><div><h3>{L(`${targetOwnerName} sesi`, `${targetOwnerName}'s voice`)}</h3><p>{outgoingStatus === 'pending' ? L('İstek gönderildi, onay bekleniyor', 'Request sent, waiting for approval') : outgoingStatus === 'revoked' ? L('Erişim durduruldu. Tekrar isteyebilirsin.', 'Access was revoked. You can ask again.') : L('Bu sesle dinlemek için izin iste.', 'Ask for permission to use this voice.')}</p></div><Button busy={busyKey === 'request'} disabled={outgoingStatus === 'pending'} onClick={onRequest}>{outgoingStatus === 'pending' ? L('Bekleniyor', 'Pending') : L('İzin iste', 'Ask')}</Button></div>}
          {requests.length > 0 && <h3>{L('Senin sesini kullananlar', 'Who can use your voice')}</h3>}
          {requests.map((r) => { const name = r.requesterDisplay || r.requesterKey, yes = r.status === 'approved'; return (
            <div key={r.requesterKey} className="setting"><div><h3>{name}</h3><p>{yes ? L('Senin sesinle dinleyebiliyor', 'Can listen in your voice') : L('Senin sesinle dinlemek istiyor', 'Wants to listen in your voice')}</p></div>
              <div className="row">{!yes && <Button size="sm" kind="primary" disabled={Boolean(busyKey)} onClick={() => onRespond(r.requesterKey, r.requesterDisplay, 'approve')}>{L('Kabul et', 'Approve')}</Button>}<Button size="sm" disabled={Boolean(busyKey)} onClick={() => onRespond(r.requesterKey, r.requesterDisplay, 'revoke')}>{yes ? L('Durdur', 'Stop') : L('Reddet', 'Deny')}</Button></div></div>
          ); })}
          {loading && <span className="spinner" />}
        </div>
      </Dialog>
    </>
  );
}
