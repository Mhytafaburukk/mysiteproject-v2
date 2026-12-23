// src/components/ProAuraBackground.js - Ambient Animated Neon Aurora & Color-Wave Layer for Pro Themes
import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { startNativeClock, pingPongEase } from '../utils/smoothClock';

export default function ProAuraBackground({ active = false, theme = null }) {
  const auraClock = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!active) return undefined;
    const loop = startNativeClock(auraClock, 7500);
    return () => loop.stop();
  }, [active, auraClock]);

  if (!active) return null;

  const isLight = Boolean(theme?.isLight);
  const orbColors = Array.isArray(theme?.orbColors) && theme.orbColors.length >= 2
    ? theme.orbColors
    : ['#a855f7', '#22d3ee', '#34d399'];

  const shimmer = pingPongEase(auraClock, {
    min: isLight ? 0.16 : 0.28,
    max: isLight ? 0.30 : 0.52,
    freq: 2,
  });
  const pulseShimmer = pingPongEase(auraClock, {
    min: isLight ? 0.12 : 0.22,
    max: isLight ? 0.26 : 0.44,
    freq: 2,
    phase: 1.0,
  });
  const sweepOpacity = pingPongEase(auraClock, {
    min: isLight ? 0.08 : 0.14,
    max: isLight ? 0.18 : 0.34,
    freq: 1,
    phase: 0.4,
  });

  const orb1Transform = [
    { translateX: pingPongEase(auraClock, { min: -42, max: 48, freq: 1 }) },
    { translateY: pingPongEase(auraClock, { min: -28, max: 42, freq: 1, phase: 0.6 }) },
    { scale: pingPongEase(auraClock, { min: 0.92, max: 1.24, freq: 1 }) },
  ];

  const orb2Transform = [
    { translateX: pingPongEase(auraClock, { min: 44, max: -46, freq: 1, phase: 1.1 }) },
    { translateY: pingPongEase(auraClock, { min: 36, max: -36, freq: 1, phase: 1.7 }) },
    { scale: pingPongEase(auraClock, { min: 1.18, max: 0.88, freq: 1, phase: 0.8 }) },
  ];

  const sweepTransform = [
    { translateX: pingPongEase(auraClock, { min: -160, max: 160, freq: 1, phase: 0.2 }) },
    { rotate: '-18deg' },
  ];

  return (
    <View style={styles.layer} pointerEvents="none">
      {/* Flowing diagonal neon light ribbon */}
      <Animated.View
        renderToHardwareTextureAndroid
        style={[
          styles.neonRibbonWrap,
          { opacity: sweepOpacity, transform: sweepTransform },
        ]}
      >
        <LinearGradient
          colors={['transparent', orbColors[0], orbColors[1] || orbColors[0], 'transparent']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.neonRibbonGrad}
        />
      </Animated.View>

      <Animated.View
        renderToHardwareTextureAndroid
        style={[
          styles.orbTopRight,
          {
            backgroundColor: orbColors[0],
            opacity: shimmer,
            transform: orb1Transform,
          },
        ]}
      />
      <Animated.View
        renderToHardwareTextureAndroid
        style={[
          styles.orbBottomLeft,
          {
            backgroundColor: orbColors[1] || orbColors[0],
            opacity: pulseShimmer,
            transform: orb2Transform,
          },
        ]}
      />
      <Animated.View
        renderToHardwareTextureAndroid
        style={[
          styles.orbCenterAccent,
          {
            backgroundColor: orbColors[2] || orbColors[0],
            opacity: pulseShimmer,
            transform: orb1Transform,
          },
        ]}
      />

      {/* Subtle animated neon edge glow */}
      <Animated.View
        style={[
          styles.neonTopEdge,
          { backgroundColor: orbColors[0], opacity: shimmer },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {
    ...StyleSheet.absoluteFillObject,
    overflow: 'hidden',
  },
  neonRibbonWrap: {
    position: 'absolute',
    top: -80,
    left: -120,
    right: -120,
    bottom: -80,
  },
  neonRibbonGrad: {
    flex: 1,
    borderRadius: 200,
  },
  orbTopRight: {
    position: 'absolute',
    top: -70,
    right: -80,
    width: 280,
    height: 280,
    borderRadius: 140,
  },
  orbBottomLeft: {
    position: 'absolute',
    bottom: 40,
    left: -90,
    width: 290,
    height: 290,
    borderRadius: 145,
  },
  orbCenterAccent: {
    position: 'absolute',
    top: '36%',
    right: -50,
    width: 210,
    height: 210,
    borderRadius: 105,
  },
  neonTopEdge: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2.5,
  },
});
