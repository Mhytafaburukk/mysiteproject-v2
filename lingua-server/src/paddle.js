// Paddle Billing over its REST API. Card data never reaches this server: Paddle's own window collects it.
// https://developer.paddle.com/api-reference
const crypto = require('node:crypto');

const SANDBOX = 'https://sandbox-api.paddle.com';
const TOLERANCE_SEC = 60; // Paddle signs each delivery; a free Render server may need most of this to wake up

/** Settings, or null while they are incomplete. Test (sandbox) values only, so nobody can be charged by accident. */
function paddleConfig(value) {
  const c = {
    apiKey: value('PADDLE_API_KEY'), webhookSecret: value('PADDLE_WEBHOOK_SECRET'), clientToken: value('PADDLE_CLIENT_TOKEN'),
    prices: { month: value('PADDLE_PRICE_MONTHLY'), year: value('PADDLE_PRICE_YEARLY') },
  };
  const missing = [];
  if (!c.apiKey.startsWith('pdl_sdbx_')) missing.push('PADDLE_API_KEY');
  if (!c.webhookSecret.startsWith('pdl_ntfset_')) missing.push('PADDLE_WEBHOOK_SECRET');
  if (!c.clientToken.startsWith('test_')) missing.push('PADDLE_CLIENT_TOKEN');
  if (!c.prices.month.startsWith('pri_')) missing.push('PADDLE_PRICE_MONTHLY');
  if (!c.prices.year.startsWith('pri_')) missing.push('PADDLE_PRICE_YEARLY');
  return { paddle: missing.length ? null : c, paddleMissing: missing };
}

/** Header "ts=…;h1=…"; there can be more than one h1 while the secret is being changed. */
function validSignature({ header, raw, secret, now }) {
  const parts = String(header || '').split(';').map((p) => p.split('='));
  const ts = parts.find(([k]) => k === 'ts')?.[1] || '';
  if (!/^\d{1,12}$/.test(ts) || !Buffer.isBuffer(raw) || Math.abs(now / 1000 - Number(ts)) > TOLERANCE_SEC) return false;
  const want = crypto.createHmac('sha256', secret).update(`${ts}:`).update(raw).digest();
  return parts.filter(([k]) => k === 'h1').some(([, h]) => {
    const got = Buffer.from(String(h || ''), 'hex');
    return got.length === want.length && crypto.timingSafeEqual(got, want);
  });
}

function createPaddle({ settings, fetchImpl }) {
  /** Returns data, or throws { status, code } with Paddle's own error code. */
  async function call(method, path, body) {
    let res;
    try {
      res = await fetchImpl(SANDBOX + path, {
        method,
        headers: { Authorization: `Bearer ${settings.apiKey}`, 'Paddle-Version': '1', ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(12000),
      });
    } catch { throw Object.assign(new Error('Paddle unreachable'), { paddle: 'NETWORK' }); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error('Paddle refused'), { paddle: String(data?.error?.code || res.status) });
    return data.data;
  }
  return {
    preview: (address) => call('POST', '/pricing-preview', { items: Object.values(settings.prices).map((price_id) => ({ price_id, quantity: 1 })), ...address }),
    createTransaction: (priceId, customData) => call('POST', '/transactions', { items: [{ price_id: priceId, quantity: 1 }], collection_mode: 'automatic', custom_data: customData }),
    cancel: (id, when) => call('POST', `/subscriptions/${encodeURIComponent(id)}/cancel`, { effective_from: when }),
    keep: (id) => call('PATCH', `/subscriptions/${encodeURIComponent(id)}`, { scheduled_change: null }),
    portal: (customerId, subscriptionId) => call('POST', `/customers/${encodeURIComponent(customerId)}/portal-sessions`, { subscription_ids: [subscriptionId] }),
  };
}

module.exports = { createPaddle, paddleConfig, validSignature };
