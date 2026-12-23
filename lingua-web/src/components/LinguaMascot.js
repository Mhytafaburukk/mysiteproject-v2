// src/components/LinguaMascot.js — Unbroken Multi-Frame 3D Snow-White Bunny with 60-Step Native Sinusoidal Clock
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import {
  CLOCK_INPUT,
  WAVE_STEPS,
  startNativeClock,
  sineWave,
  periodicPulse,
} from '../utils/smoothClock';

const FRAMES = {
  heroIntro: require('../../assets/mascot_hero.png'),
  hero: [
    require('../../assets/mascot_hero.png'),
    require('../../assets/mascot_hero2.png'),
  ],
  celebrate: [
    require('../../assets/mascot_carrot_bite1.png'),
    require('../../assets/mascot_carrot_bite2.png'),
  ],
  amazed: [
    require('../../assets/mascot_amazed1.png'),
    require('../../assets/mascot_amazed2.png'),
  ],
  dance: [
    require('../../assets/mascot_dance1.png'),
    require('../../assets/mascot_dance2.png'),
  ],
  clap: [
    require('../../assets/mascot_clap1.png'),
    require('../../assets/mascot_clap2.png'),
  ],
  trophy: [
    require('../../assets/mascot_trophy1.png'),
    require('../../assets/mascot_trophy2.png'),
  ],
  crying: [
    require('../../assets/mascot_cry1.png'),
    require('../../assets/mascot_cry2.png'),
  ],
};

const PERIOD_MS = {
  hero: 3000,
  celebrate: 2200,
  amazed: 2600,
  dance: 2000,
  clap: 1800,
  trophy: 2600,
  crying: 1800,
};

export const CELEBRATION_VARIANTS = ['celebrate', 'amazed', 'dance', 'clap', 'trophy'];

export const pickRandomCelebrationVariant = () =>
  CELEBRATION_VARIANTS[Math.floor(Math.random() * CELEBRATION_VARIANTS.length)];

/**
 * Generates paired 61-point native opacity curves for two unbroken full-body bunny frames.
 * Uses power-eased overlap so summed alpha stays bright and opaque during transitions.
 */
function framePairOpacity(clock, fadeHalf = 0.04) {
  const out1 = [];
  const out2 = [];
  for (let i = 0; i <= WAVE_STEPS; i++) {
    const t = i / WAVE_STEPS;
    let a1 = 1;
    let a2 = 0;
    if (t <= 0.5 - fadeHalf) {
      a1 = 1;
      a2 = 0;
    } else if (t < 0.5) {
      const u = (t - (0.5 - fadeHalf)) / fadeHalf;
      a1 = Math.pow(Math.max(0, 1 - u), 0.65);
      a2 = Math.pow(Math.max(0, u), 0.65);
    } else if (t <= 1.0 - fadeHalf) {
      a1 = 0;
      a2 = 1;
    } else {
      const u = (t - (1.0 - fadeHalf)) / fadeHalf;
      a1 = Math.pow(Math.max(0, u), 0.65);
      a2 = Math.pow(Math.max(0, 1 - u), 0.65);
    }
    out1.push(Number(a1.toFixed(4)));
    out2.push(Number(a2.toFixed(4)));
  }
  out1[WAVE_STEPS] = out1[0];
  out2[WAVE_STEPS] = out2[0];
  return {
    frame1Opacity: clock.interpolate({ inputRange: CLOCK_INPUT, outputRange: out1 }),
    frame2Opacity: clock.interpolate({ inputRange: CLOCK_INPUT, outputRange: out2 }),
  };
}

/**
 * Foot-anchored native sway transform (positional and rotational motion only).
 */
function footPivotStyle(clock, size, { tx, ty, rot } = {}) {
  const dy = Number(((0.92 - 0.5) * size).toFixed(3));
  const transform = [
    { translateX: tx ? sineWave(clock, tx) : 0 },
    { translateY: ty ? sineWave(clock, { ...ty, offset: (ty.offset || 0) + dy }) : dy },
  ];
  if (rot) {
    transform.push({ rotate: sineWave(clock, { ...rot, suffix: 'deg' }) });
  }
  transform.push({ translateY: -dy });
  return { transform };
}

