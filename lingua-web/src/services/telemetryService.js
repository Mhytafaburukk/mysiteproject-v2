// src/services/telemetryService.js - Sentry-Compatible Crash Reporting + Core Product Analytics Events
import { Platform } from 'react-native';
import Storage from './storage';
import { auth } from './firebase';

const ANALYTICS_QUEUE_KEY = '@lingua_analytics_events_v1';
const FIRST_SEEN_KEY = '@lingua_first_seen_ts_v1';
const ONCE_PREFIX = '@lingua_event_once_';
const MAX_LOCAL_EVENTS = 150;

export const ANALYTICS_EVENTS = Object.freeze({
  ONBOARDING_COMPLETE: 'onboarding_complete',
  PLACEMENT_COMPLETE: 'placement_complete',
  FIRST_SCENARIO_COMPLETE: 'first_scenario_complete',
  PAYWALL_VIEW: 'paywall_view',
  PURCHASE_START: 'purchase_start',
  PURCHASE_SUCCESS: 'purchase_success',
  D1_RETURN: 'd1_return',
});

let initialized = false;
let parsedSentryDsn = null;

function parseSentryDsn(rawDsn) {
  const clean = String(rawDsn || '').trim();
  if (!clean) return null;
  const match = clean.match(/^https?:\/\/([^@]+)@([^/]+)\/(\d+)$/);
  if (!match) return null;
  return {
    publicKey: match[1],
    host: match[2],
    projectId: match[3],
    storeUrl: `https://${match[2]}/api/${match[3]}/store/`,
  };
}

async function sendToSentry(error, context = {}) {
  if (!parsedSentryDsn) return;
  try {
    const payload = {
      platform: 'javascript',
      level: 'error',
      timestamp: Math.floor(Date.now() / 1000),
      environment: __DEV__ ? 'development' : 'production',
      tags: {
        os: Platform.OS,
        osVersion: String(Platform.Version || ''),
        ...(context.tags || {}),
      },
      extra: {
        uid: auth?.currentUser?.uid || null,
        ...context,
      },
      exception: {
        values: [
          {
            type: error?.name || 'Error',
            value: String(error?.message || error || 'Unknown JS error').slice(0, 500),
            stacktrace: error?.stack
              ? {
                  frames: String(error.stack)
                    .split('\n')
                    .slice(0, 12)
                    .map((line) => ({ filename: line.trim() })),
                }
              : undefined,
          },
        ],
      },
    };

    await fetch(parsedSentryDsn.storeUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${parsedSentryDsn.publicKey}, sentry_client=lingua-rn/1.0`,
      },
      body: JSON.stringify(payload),
    }).catch(() => {});
  } catch (_) {}
}

async function postEventToBackend(eventRecord) {
  const proxyUrl = String(process.env.EXPO_PUBLIC_AI_PROXY_URL || '').trim().replace(/\/$/, '');
  if (!proxyUrl) return;
  try {
    const headers = { 'Content-Type': 'application/json' };
    const secret = String(process.env.EXPO_PUBLIC_AI_PROXY_SECRET || '').trim();
    if (secret) headers['X-App-Secret'] = secret;
    if (auth?.currentUser && typeof auth.currentUser.getIdToken === 'function') {
      const token = await auth.currentUser.getIdToken().catch(() => '');
      if (token) headers.Authorization = `Bearer ${token}`;
    }
    await fetch(`${proxyUrl}/api/telemetry/event`, {
      method: 'POST',
      headers,
      body: JSON.stringify(eventRecord),
    }).catch(() => {});
  } catch (_) {}
}

export const TelemetryService = {
  EVENTS: ANALYTICS_EVENTS,

  init() {
    if (initialized) return;
    initialized = true;
    parsedSentryDsn = parseSentryDsn(process.env.EXPO_PUBLIC_SENTRY_DSN || '');

    // Install global JS error reporter (preserves previous React Native ErrorUtils handler)
    try {
      const errorUtils = global?.ErrorUtils;
      if (errorUtils && typeof errorUtils.getGlobalHandler === 'function') {
        const previousHandler = errorUtils.getGlobalHandler();
        errorUtils.setGlobalHandler((error, isFatal) => {
          TelemetryService.captureException(error, { isFatal: Boolean(isFatal) });
          if (typeof previousHandler === 'function') {
            previousHandler(error, isFatal);
          }
        });
      }
    } catch (_) {}
  },

  captureException(error, context = {}) {
    const record = {
      type: 'exception',
      name: error?.name || 'Error',
      message: String(error?.message || error || 'Unknown error').slice(0, 300),
      isFatal: Boolean(context?.isFatal),
      platform: Platform.OS,
      ts: new Date().toISOString(),
    };
    sendToSentry(error, context);
    postEventToBackend(record);
  },

  async trackEvent(eventName, props = {}) {
    const cleanName = String(eventName || '').trim();
    if (!cleanName) return;

    const record = {
      type: 'event',
      event: cleanName,
      props,
      platform: Platform.OS,
      uid: auth?.currentUser?.uid || null,
      ts: new Date().toISOString(),
    };

    try {
      const existing = (await Storage.get(ANALYTICS_QUEUE_KEY, [])) || [];
      const next = [...existing.slice(-(MAX_LOCAL_EVENTS - 1)), record];
      await Storage.set(ANALYTICS_QUEUE_KEY, next);
    } catch (_) {}

    postEventToBackend(record);
  },

  async trackOnce(eventName, props = {}) {
    const key = `${ONCE_PREFIX}${eventName}`;
    try {
      const already = await Storage.get(key, false);
      if (already) return false;
      await Storage.set(key, true);
    } catch (_) {}
    await this.trackEvent(eventName, props);
    return true;
  },

  /**
   * Records first launch timestamp and fires `d1_return` once when the user returns 18h-72h later.
   */
  async checkAndTrackD1Return() {
    try {
      const now = Date.now();
      const firstSeen = await Storage.get(FIRST_SEEN_KEY, null);
      if (!firstSeen) {
        await Storage.set(FIRST_SEEN_KEY, now);
        return false;
      }
      const elapsedHours = (now - Number(firstSeen)) / (1000 * 60 * 60);
      if (elapsedHours >= 18 && elapsedHours <= 72) {
        return await this.trackOnce(ANALYTICS_EVENTS.D1_RETURN, {
          hoursSinceFirstOpen: Math.round(elapsedHours),
        });
      }
    } catch (_) {}
    return false;
  },

  async getRecentEvents() {
    try {
      return (await Storage.get(ANALYTICS_QUEUE_KEY, [])) || [];
    } catch (_) {
      return [];
    }
  },
};

export default TelemetryService;
