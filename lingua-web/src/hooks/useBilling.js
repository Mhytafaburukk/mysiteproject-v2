// Prices, payment and subscription for the Pro page and the settings, on wide and narrow screens.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { cancelSubscription, getPlans, keepSubscription, openBillingPortal, payInPaddle, startCheckout, takeLinkedPayment } from '../services/billing';

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

export default function useBilling() {
  const { user, isPro, refreshSubscriptionStatus } = useAuth();
  const { effectiveUiLang } = useLanguage();
  const { theme } = useTheme();
  const L = (tr, en) => (effectiveUiLang === 'tr' ? tr : en);
  const [offer, setOffer] = useState({ state: 'loading' }); // loading | ready | soon | failed
  const [busy, setBusy] = useState(''); // pay | confirm | cancel | keep | portal
  const [notice, setNotice] = useState(null); // { ok, text }
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const load = useCallback(async () => {
    setOffer({ state: 'loading' });
    const res = await getPlans();
    if (alive.current) setOffer(res.success ? { ...res, state: res.available ? 'ready' : 'soon' } : { state: 'failed' });
  }, []);
  useEffect(() => { load(); }, [load]);

  /** The server hears from Paddle, not from this page, so the page waits for the server's word. */
  const waitUntil = async (test) => {
    for (let i = 0; i < 20 && alive.current; i += 1) {
      const doc = await refreshSubscriptionStatus().catch(() => null);
      if (doc && test(doc)) return true;
      await pause(3000);
    }
    return false;
  };

  const say = (ok, text) => alive.current && setNotice({ ok, text });
  const run = async (name, job) => {
    if (busy) return;
    setBusy(name); setNotice(null);
    try { await job(); } catch { say(false, L('Ödeme penceresi açılamadı. Reklam engelleyicin varsa bu sayfa için kapatıp tekrar dene.', 'The payment window could not open. If you use an ad blocker, turn it off for this page and try again.')); }
    if (alive.current) setBusy('');
  };

  const pay = async (transactionId, token) => {
    const paid = await payInPaddle({ token, transactionId, locale: effectiveUiLang === 'tr' ? 'tr' : 'en', theme: theme?.isLight ? 'light' : 'dark' });
    if (!paid || !alive.current) return;
    setBusy('confirm');
    const on = await waitUntil((d) => d.isPro && d.status !== 'past_due');
    say(on, on ? L('Ödemen onaylandı. Pro açıldı.', 'Payment confirmed. Pro is on.') : L('Ödemen alındı ama onayı henüz gelmedi. Pro birkaç dakika içinde kendiliğinden açılır; yeniden ödeme yapma.', 'Your payment was received but not confirmed yet. Pro turns on by itself in a few minutes; please do not pay again.'));
  };

  const buy = (plan) => run('pay', async () => {
    const res = await startCheckout(plan);
    if (!res.success) {
      if (res.code === 'ALREADY_SUBSCRIBED') await refreshSubscriptionStatus();
      say(false, res.message);
      return;
    }
    await pay(res.transactionId, offer.clientToken);
  });

  // Opened from one of Paddle's mails.
  useEffect(() => {
    if (offer.state !== 'ready') return;
    const id = takeLinkedPayment();
    if (id) run('pay', () => pay(id, offer.clientToken));
  }, [offer.state]);

  const change = (name, call, test, done) => run(name, async () => {
    const res = await call();
    if (!res.success) { say(false, res.message); return; }
    await waitUntil(test);
    say(true, done);
  });

  const day = (iso) => (iso ? new Date(iso).toLocaleDateString(effectiveUiLang || 'tr', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
  const status = user?.subscriptionStatus || 'none';
  const subscribed = user?.proProvider === 'paddle' && ['active', 'trialing', 'past_due', 'paused'].includes(status);
  const state = !subscribed ? (isPro ? L('Pro üyeliğin aktif.', 'Your Pro membership is active.') : L('Şu anda bir Pro aboneliğin yok.', 'You have no Pro subscription at the moment.'))
    : status === 'past_due' ? L('Son ödeme alınamadı. Pro’nun kapanmaması için kart bilgini güncelle.', 'The last payment failed. Update your card to keep Pro.')
      : status === 'paused' ? L('Ödeme alınamadığı için aboneliğin durduruldu.', 'Your subscription is paused because the payment failed.')
        : user?.proEndsAt ? L(`Aboneliğin iptal edildi. Pro ${day(user.proEndsAt)} tarihine kadar açık.`, `Your subscription is cancelled. Pro stays on until ${day(user.proEndsAt)}.`)
          : L(`Aboneliğin ${day(user?.proRenewsAt)} tarihinde yenilenecek.`, `Your subscription renews on ${day(user?.proRenewsAt)}.`);

  const perMonth = offer.plans && Object.fromEntries(offer.plans.map((p) => [p.id, p.amount / (p.id === 'year' ? 12 : 1)]));
  const saving = perMonth?.month > perMonth?.year ? Math.floor((1 - perMonth.year / perMonth.month) * 100) : 0;

  return {
    L, offer, load, saving, busy, notice, buy, isPro, subscribed, state,
    plan: user?.proPlan === 'year' ? L('Yıllık', 'Yearly') : user?.proPlan === 'month' ? L('Aylık', 'Monthly') : '',
    ending: Boolean(user?.proEndsAt), status,
    cancel: () => change('cancel', cancelSubscription, (d) => d.endsAt || !d.isPro, L('Aboneliğin iptal edildi. Dönem sonuna kadar Pro’yu kullanabilirsin.', 'Your subscription is cancelled. You can use Pro until the end of the period.')),
    keep: () => change('keep', keepSubscription, (d) => !d.endsAt, L('Aboneliğin devam edecek.', 'Your subscription will continue.')),
    portal: () => {
      // Opened at the click, or the browser would block it.
      const tab = Platform.OS === 'web' ? window.open('', '_blank') : null;
      return run('portal', async () => {
        const res = await openBillingPortal();
        if (res.success && res.url?.startsWith('https://')) { if (tab) { tab.opener = null; tab.location = res.url; } else window.location.assign(res.url); return; }
        tab?.close();
        say(false, res.message || L('Paddle sayfası açılamadı.', 'Paddle’s page could not be opened.'));
      });
    },
  };
}
