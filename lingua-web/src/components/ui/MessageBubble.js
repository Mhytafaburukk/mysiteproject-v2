import React from 'react';
import { TouchableOpacity, View, Text, StyleSheet } from 'react-native';

export function ListItemCard({ theme, onPress, style, children }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      style={[
        styles.listItem,
        {
          backgroundColor: theme?.surfaceTint1 || theme?.card,
          borderColor: theme?.borderTint || theme?.border,
        },
        style,
      ]}
    >
      {children}
    </TouchableOpacity>
  );
}

export function MessageBubble({ theme, isMe, style, children }) {
  return (
    <View
      style={[
        styles.bubble,
        isMe
          ? {
              backgroundColor: theme?.accent,
              borderColor: theme?.accent,
            }
          : {
              backgroundColor: theme?.surfaceTint1 || theme?.card,
              borderColor: theme?.borderTint || theme?.border,
            },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function AudioMessageActionChip({ theme, isMe, onPress, icon, label }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.8}
      style={[
        styles.chip,
        isMe
          ? {
              backgroundColor: 'rgba(255, 255, 255, 0.18)',
              borderColor: 'rgba(255, 255, 255, 0.35)',
            }
          : {
              backgroundColor: theme?.surfaceTint2 || theme?.accentSoft,
              borderColor: theme?.borderTint || theme?.border,
            },
      ]}
    >
      {icon}
      <Text
        style={[
          styles.chipText,
          { color: isMe ? theme?.onAccent : theme?.accentStrong },
        ]}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  listItem: {
    borderRadius: 16,
    padding: 13,
    borderWidth: 1,
  },
  bubble: {
    borderRadius: 16,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderWidth: 1,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 9,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
});