const SPARKLE_POS = [
  { angle: -135, r: 0.49, size: 15, color: '#FDE047', phase: 0.00 },
  { angle: -45,  r: 0.51, size: 17, color: '#38BDF8', phase: 0.17 },
  { angle: -165, r: 0.45, size: 13, color: '#FACC15', phase: 0.34 },
  { angle: -15,  r: 0.46, size: 14, color: '#A5F3FC', phase: 0.52 },
  { angle: -95,  r: 0.53, size: 12, color: '#FDE047', phase: 0.70 },
  { angle: 12,   r: 0.44, size: 13, color: '#7DD3FC', phase: 0.85 },
];

const MUSIC_NOTES = [
  { side: 'L', name: 'musical-note',  color: '#38BDF8', driftX: -24, driftY: -44, rotMax: -18, phase: 0.00, size: 16 },
  { side: 'R', name: 'musical-notes', color: '#818CF8', driftX:  26, driftY: -46, rotMax:  16, phase: 0.25, size: 17 },
  { side: 'L', name: 'musical-notes', color: '#22D3EE', driftX: -18, driftY: -38, rotMax: -14, phase: 0.50, size: 14 },
  { side: 'R', name: 'musical-note',  color: '#F472B6', driftX:  20, driftY: -40, rotMax:  18, phase: 0.75, size: 15 },
];

const TROPHY_GLINTS = [
  { x: 0.12, y: 0.16, color: '#FDE047', size: 15, phase: 0.05 },
  { x: 0.29, y: 0.08, color: '#FBBF24', size: 17, phase: 0.28 },
  { x: 0.06, y: 0.31, color: '#FEF08A', size: 13, phase: 0.54 },
  { x: 0.75, y: 0.22, color: '#FDE047', size: 14, phase: 0.76 },
];

