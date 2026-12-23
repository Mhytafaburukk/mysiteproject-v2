import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

export default function ProgressBar({
  theme,
  progress = 0, // 0..100
  color,
  height = 6,
  style,
}) {
  const pct = Math.max(0, Math.min(100, Number(progress) || 0));
  return (
    <View
      style={[
        styles.track,
        {
          height,
          borderRadius: height / 2,
          backgroundColor: theme?.surfaceTint2 || theme?.surfaceVariant,
        },
        style,
      ]}
    >
      <View
        style={{
          width: `${pct}%`,
          height: '100%',
          borderRadius: height / 2,
          backgroundColor: color || theme?.accent,
        }}
      />
    </View>
  );
}

export function StatCard({ theme, label, value, valueColor, style }) {
  return (
    <View
      style={[
        styles.statCard,
        {
          backgroundColor: theme?.surfaceTint2 || theme?.surfaceVariant,
          borderColor: theme?.borderTint || theme?.border,
        },
        style,
      ]}
    >
      <Text style={[styles.statValue, { color: valueColor || theme?.textPrimary }]}>{value}</Text>
      <Text style={[styles.statLabel, { color: theme?.textSecondary }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    width: '100%',
    overflow: 'hidden',
  },
  statCard: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderWidth: 1,
    alignItems: 'center',
    gap: 2,
  },
  statValue: {
    fontSize: 17,
    fontWeight: '900',
  },
  statLabel: {
    fontSize: 10.5,
    fontWeight: '700',
  },
});
