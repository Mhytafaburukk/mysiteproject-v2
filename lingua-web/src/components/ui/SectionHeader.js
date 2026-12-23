import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

export default function SectionHeader({
  theme,
  title,
  subtitle,
  right,
  style,
  titleStyle,
}) {
  return (
    <View style={[styles.row, style]}>
      <View style={styles.left}>
        <Text style={[styles.title, { color: theme?.accentStrong || theme?.accent }, titleStyle]} numberOfLines={1}>
          {title}
        </Text>
        {!!subtitle && (
          <Text style={[styles.sub, { color: theme?.textSecondary }]} numberOfLines={2}>
            {subtitle}
          </Text>
        )}
      </View>
      {right ? <View style={styles.right}>{right}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  left: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 13.5,
    fontWeight: '800',
    letterSpacing: 0.1,
  },
  sub: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  right: {
    flexShrink: 0,
  },
});
