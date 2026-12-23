import React from 'react';
import { TouchableOpacity, Text, ActivityIndicator, StyleSheet } from 'react-native';

export default function ThemedButton({
  theme,
  title,
  variant = 'primary', // 'primary' | 'secondaryTint' | 'ghost' | 'disabled'
  onPress,
  disabled = false,
  loading = false,
  icon,
  style,
  textStyle,
}) {
  const effectiveVariant = disabled ? 'disabled' : variant;
  const palette = {
    primary: {
      bg: theme?.accent,
      border: theme?.accent,
      text: theme?.onAccent,
    },
    secondaryTint: {
      bg: theme?.surfaceTint2 || theme?.accentSoft,
      border: theme?.borderTint || theme?.accent,
      text: theme?.accentStrong || theme?.accent,
    },
    ghost: {
      bg: 'transparent',
      border: theme?.borderTint || theme?.border,
      text: theme?.textSecondary,
    },
    disabled: {
      bg: theme?.surfaceDisabled,
      border: theme?.border,
      text: theme?.textDisabled,
    },
  }[effectiveVariant];

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || loading}
      activeOpacity={0.84}
      style={[
        styles.btn,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
          borderWidth: effectiveVariant === 'primary' ? 0 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={palette.text} />
      ) : (
        <>
          {icon}
          <Text style={[styles.text, { color: palette.text }, textStyle]} numberOfLines={1}>
            {title}
          </Text>
        </>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 13,
  },
  text: {
    fontSize: 13.5,
    fontWeight: '800',
  },
});
