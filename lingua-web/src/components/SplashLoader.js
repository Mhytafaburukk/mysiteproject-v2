// src/components/SplashLoader.js - Kinetic Sonic Launch Screen for Lingua
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '../context/ThemeContext';
import { startNativeClock, pingPongEase, periodicPulse, periodicSweep } from '../utils/smoothClock';
import { useFullPage } from '../hooks/useWebLayout';

const WAVE_HEIGHTS = [12, 22, 16, 26, 14];

export default function SplashLoader({ ready, onFinish, durationMs = 1750, slowNetworkNotice = '' }) {
  useFullPage(); // [web]
  const { width, height } = useWindowDimensions();
  const { theme } = useTheme();
  const isLight = Boolean(theme?.isLight);
  const [minTimeDone, setMinTimeDone] = useState(false);
  const finishedRef = useRef(false);

  const iconScale = useRef(new Animated.Value(0.68)).current;
  const iconOpacity = useRef(new Animated.Value(0)).current;
  const iconTranslateY = useRef(new Animated.Value(22)).current;

  const textOpacity = useRef(new Animated.Value(0)).current;
  const textTranslateY = useRef(new Animated.Value(16)).current;

  const splashClock = useRef(new Animated.Value(0)).current;

  const containerOpacity = useRef(new Animated.Value(1)).current;
  const containerScale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(iconScale, {
        toValue: 1,
        damping: 13,
        stiffness: 185,
        mass: 0.85,
        useNativeDriver: true,
      }),
      Animated.spring(iconTranslateY, {
        toValue: 0,
        damping: 15,
        stiffness: 175,
        useNativeDriver: true,
      }),
      Animated.timing(iconOpacity, {
        toValue: 1,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();

    Animated.sequence([
      Animated.delay(170),
      Animated.parallel([
        Animated.timing(textOpacity, {
          toValue: 1,
          duration: 460,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.spring(textTranslateY, {
          toValue: 0,
          damping: 17,
          stiffness: 195,
          useNativeDriver: true,
        }),
      ]),
    ]).start();

    const loop = startNativeClock(splashClock, 3200);

    const timer = setTimeout(() => {
      setMinTimeDone(true);
    }, durationMs);

    return () => {
      clearTimeout(timer);
      loop.stop();
    };
  }, []);

  useEffect(() => {
    if (!minTimeDone || !ready || finishedRef.current) return;
    finishedRef.current = true;

    Animated.parallel([
      Animated.timing(containerOpacity, {
        toValue: 0,
        duration: 360,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(containerScale, {
        toValue: 1.06,
        duration: 360,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(() => {
      if (onFinish) onFinish();
    });
  }, [minTimeDone, ready, onFinish]);

  const glowScale = pingPongEase(splashClock, { min: 0.92, max: 1.22, freq: 1 });
  const glowOpacity = pingPongEase(splashClock, { min: 0.22, max: 0.56, freq: 1 });

  const ring1Scale = periodicPulse(splashClock, 0, 0.72, (p) => 0.95 + (1.42 - 0.95) * (1 - Math.pow(1 - p, 3)));
  const ring1Opacity = periodicPulse(splashClock, 0, 0.72, (p, active) => !active ? 0 : 0.48 * (1 - p));

  const ring2Scale = periodicPulse(splashClock, 0.5, 0.72, (p) => 0.95 + (1.48 - 0.95) * (1 - Math.pow(1 - p, 3)));
  const ring2Opacity = periodicPulse(splashClock, 0.5, 0.72, (p, active) => !active ? 0 : 0.40 * (1 - p));

  const spinInterpolate = splashClock.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const shimmerX = periodicSweep(splashClock, { from: -80, to: 164, phase: 0.05, span: 0.52 });
  const waveAnims = WAVE_HEIGHTS.map((_, idx) =>
    pingPongEase(splashClock, { min: 0.30, max: 1.0, freq: 3, phase: idx * 0.95 })
  );

  return (
    <Animated.View
      style={[
        styles.overlay,
        {
          width,
          height,
          opacity: containerOpacity,
          transform: [{ scale: containerScale }],
        },
      ]}
    >
      <LinearGradient
        colors={isLight ? [theme.background, theme.surfaceTint1, theme.background] : ['#172a5c', '#0b132b', '#050811']}
        locations={[0, 0.45, 1]}
        style={[styles.gradient, { width, height }]}
      >
        <View style={styles.centerBlock}>
          <View style={styles.emblemStage}>
            <Animated.View
              style={[
                styles.glowHalo,
                {
                  opacity: glowOpacity,
                  transform: [{ scale: glowScale }],
                },
              ]}
            />
            <Animated.View
              style={[
                styles.orbitalRing,
                {
                  opacity: ring1Opacity,
                  transform: [{ scale: ring1Scale }],
                },
              ]}
            />
            <Animated.View
              style={[
                styles.orbitalRingSecondary,
                {
                  opacity: ring2Opacity,
                  transform: [{ scale: ring2Scale }],
                },
              ]}
            />
            <Animated.View
              style={[
                styles.orbitArc,
                { transform: [{ rotate: spinInterpolate }] },
              ]}
            />
            <Animated.View
              style={[
                styles.iconCard,
                {
                  opacity: iconOpacity,
                  transform: [{ scale: iconScale }, { translateY: iconTranslateY }],
                },
              ]}
            >
              <Image
                source={require('../../assets/icon.png')}
                style={styles.iconImage}
                resizeMode="cover"
              />
            </Animated.View>
          </View>

          <Animated.View
            style={[
              styles.wordmarkWrap,
              {
                opacity: textOpacity,
                transform: [{ translateY: textTranslateY }],
              },
            ]}
          >
            <Text style={[styles.brandWordmark, isLight && { color: theme.textPrimary }]}>Lingua</Text>
            <Text style={[styles.brandMicro, isLight && { color: theme.accentStrong }]}>SPEAK BEYOND BORDERS.</Text>

            <View style={styles.waveRow}>
              {WAVE_HEIGHTS.map((h, idx) => (
                <Animated.View
                  key={`wave_${idx}`}
                  style={[
                    styles.waveBar,
                    {
                      height: h,
                      transform: [{ scaleY: waveAnims[idx] }],
                    },
                  ]}
                />
              ))}
            </View>
          </Animated.View>
        </View>

        <View style={styles.bottomWrap}>
          <View style={styles.progressTrack}>
            <Animated.View
              style={[
                styles.shimmerBeamWrap,
                { transform: [{ translateX: shimmerX }] },
              ]}
            >
              <LinearGradient
                colors={['transparent', '#38bdf8', '#a78bfa', 'transparent']}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={styles.shimmerBeam}
              />
            </Animated.View>
          </View>
        </View>
      </LinearGradient>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: '100%',
    height: '100%',
    alignSelf: 'stretch',
    zIndex: 999,
  },
  gradient: {
    flex: 1,
    width: '100%',
    height: '100%',
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 72,
  },
  centerBlock: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emblemStage: {
    width: 176,
    height: 176,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  glowHalo: {
    position: 'absolute',
    width: 152,
    height: 152,
    borderRadius: 76,
    backgroundColor: '#38bdf8',
  },
  orbitalRing: {
    position: 'absolute',
    width: 124,
    height: 124,
    borderRadius: 36,
    borderWidth: 1.5,
    borderColor: 'rgba(147, 197, 253, 0.55)',
  },
  orbitalRingSecondary: {
    position: 'absolute',
    width: 124,
    height: 124,
    borderRadius: 36,
    borderWidth: 1.2,
    borderColor: 'rgba(167, 139, 250, 0.5)',
  },
  orbitArc: {
    position: 'absolute',
    width: 132,
    height: 132,
    borderRadius: 66,
    borderWidth: 2,
    borderTopColor: '#38bdf8',
    borderRightColor: '#a78bfa',
    borderBottomColor: 'transparent',
    borderLeftColor: 'transparent',
  },
  iconCard: {
    width: 104,
    height: 104,
    borderRadius: 28,
    padding: 1,
    backgroundColor: 'rgba(56, 189, 248, 0.25)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.35)',
    shadowColor: '#38bdf8',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.45,
    shadowRadius: 24,
    elevation: 12,
    overflow: 'hidden',
  },
  iconImage: {
    width: '100%',
    height: '100%',
    borderRadius: 27,
  },
  wordmarkWrap: {
    width: '100%',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  brandWordmark: {
    fontSize: 36,
    fontWeight: '800',
    letterSpacing: 1.8,
    color: '#ffffff',
    textAlign: 'center',
  },
  brandMicro: {
    marginTop: 7,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 3.1,
    color: '#93c5fd',
    textAlign: 'center',
  },
  waveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 18,
    height: 28,
  },
  waveBar: {
    width: 4,
    borderRadius: 2,
    backgroundColor: '#38bdf8',
  },
  bottomWrap: {
    width: '100%',
    paddingBottom: 16,
    alignItems: 'center',
  },
  progressTrack: {
    width: 164,
    height: 3.5,
    borderRadius: 2,
    backgroundColor: 'rgba(147, 197, 253, 0.14)',
    overflow: 'hidden',
  },
  shimmerBeamWrap: {
    width: 80,
    height: '100%',
  },
  shimmerBeam: {
    width: 80,
    height: '100%',
    borderRadius: 2,
  },
});
