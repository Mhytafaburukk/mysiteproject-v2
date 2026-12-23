import React, { useEffect, useRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Animated } from 'react-native';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { useNav } from '../context/NavigationContext';

export default function LanguageToggle({ accentColor, onToggle }) {
  const { altUiLang, uiLangMode, toggleUiLangMode } = useLanguage();
  const { getPageTheme } = useTheme();
  const { currentScreen } = useNav();
  const theme = getPageTheme(currentScreen);
  const resolvedAccent = theme?.accent || accentColor || '#38bdf8';
  const onAccent = theme?.onAccent || '#ffffff';
  const nativeShort = String(altUiLang || 'tr').toUpperCase().slice(0, 2);

  const thumbAnim = useRef(new Animated.Value(uiLangMode === 'en' ? 1 : 0)).current;

  useEffect(() => {
    Animated.spring(thumbAnim, {
      toValue: uiLangMode === 'en' ? 1 : 0,
      useNativeDriver: true,
      tension: 140,
      friction: 14,
    }).start();
  }, [uiLangMode]);

  const thumbTranslateX = thumbAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 26],
  });

  return (
    <TouchableOpacity
      onPress={() => {
        toggleUiLangMode?.();
        onToggle?.();
      }}
      activeOpacity={0.85}
      style={[
        styles.track,
        {
          backgroundColor: theme?.surfaceVariant || 'rgba(255, 255, 255, 0.08)',
          borderColor: theme?.borderStrong || (resolvedAccent + '66'),
        },
      ]}
    >
      <Animated.View
        style={[
          styles.thumb,
          {
            backgroundColor: resolvedAccent,
            transform: [{ translateX: thumbTranslateX }],
          },
        ]}
      />
      <View style={styles.pill}>
        <Text
          style={[
            styles.text,
            { color: theme?.textSecondary || '#cbd5e1' },
            uiLangMode !== 'en' && { color: onAccent },
          ]}
        >
          {nativeShort}
        </Text>
      </View>
      <View style={styles.pill}>
        <Text
          style={[
            styles.text,
            { color: theme?.textSecondary || '#cbd5e1' },
            uiLangMode === 'en' && { color: onAccent },
          ]}
        >
          EN
        </Text>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    alignItems: 'center',
    position: 'relative',
    width: 56,
    height: 26,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 13,
    padding: 2,
    borderWidth: 1,
  },
  thumb: {
    position: 'absolute',
    left: 2,
    top: 2,
    width: 26,
    height: 20,
    borderRadius: 10,
  },
  pill: {
    width: 26,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  text: {
    fontSize: 9.5,
    fontWeight: '900',
    color: '#cbd5e1',
    letterSpacing: 0.4,
  },
  textActive: {
    color: '#04131a',
  },
});
