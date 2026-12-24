// Desktop page about Pro: comparison, monthly or yearly plan, payment in Paddle's window.
import React, { useState } from 'react';
import { LEGAL, proFeatures } from '../../data/proFeatures';
import { Button, Icon, Link, cx, useText } from '../ui';

const LegalLinks = ({ L }) => <p className="muted small legal"><a href={LEGAL.terms} target="_blank" rel="noreferrer">{L('Kullanım şartları', 'Terms of use')}</a><a href={LEGAL.privacy} target="_blank" rel="noreferrer">{L('Gizlilik', 'Privacy')}</a><a href={LEGAL.refund} target="_blank" rel="noreferrer">{L('İade', 'Refunds')}</a></p>;

function Offer({ b }) {
  const { L } = useText();
  const [plan, setPlan] = useState('year');
  const { state, plans } = b.offer;
  const shown = plans?.find((p) => p.id === plan);
  const name = (id) => (id === 'year' ? L('Yıllık', 'Yearly') : L('Aylık', 'Monthly'));
  let inside;
  if (b.isPro || b.subscribed) {
    inside = <><h2>{b.isPro ? L('Pro üyesin', 'You have Pro') : L('Aboneliğin', 'Your subscription')}</h2><p>{b.state}</p>{b.subscribed && <Link to="Profile" params={{ section: 'abonelik' }} className="btn btn-primary">{L('Aboneliği yönet', 'Manage subscription')}</Link>}</>;
  } else if (state === 'loading') inside = <div className="row muted" role="status"><span className="spinner" />{L('Fiyatlar yükleniyor. İlk açılış bir dakika sürebilir.', 'Loading prices. The first time can take a minute.')}</div>;
  else if (state === 'failed') inside = <><h2>{L('Fiyatlar yüklenemedi', 'Prices could not be loaded')}</h2><p className="muted">{L('Ödeme servisine şu anda ulaşılamıyor.', 'The payment service cannot be reached right now.')}</p><Button icon="refresh" onClick={b.load}>{L('Tekrar dene', 'Try again')}</Button></>;
  else if (state === 'soon') inside = <><h2>{L('Yakında', 'Coming soon')}</h2><p className="muted">{L('Pro satışı henüz açılmadı. O zamana kadar kendi ücretsiz API anahtarınla pratik yapabilirsin.', 'Pro is not on sale yet. Until then you can practise with your own free API key.')}</p></>;
  else {
    inside = (
      <>
        <fieldset className="plans"><legend className="sr">{L('Ödeme dönemi', 'Billing period')}</legend>
          {plans.map((p) => (
            <label key={p.id} className={cx('plan', plan === p.id && 'on')}>
              <input type="radio" name="plan" checked={plan === p.id} onChange={() => setPlan(p.id)} />
              <span className="grow"><b>{name(p.id)}</b>{p.id === 'year' && b.saving > 0 && <small>{L(`Aylığa göre %${b.saving} daha ucuz`, `${b.saving}% less than monthly`)}</small>}</span>
              <span className="price">{p.total}<small>{p.id === 'year' ? L('/ yıl', '/ year') : L('/ ay', '/ month')}</small></span>
            </label>
          ))}
        </fieldset>
        <Button kind="primary" busy={Boolean(b.busy)} onClick={() => b.buy(plan)}>{L('Pro’ya geç', 'Get Pro')}</Button>
        <p className="muted small">{L(`${shown?.total} ${plan === 'year' ? 'her yıl' : 'her ay'} otomatik yenilenir. Ayarlardan istediğin zaman iptal edebilirsin. Ödemeyi Paddle alır; kart bilgin Lingua’ya ulaşmaz.`, `Renews at ${shown?.total} every ${plan}. Cancel any time in settings. Paddle takes the payment; Lingua never sees your card.`)}</p>
        {b.offer.test && <div className="note warn small">{L('Test modu: gerçek para çekilmez.', 'Test mode: no real money is charged.')}</div>}
      </>
    );
  }
  return (
    <section className="card stack offer" aria-label="Lingua Pro">
      {inside}
      {b.busy === 'confirm' && <div className="note" role="status"><span className="spinner" />{L('Ödemen alındı, onay bekleniyor.', 'Payment received, waiting for confirmation.')}</div>}
      {b.notice && <div className={cx('note', b.notice.ok ? 'ok' : 'bad')} role="status">{b.notice.text}</div>}
      <LegalLinks L={L} />
    </section>
  );
}

export default function ProPage({ billing, placement, onKey, hasKey, onBack }) {
  const { L } = useText();
  const Value = ({ children, pro }) => <td className={pro ? 'pro' : undefined}>{children || <span className="muted">{L('Yok', 'No')}</span>}</td>;
  return (
    <>
      <section className="pro-hero">
        <div>
          <button type="button" className="crumb" onClick={onBack}><Icon name="arrow-back" size={15} />{L('Geri', 'Back')}</button>
          <h1>{L('Lingua Pro ile daha çok konuş, daha net ilerle', 'Speak more and see your progress with Lingua Pro')}</h1>
          <p>{placement?.cefr ? L(`Testte ${placement.cefr} çıktın. Sıradaki hedefin ${placement.nextCefr}.`, `Your test result is ${placement.cefr}. Your next goal is ${placement.nextCefr}.`) : L('Hazır yapay zekâ ile pratik, tam metin çevirisi, ayrıntılı raporlar ve hatalarına göre hazırlanan günlük koç.', 'Practice with built-in AI, full translations, detailed reports and a daily coach built around your mistakes.')}</p>
        </div>
        <Offer b={billing} />
      </section>
      <section className="card pro-table">
        <table>
          <thead><tr><th scope="col">{L('Özellik', 'Feature')}</th><th scope="col">{L('Ücretsiz', 'Free')}</th><th scope="col" className="pro">Pro</th></tr></thead>
          {proFeatures(L, billing.offer.proDaily).map(([group, rows]) => (
            <tbody key={group}><tr><th scope="rowgroup" colSpan={3}>{group}</th></tr>{rows.map(([name, text, free, pro]) => <tr key={name}><th scope="row"><b>{name}</b><p>{text}</p></th><Value>{free}</Value><Value pro>{pro}</Value></tr>)}</tbody>
          ))}
        </table>
      </section>
      {!billing.isPro && <section className="card setting own-key"><div><h3>{L('Pro almadan devam et', 'Continue without Pro')}</h3><p>{L('Kendi ücretsiz Groq anahtarınla senaryo, eğitmen ve mülakat pratiğine mesaj hakkı sınırı olmadan devam edebilirsin.', 'With your own free Groq key you can go on practising without the message limit.')}</p></div><Button icon="key-outline" onClick={onKey}>{hasKey ? L('Anahtarı değiştir', 'Change key') : L('API anahtarı ekle', 'Add API key')}</Button></section>}
    </>
  );
}
