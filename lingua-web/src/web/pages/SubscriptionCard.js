// Settings > Subscription: what is paid, card and invoices at Paddle, cancelling.
import React, { useState } from 'react';
import useBilling from '../../hooks/useBilling';
import { LEGAL } from '../../data/proFeatures';
import { Button, Dialog, Link, cx, useText } from '../ui';

export default function SubscriptionCard() {
  const b = useBilling();
  const { L } = useText();
  const [asking, setAsking] = useState(false);
  return (
    <section className="card stack">
      <header><h2>{L('Pro aboneliği', 'Pro subscription')}</h2><p className="muted">{b.state}</p></header>
      {b.notice && <div className={cx('note', b.notice.ok ? 'ok' : 'bad')} role="status">{b.notice.text}</div>}
      {b.subscribed ? (
        <div className="settings">
          {b.plan && <div className="setting"><div><h3>{L('Plan', 'Plan')}</h3></div><b>{b.plan}</b></div>}
          <div className="setting"><div><h3>{L('Kart ve faturalar', 'Card and invoices')}</h3><p>{L('Paddle’ın güvenli sayfasında açılır.', 'Opens on Paddle’s secure page.')}</p></div><Button icon="open-outline" busy={b.busy === 'portal'} disabled={Boolean(b.busy)} onClick={b.portal}>{L('Aç', 'Open')}</Button></div>
          {b.ending
            ? <div className="setting"><div><h3>{L('İptali geri al', 'Undo cancellation')}</h3><p>{L('Abonelik kaldığı yerden devam eder.', 'The subscription goes on as before.')}</p></div><Button busy={b.busy === 'keep'} disabled={Boolean(b.busy)} onClick={b.keep}>{L('Aboneliğe devam et', 'Keep subscription')}</Button></div>
            : <div className="setting"><div><h3>{L('Aboneliği iptal et', 'Cancel subscription')}</h3><p>{L('Ödediğin dönemin sonuna kadar Pro açık kalır.', 'Pro stays on until the end of the period you paid for.')}</p></div><Button kind="danger" busy={b.busy === 'cancel'} disabled={Boolean(b.busy)} onClick={() => setAsking(true)}>{L('İptal et', 'Cancel')}</Button></div>}
        </div>
      ) : <Link to="Pro" className="btn btn-primary fit">{b.isPro ? L('Pro sayfası', 'Pro page') : L('Pro’ya bak', 'See Pro')}</Link>}
      <p className="muted small legal"><a href={LEGAL.terms} target="_blank" rel="noreferrer">{L('Kullanım şartları', 'Terms of use')}</a><a href={LEGAL.refund} target="_blank" rel="noreferrer">{L('İade', 'Refunds')}</a></p>
      <Dialog open={asking} onClose={() => setAsking(false)} width={460} title={L('Abonelik iptal edilsin mi?', 'Cancel the subscription?')} footer={<><Button data-autofocus onClick={() => setAsking(false)}>{L('Vazgeç', 'Go back')}</Button><Button kind="danger" onClick={() => { setAsking(false); b.cancel(); }}>{L('Aboneliği iptal et', 'Cancel subscription')}</Button></>}>
        <p>{L('Yeni ödeme alınmaz. Pro, ödediğin dönemin sonuna kadar açık kalır ve o tarihe kadar iptali geri alabilirsin.', 'No further payment is taken. Pro stays on until the end of the paid period, and until then you can undo this.')}</p>
      </Dialog>
    </section>
  );
}