export default function LinguaMascot({
  variant = 'hero',
  entrance = 'float',
  size = 148,
  proAura = false,
  animate = true,
  style,
}) {
  const [resolvedVariant, setResolvedVariant] = useState(() =>
    variant === 'random' ? pickRandomCelebrationVariant() : variant
  );

  useEffect(() => {
    if (variant === 'random') {
      setResolvedVariant(pickRandomCelebrationVariant());
    } else {
      setResolvedVariant(variant);
    }
  }, [variant]);

  const clock = useRef(new Animated.Value(0)).current;
  const enterAnim = useRef(new Animated.Value(entrance === 'dropIn' && animate ? 0 : 1)).current;
  const carrotIntro = useRef(new Animated.Value(resolvedVariant === 'celebrate' && animate ? 0 : 1)).current;

  useEffect(() => {
    if (!animate) {
      clock.stopAnimation();
      clock.setValue(0);
      enterAnim.setValue(1);
      carrotIntro.setValue(1);
      return;
    }

    const periodMs = PERIOD_MS[resolvedVariant] || PERIOD_MS.hero;
    const loop = startNativeClock(clock, periodMs);

    enterAnim.setValue(0);
    const enterSeq = Animated.timing(enterAnim, {
      toValue: 1,
      duration: entrance === 'dropIn' ? 440 : 320,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    enterSeq.start();

    let carrotSeq = null;
    if (resolvedVariant === 'celebrate') {
      carrotIntro.setValue(0);
      carrotSeq = Animated.sequence([
        Animated.delay(220),
        Animated.timing(carrotIntro, {
          toValue: 1,
          duration: 340,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]);
      carrotSeq.start();
    } else {
      carrotIntro.setValue(1);
    }

    return () => {
      loop.stop();
      enterSeq.stop();
      if (carrotSeq) carrotSeq.stop();
    };
  }, [animate, entrance, resolvedVariant, clock, enterAnim, carrotIntro]);

  const unit = size / 512;

  const motions = useMemo(() => {
    const swap = framePairOpacity(clock, 0.04);

    const sways = {
      hero: footPivotStyle(clock, size, {
        ty: { amp: 2.5 * unit, freq: 1 },
        rot: { amp: 1.6, freq: 1 },
      }),
      celebrate: footPivotStyle(clock, size, {
        ty: { amp: 2.5 * unit, freq: 2 },
        rot: { amp: 1.5, freq: 1 },
      }),
      amazed: footPivotStyle(clock, size, {
        ty: { amp: 3.0 * unit, freq: 2 },
        rot: { amp: 1.8, freq: 1 },
      }),
      dance: footPivotStyle(clock, size, {
        ty: { amp: 2.5 * unit, freq: 2 },
      }),
      clap: footPivotStyle(clock, size, {
        ty: { amp: 3.0 * unit, freq: 2 },
        rot: { amp: 1.5, freq: 1 },
      }),
      trophy: footPivotStyle(clock, size, {
        ty: { amp: 3.0 * unit, freq: 2 },
        rot: { amp: 2.0, freq: 1 },
      }),
      crying: footPivotStyle(clock, size, {
        ty: { amp: 4.0 * unit, freq: 1 },
        rot: { amp: 1.6, freq: 1 },
      }),
    };

    const notes = MUSIC_NOTES.map((cfg) => ({
      ...cfg,
      opacity: periodicPulse(clock, cfg.phase, 0.68, (p, active) =>
        !active ? 0 : Math.sin(Math.PI * p) * 0.95
      ),
      translateY: periodicPulse(clock, cfg.phase, 0.68, (p) => cfg.driftY * unit * p),
      translateX: periodicPulse(clock, cfg.phase, 0.68, (p) =>
        cfg.driftX * unit * Math.sin(p * Math.PI * 0.85)
      ),
      rotate: periodicPulse(clock, cfg.phase, 0.68, (p) => cfg.rotMax * Math.sin(p * Math.PI), 'deg'),
    }));

    const sparkles = SPARKLE_POS.map((sp) => ({
      ...sp,
      opacity: periodicPulse(clock, sp.phase, 0.72, (p, active) =>
        !active ? 0 : Math.sin(Math.PI * p)
      ),
      rotate: periodicPulse(clock, sp.phase, 0.72, (p) => 24 * p, 'deg'),
    }));

    const clapGlintOpacity = periodicPulse(clock, 0.48, 0.42, (p, active) =>
      !active ? 0 : Math.sin(Math.PI * p)
    );

    const trophyGlints = TROPHY_GLINTS.map((tg) => ({
      ...tg,
      opacity: periodicPulse(clock, tg.phase, 0.70, (p, active) =>
        !active ? 0 : Math.sin(Math.PI * p)
      ),
    }));

    const teardrops = [
      { x: 0.36, y: 0.37, phase: 0.0, color: '#38bdf8' },
      { x: 0.58, y: 0.37, phase: 0.35, color: '#60a5fa' },
      { x: 0.38, y: 0.39, phase: 0.65, color: '#7dd3fc' },
      { x: 0.56, y: 0.39, phase: 0.85, color: '#38bdf8' },
    ].map((td) => ({
      ...td,
      opacity: periodicPulse(clock, td.phase, 0.78, (p, active) =>
        !active ? 0 : Math.sin(Math.PI * p) * 0.95
      ),
      translateY: periodicPulse(clock, td.phase, 0.78, (p) => 38 * unit * p),
    }));

    const auraOpacity = sineWave(clock, { amp: 0.16, freq: 1, offset: 0.50 });

    return { swap, sways, notes, sparkles, clapGlintOpacity, trophyGlints, teardrops, auraOpacity };
  }, [clock, size, unit]);

  const enterTransform = useMemo(() => {
    if (entrance === 'dropIn') {
      return {
        opacity: enterAnim.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, 1, 1] }),
        transform: [
          {
            translateY: enterAnim.interpolate({
              inputRange: [0, 1],
              outputRange: [-size * 0.60, 0],
            }),
          },
        ],
      };
    }
    return { opacity: enterAnim };
  }, [enterAnim, entrance, size]);

  const activeKey = FRAMES[resolvedVariant] ? resolvedVariant : 'hero';
  const [frame1Src, frame2Src] = FRAMES[activeKey];
  const bodySway = motions.sways[activeKey] || motions.sways.hero;
  const fullLayer = { position: 'absolute', top: 0, left: 0, width: size, height: size, overflow: 'visible' };
  const spriteStyle = { position: 'absolute', top: 0, left: 0, width: size, height: size };

  const heroIntroOpacity = carrotIntro.interpolate({ inputRange: [0, 0.55, 1], outputRange: [1, 0, 0] });
  const carrotStageOpacity = carrotIntro.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1] });
  const carrotPullY = carrotIntro.interpolate({ inputRange: [0, 1], outputRange: [size * 0.08, 0] });

  const renderFrames = () => {
    if (activeKey === 'celebrate') {
      return (
        <View style={fullLayer}>
          <Animated.View style={[fullLayer, bodySway]} renderToHardwareTextureAndroid>
            <Animated.Image
              source={FRAMES.heroIntro}
              style={[spriteStyle, { opacity: heroIntroOpacity }]}
              resizeMode="contain"
            />
            <Animated.View
              style={[
                fullLayer,
                { opacity: carrotStageOpacity, transform: [{ translateY: carrotPullY }] },
              ]}
            >
              <Animated.Image
                source={frame1Src}
                style={[spriteStyle, { opacity: motions.swap.frame1Opacity }]}
                resizeMode="contain"
              />
              <Animated.Image
                source={frame2Src}
                style={[spriteStyle, { opacity: motions.swap.frame2Opacity }]}
                resizeMode="contain"
              />
            </Animated.View>
          </Animated.View>
        </View>
      );
    }

    return (
      <View style={fullLayer}>
        <Animated.View style={[fullLayer, bodySway]} renderToHardwareTextureAndroid>
          <Animated.Image
            source={frame1Src}
            style={[spriteStyle, { opacity: motions.swap.frame1Opacity }]}
            resizeMode="contain"
          />
          <Animated.Image
            source={frame2Src}
            style={[spriteStyle, { opacity: motions.swap.frame2Opacity }]}
            resizeMode="contain"
          />
        </Animated.View>

        {activeKey === 'amazed' &&
          motions.sparkles.map((sp, idx) => {
            const rad = (sp.angle * Math.PI) / 180;
            const cx = size * 0.5 + Math.cos(rad) * size * sp.r - 8;
            const cy = size * 0.46 + Math.sin(rad) * size * sp.r - 8;
            return (
              <Animated.View
                key={`sp-${idx}`}
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: cx,
                  top: cy,
                  opacity: sp.opacity,
                  transform: [{ rotate: sp.rotate }],
                }}
              >
                <Ionicons name="sparkles" size={sp.size} color={sp.color} />
              </Animated.View>
            );
          })}

        {activeKey === 'dance' &&
          motions.notes.map((n, idx) => (
            <Animated.View
              key={`note-${idx}`}
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: n.side === 'L' ? size * 0.16 : size * 0.78,
                top: n.side === 'L' ? size * 0.40 : size * 0.38,
                opacity: n.opacity,
                transform: [
                  { translateX: n.translateX },
                  { translateY: n.translateY },
                  { rotate: n.rotate },
                ],
              }}
            >
              <Ionicons name={n.name} size={Math.max(12, Math.round(n.size * (size / 150)))} color={n.color} />
            </Animated.View>
          ))}

        {activeKey === 'clap' && (
          <Animated.View
            pointerEvents="none"
            style={{ position: 'absolute', left: size * 0.46, top: size * 0.56, opacity: motions.clapGlintOpacity }}
          >
            <Ionicons name="sparkles" size={Math.max(14, Math.round(size * 0.12))} color="#FDE047" />
          </Animated.View>
        )}

        {activeKey === 'trophy' &&
          motions.trophyGlints.map((tg, idx) => (
            <Animated.View
              key={`tg-${idx}`}
              pointerEvents="none"
              style={{ position: 'absolute', left: size * tg.x, top: size * tg.y, opacity: tg.opacity }}
            >
              <Ionicons name="star" size={Math.max(11, Math.round(tg.size * (size / 150)))} color={tg.color} />
            </Animated.View>
          ))}
      </View>
    );
  };

  return (
    <Animated.View
      style={[
        styles.wrapper,
        { width: size, height: size },
        enterTransform,
        style,
      ]}
    >
      {proAura && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.auraRing,
            {
              width: size * 1.12,
              height: size * 1.12,
              borderRadius: size * 0.56,
              opacity: motions.auraOpacity,
            },
          ]}
        >
          <LinearGradient
            colors={['rgba(56,189,248,0.28)', 'rgba(139,92,246,0.18)', 'rgba(16,185,129,0.06)']}
            style={StyleSheet.absoluteFill}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
          />
        </Animated.View>
      )}
      {renderFrames()}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  auraRing: {
    position: 'absolute',
    overflow: 'hidden',
  },
});
