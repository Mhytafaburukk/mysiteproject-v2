import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

export default function ThemedBadge({
  theme,
  label,
  tone = 'accent', // 'accent' | 'solid' | 'success' | 'warning' | 'danger' | 'info' | 'disabled'
  icon,
  style,
  textStyle,
}) {
  const palette = {
    accent: {
      bg: theme?.surfaceTint2 || theme?.accentSoft,
      border: theme?.borderTint || theme?.border,
      text: theme?.accentStrong || theme?.accent,
    },
    solid: {
      bg: theme?.accent,
      border: theme?.accent,
      text: theme?.onAccent,
    },
    success: {
      bg: theme?.successSoft,
      border: theme?.success,
      text: theme?.successStrong,
    },
    warning: {
      bg: theme?.warningSoft,
      border: theme?.warning,
      text: theme?.warningStrong,
    },
    danger: {
      bg: theme?.dangerSoft,
      border: theme?.danger,
      text: theme?.dangerStrong,
    },
    info: {
      bg: theme?.infoSoft,
      border: theme?.info,
      text: theme?.infoStrong,
    },
    disabled: {
      bg: theme?.surfaceDisabled,
      border: theme?.border,
      text: theme?.textDisabled,
    },
  }[tone] || {};

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
        },
        style,
      ]}
    >
      {icon}
      <Text style={[styles.text, { color: palette.text }, textStyle]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  text: {
    fontSize: 10.5,
    fontWeight: '800',
  },
});
