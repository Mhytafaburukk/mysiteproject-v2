import React, { useState } from 'react';
import { TextInput, StyleSheet } from 'react-native';

export default function ThemedInput({
  theme,
  style,
  placeholderTextColor,
  onFocus,
  onBlur,
  ...rest
}) {
  const [focused, setFocused] = useState(false);

  return (
    <TextInput
      {...rest}
      placeholderTextColor={placeholderTextColor || theme?.textMuted}
      onFocus={(e) => {
        setFocused(true);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        onBlur?.(e);
      }}
      style={[
        styles.input,
        {
          backgroundColor: theme?.inputBg || '#ffffff',
          borderColor: focused ? theme?.accent : theme?.borderTint || theme?.border,
          color: theme?.textPrimary,
        },
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
  },
});
