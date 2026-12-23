// src/utils/smoothClock.js — Zero-Stutter Single-Clock Native Animation Helpers
import { Animated, Easing } from 'react-native';

export const WAVE_STEPS = 60;
export const CLOCK_INPUT = Array.from({ length: WAVE_STEPS + 1 }, (_, i) => i / WAVE_STEPS);

/**
 * Starts a continuous linear 0->1 native-driver clock loop.
 * Uses pure linear progression so Android FrameBasedAnimationDriver never restarts sequences.
 */
export function startNativeClock(clockVal, durationMs = 3000) {
  clockVal.stopAnimation();
  clockVal.setValue(0);
  const loop = Animated.loop(
    Animated.timing(clockVal, {
      toValue: 1,
      duration: durationMs,
      easing: Easing.linear,
      useNativeDriver: true,
    })
  );
  loop.start();
  return loop;
}

/**
 * 61-point periodic sinusoidal interpolation driven by a 0->1 clock.
 * Requires integer freq so f(0) === f(1) and f'(0) === f'(1).
 */
export function sineWave(clock, { amp = 1, freq = 1, phase = 0, offset = 0, suffix = '' } = {}) {
  const out = [];
  for (let i = 0; i <= WAVE_STEPS; i++) {
    const t = i / WAVE_STEPS;
    const v = offset + amp * Math.sin(2 * Math.PI * freq * t + phase);
    out.push(suffix ? `${v.toFixed(3)}${suffix}` : Number(v.toFixed(4)));
  }
  out[WAVE_STEPS] = out[0];
  return clock.interpolate({ inputRange: CLOCK_INPUT, outputRange: out });
}

/**
 * Smooth cosine oscillation between [min, max] starting at min when phase = 0.
 */
export function pingPongEase(clock, { min = 0, max = 1, freq = 1, phase = 0, suffix = '' } = {}) {
  const mid = (min + max) / 2;
  const half = (max - min) / 2;
  const out = [];
  for (let i = 0; i <= WAVE_STEPS; i++) {
    const t = i / WAVE_STEPS;
    const v = mid - half * Math.cos(2 * Math.PI * freq * t + phase);
    out.push(suffix ? `${v.toFixed(3)}${suffix}` : Number(v.toFixed(4)));
  }
  out[WAVE_STEPS] = out[0];
  return clock.interpolate({ inputRange: CLOCK_INPUT, outputRange: out });
}

/**
 * Circularly wrapped periodic trajectory for expanding rings, floating notes, and sparkles.
 * Holds final state briefly while invisible so wrap-around is seamless.
 */
export function periodicPulse(clock, phase, span, evalFn, suffix = '') {
  const out = [];
  const holdEnd = Math.min(0.95, span + 0.08);
  for (let i = 0; i <= WAVE_STEPS; i++) {
    const t = i / WAVE_STEPS;
    const u = ((t - phase) % 1 + 1) % 1;
    let p = 0;
    let active = false;
    if (u <= span) {
      p = u / span;
      active = true;
    } else if (u <= holdEnd) {
      p = 1;
      active = false;
    }
    const raw = evalFn(p, active);
    out.push(suffix ? `${raw.toFixed(2)}${suffix}` : Number(raw.toFixed(4)));
  }
  out[WAVE_STEPS] = out[0];
  return clock.interpolate({ inputRange: CLOCK_INPUT, outputRange: out });
}

/**
 * Smooth cubic-eased periodic sweep (for clipped light sheens/rings).
 */
export function periodicSweep(clock, { from = -50, to = 120, phase = 0, span = 0.45 } = {}) {
  return periodicPulse(clock, phase, span, (p, active) => {
    if (!active && p === 0) return from;
    const eased = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
    return from + (to - from) * eased;
  });
}
