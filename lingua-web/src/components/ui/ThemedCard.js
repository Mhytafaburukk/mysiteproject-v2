import React from 'react';
import { View, StyleSheet } from 'react-native';

export default function ThemedCard({
  theme,
  variant = 'default', // 'default' | 'nested' | 'elevated' | 'outlined'
  style,
  children,
}) {
  const bg =
    variant === 'nested'
      ? theme?.surfaceTint2 || theme?.surfaceVariant
      : variant === 'outlined'
        ? theme?.background || '#ffffff'
        : theme?.surfaceTint1 || theme?.card || theme?.surface;

  const borderColor =
    variant === 'nested'
      ? theme?.border || theme?.borderTint
      : theme?.borderTint || theme?.border;

  return (
    <View
      style={[
        styles.base,
        {
          backgroundColor: bg,
          borderColor,
        },
        variant === 'elevated' && styles.elevated,
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
  },
  elevated: {
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 3,
  },
});
