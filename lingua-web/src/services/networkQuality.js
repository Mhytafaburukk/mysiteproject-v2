// src/services/networkQuality.js - Lightweight Network Speed Detector & Adaptive Mode State
import { useEffect, useState } from 'react';

const SLOW_RTT_MS = 1800;
const FAST_RTT_MS = 900;

let state = {
  isSlow: false,
  isOffline: false,
  lastRttMs: 0,
  probed: false,
};

const listeners = new Set();

function notify() {
  const snapshot = { ...state };
  listeners.forEach((cb) => {
    try {
      cb(snapshot);
    } catch (_) {}
  });
}

export function getNetworkQuality() {
  return { ...state };
}

export function subscribeNetworkQuality(cb) {
  if (typeof cb !== 'function') return () => {};
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function reportNetworkTiming(elapsedMs, failed = false) {
  let nextSlow = state.isSlow;
  let nextOffline = state.isOffline;

  if (failed) {
    nextSlow = true;
    nextOffline = true;
  } else if (typeof elapsedMs === 'number') {
    nextOffline = false;
    if (elapsedMs >= SLOW_RTT_MS) {
      nextSlow = true;
    } else if (elapsedMs <= FAST_RTT_MS) {
      nextSlow = false;
    }
  }

  if (
    nextSlow !== state.isSlow ||
    nextOffline !== state.isOffline ||
    !state.probed
  ) {
    state = {
      isSlow: nextSlow,
      isOffline: nextOffline,
      lastRttMs: typeof elapsedMs === 'number' ? Math.round(elapsedMs) : state.lastRttMs,
      probed: true,
    };
    notify();
  }
}

export async function probeNetworkSpeed({ timeoutMs = 4500 } = {}) {
  const proxyUrl = String(process.env.EXPO_PUBLIC_AI_PROXY_URL || '')
    .trim()
    .replace(/\/$/, '');
  const probeUrl = proxyUrl ? `${proxyUrl}/health` : 'https://clients3.google.com/generate_204';
  const startedAt = Date.now();
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const res = await fetch(probeUrl, {
      method: 'GET',
      signal: controller?.signal,
    });
    const elapsed = Date.now() - startedAt;
    if (timer) clearTimeout(timer);
    reportNetworkTiming(elapsed, !res.ok && res.status >= 500);
  } catch (_) {
    if (timer) clearTimeout(timer);
    reportNetworkTiming(timeoutMs, true);
  }
  return getNetworkQuality();
}

export function useNetworkQuality() {
  const [quality, setQuality] = useState(() => getNetworkQuality());

  useEffect(() => {
    setQuality(getNetworkQuality());
    return subscribeNetworkQuality(setQuality);
  }, []);

  return quality;
}
