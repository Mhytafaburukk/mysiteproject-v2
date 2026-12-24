// Builds the Express app. Everything external comes in as an argument, so tests can replace it.
const path = require('node:path');
const cors = require('cors');
const express = require('express');
const helmet = require('helmet');
const logger = require('./logger');
const { ApiError, clientIp, route } = require('./http');
const { createAccountRouter } = require('./account');
const { createAiRouter } = require('./ai');
const { createAuth } = require('./auth');
const { createBilling } = require('./billing');
const { createChallenges } = require('./challenges');
const { validateEmailAddress } = require('./emailValidator');
const { createLimits } = require('./limits');
const { createMailer } = require('./mailer');
const { createFirestoreReportStore } = require('./reportStore');
const { createSignupRouter } = require('./signup');
const { createProfiles, createSocialRouter } = require('./social');
const { createTrialStore } = require('./trialStore');

const TELEMETRY = new Set(['onboarding_complete', 'placement_complete', 'first_scenario_complete', 'paywall_view', 'purchase_start', 'purchase_success', 'd1_return']);

function createApp({ config, db, adminAuth, fetchImpl = fetch, validateEmail = validateEmailAddress, now = Date.now, env = process.env }) {
  const app = express();
  const json = express.json({ limit: '256kb' });
  const limits = createLimits({ db, secret: config.hashSecret, now });
  const auth = createAuth({ adminAuth });
  const billing = createBilling({ db, adminAuth, config, auth, fetchImpl, now });
  const profiles = createProfiles({ db });
  const challenges = createChallenges({ db, config, limits, now, mailer: createMailer({ config, fetchImpl }) });
  const trials = createTrialStore({ getFirestore: () => db, trialLimit: Number(env.FREE_PRACTICE_TRIAL_LIMIT) || 4 });
  const social = createSocialRouter({ db, auth, profiles, now, reports: createFirestoreReportStore({ getFirestore: () => db, nowFn: now }) });

  app.set('trust proxy', 1);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(logger.requestMiddleware);

  // Browsers may call the API from the web app and the local test address only.
  app.use('/api', (req, _res, next) => {
    const origin = req.get('origin');
    next(origin && !config.allowedOrigins.includes(origin) ? new ApiError(403, 'ORIGIN_NOT_ALLOWED', 'Bu adresten erişime izin verilmiyor.') : undefined);
  });
  app.use(cors({ origin: config.allowedOrigins, maxAge: 600 }));
  app.use('/api', (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });

  app.get('/health', (_req, res) => res.json({ ok: true, service: 'lingua-web-server' }));
  app.get('/privacy', (_req, res) => res.sendFile(path.join(__dirname, '..', 'pages', 'privacy.html')));
  app.use('/assets/mascot', express.static(path.join(__dirname, '..', 'assets'), { index: false, maxAge: '1d' }));

  app.post('/api/billing/webhook', ...billing.webhook); // checks the signature of the raw body
  app.use('/api/ai', createAiRouter({ db, config, auth, billing, trials, fetchImpl, now, env })); // has its own body limits
  app.use('/api', json);
  app.use('/api/billing', billing.router);
  app.use('/api/signup', createSignupRouter({ db, adminAuth, config, challenges, limits, validateEmail, now, onNewProfile: social.refreshCommunity }));
  app.use('/api', createAccountRouter({ db, adminAuth, config, challenges, limits, validateEmail, auth, billing, profiles, fetchImpl, now }));
  app.use('/api', social.router);

  // Open to visitors without an account, so it is limited per address and stores nothing but known events.
  const telemetry = new Map();
  app.post('/api/telemetry/event', route(async (req, res) => {
    const slot = `${clientIp(req)}|${Math.floor(now() / 60_000)}`;
    if (telemetry.size > 2000) telemetry.clear();
    telemetry.set(slot, (telemetry.get(slot) || 0) + 1);
    if (telemetry.get(slot) > 30) throw new ApiError(429, 'TOO_MANY_REQUESTS', 'Çok fazla istek.');
    const { type, event, name, message, platform } = req.body || {};
    if (type === 'exception') logger.warn('client_exception', { name: String(name || 'Error').slice(0, 64), detail: String(message || '').slice(0, 240), platform: String(platform || '').slice(0, 20) });
    else if (TELEMETRY.has(event)) logger.info('analytics_event', { name: event, platform: String(platform || '').slice(0, 20) });
    else throw new ApiError(400, 'UNKNOWN_EVENT', 'Bilinmeyen olay.');
    res.status(202).json({ ok: true });
  }));

  app.use((_req, _res, next) => next(new ApiError(404, 'NOT_FOUND', 'Bulunamadı.')));
  app.use((err, req, res, _next) => {
    if (err instanceof ApiError) {
      if (err.extra.retryAfterSec) res.setHeader('Retry-After', String(err.extra.retryAfterSec));
      return res.status(err.status).json({ ok: false, code: err.code, error: err.message, ...err.extra });
    }
    if (err?.type === 'entity.too.large') return res.status(413).json({ ok: false, code: 'PAYLOAD_TOO_LARGE', error: 'İstek boyutu izin verilen sınırı aşıyor.' });
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ ok: false, code: 'INVALID_JSON', error: 'Geçersiz istek.' });
    logger.error('unhandled_error', { reqId: req.reqId, path: req.path, name: err?.name, reason: err?.code || null, detail: err?.message });
    return res.status(500).json({ ok: false, code: 'SERVER_ERROR', error: 'Sunucu hatası. Lütfen tekrar deneyin.' });
  });
  return app;
}

module.exports = { createApp };
