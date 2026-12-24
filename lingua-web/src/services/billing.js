// Pro subscriptions. Paddle collects the card in its own window; only our server can turn Pro on.
import { serverCall } from './accountApi';

const post = (path, body) => serverCall(`/billing${path}`, body, { session: true });
export const startCheckout = (plan) => post('/checkout', { plan });
export const cancelSubscription = () => post('/cancel');
export const keepSubscription = () => post('/keep');
export const openBillingPortal = () => post('/portal');

let plans = null;
export async function getPlans() {
  if (plans) return plans;
  const res = await serverCall('/billing/plans', null, { method: 'GET' });
  if (res.success) plans = res;
  return res;
}

// Paddle's mails (a failed payment, for example) lead to /app/pro?_ptxn=txn_… Read before the page address changes.
let linked = typeof window === 'undefined' ? '' : new URLSearchParams(window.location.search).get('_ptxn') || '';
export const takeLinkedPayment = () => { const id = /^txn_\w+$/.test(linked) ? linked : ''; linked = ''; return id; };

let ready = null;
let listener = () => {};
/** Paddle.js must always come from Paddle's own address. It is loaded only when somebody pays. */
function loadPaddle(token) {
  ready ||= new Promise((resolve, reject) => {
    const start = () => {
      try {
        window.Paddle.Environment.set('sandbox'); // test payments only, like the server
        window.Paddle.Initialize({ token, eventCallback: (event) => listener(event) });
        resolve(window.Paddle);
      } catch (err) { reject(err); }
    };
    if (window.Paddle) { start(); return; }
    const script = document.createElement('script');
    script.src = 'https://cdn.paddle.com/paddle/v2/paddle.js';
    script.onload = start;
    script.onerror = () => { script.remove(); reject(new Error('Paddle.js')); };
    document.head.appendChild(script);
  }).catch((err) => { ready = null; throw err; });
  return ready;
}

/** Resolves to true when the payment went through, false when the window was closed. */
export async function payInPaddle({ token, transactionId, locale, theme }) {
  const Paddle = await loadPaddle(token);
  return new Promise((resolve, reject) => {
    let paid = false;
    listener = (event) => {
      if (event?.name === 'checkout.completed') { paid = true; setTimeout(() => { Paddle.Checkout.close(); resolve(true); }, 2500); }
      if (event?.name === 'checkout.closed') resolve(paid);
      if (event?.name === 'checkout.error') reject(new Error('checkout.error'));
    };
    Paddle.Checkout.open({ transactionId, settings: { displayMode: 'overlay', theme, locale, allowLogout: false } });
  });
}
