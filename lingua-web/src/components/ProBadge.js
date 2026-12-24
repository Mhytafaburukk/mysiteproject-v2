// src/components/ProBadge.js - Animated Shimmering Iridescent Pro Badge
import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useNav } from '../context/NavigationContext';
import { startNativeClock, periodicSweep } from '../utils/smoothClock';

export default function ProBadge({ label = 'PRO', small = false, onPress, style }) {
  const nav = useNav();
  const open = onPress || (() => nav?.navigate('Pro')); // [web] every Pro label leads to the Pro page
  const badgeClock = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = startNativeClock(badgeClock, 2800);
    return () => loop.stop();
  }, [badgeClock]);

  const shimmerX = periodicSweep(badgeClock, { from: -46, to: 92, phase: 0.32, span: 0.45 });

  const content = (
    <View style={style}>
      <LinearGradient
        colors={['#f59e0b', '#ec4899', '#6366f1', '#22d3ee']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.badge, small && styles.badgeSmall]}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            styles.sheen,
            { transform: [{ translateX: shimmerX }, { skewX: '-22deg' }] },
          ]}
        />
        <Ionicons
          name="sparkles"
          size={small ? 10 : 12}
          color="#ffffff"
          style={{ marginRight: small ? 3 : 4 }}
        />
        <Text style={[styles.label, small && styles.labelSmall]}>{label}</Text>
      </LinearGradient>
    </View>
  );

  return (
    <TouchableOpacity accessibilityRole="link" onPress={open} activeOpacity={0.82}>
      {content}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.42)',
    shadowColor: '#ec4899',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.45,
    shadowRadius: 8,
    elevation: 4,
  },
  badgeSmall: {
    paddingHorizontal: 8,
    paddingVertical: 3.5,
  },
  sheen: {
    position: 'absolute',
    top: -6,
    bottom: -6,
    width: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.38)',
  },
  label: {
    fontSize: 11,
    fontWeight: '900',
    color: '#ffffff',
    letterSpacing: 0.8,
  },
  labelSmall: {
    fontSize: 9.5,
    letterSpacing: 0.6,
  },
});
