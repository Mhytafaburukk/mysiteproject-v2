// src/components/Header.js - Unified Top Mobile App Header (Page Name on Left + Language Toggle + Pro Badge + Profile Avatar on Right)
import React, { useState, useEffect, useRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform, Image, Animated } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useNav } from '../context/NavigationContext';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import Storage from '../services/storage';
import ProBadge from './ProBadge';
import LanguageToggle from './LanguageToggle';
import { getUserAvatar } from '../utils/avatar';

export default function Header({
  title,
  subtitle,
  rightElement,
  showBack = true,
  showProBadge = true,
  showProfileAvatar = true,
  onBack,
  gradientColors = ['#14224a', '#090f22'],
  accentColor = '#93c5fd',
}) {
  const { goBack, canGoBack, navigate, currentScreen } = useNav();
  const { user } = useAuth();
  const { nativeLang, uiLangMode, t, toggleUiLangMode } = useLanguage();
  const { getPageTheme } = useTheme();
  const pageTheme = getPageTheme(currentScreen);
  const isLightHeader = Boolean(pageTheme?.isLight);
  const resolvedAccent = pageTheme?.accentStrong || pageTheme?.accent || accentColor;
  const [showLangTip, setShowLangTip] = useState(false);

  const showLangToggle = true;
  const nativeShort =
    nativeLang && nativeLang !== 'en'
      ? String(nativeLang).toUpperCase().slice(0, 2)
      : 'TR';
  const thumbAnim = useRef(new Animated.Value(uiLangMode === 'en' ? 1 : 0)).current;

  useEffect(() => {
    Animated.spring(thumbAnim, {
      toValue: uiLangMode === 'en' ? 1 : 0,
      useNativeDriver: true,
      tension: 140,
      friction: 14,
    }).start();
  }, [uiLangMode]);

  useEffect(() => {
    if (!showLangToggle) return;
    Storage.get('@lingua_lang_tip_seen_v1', false)
      .then((seen) => {
        if (!seen) setShowLangTip(true);
      })
      .catch(() => {});
  }, [showLangToggle]);

  const dismissLangTip = () => {
    setShowLangTip(false);
    Storage.set('@lingua_lang_tip_seen_v1', true).catch(() => {});
  };

  const thumbTranslateX = thumbAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 26],
  });

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else {
      goBack();
    }
  };

  return (
    <View style={{ zIndex: 50 }}>
      <LinearGradient
        colors={pageTheme?.header || gradientColors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.container, { borderBottomColor: pageTheme?.borderTint || pageTheme?.border || 'rgba(96, 165, 250, 0.15)' }]}
      >
        <View style={styles.leftRow}>
          {showBack && (canGoBack || Boolean(onBack)) && (
            <TouchableOpacity
              style={[
                styles.backBtn,
                {
                  backgroundColor: pageTheme?.surfaceTint2 || pageTheme?.surfaceVariant || 'rgba(59, 130, 246, 0.14)',
                  borderColor: pageTheme?.borderTint || pageTheme?.border || 'rgba(96, 165, 250, 0.25)',
                },
              ]}
              onPress={handleBack}
              activeOpacity={0.7}
            >
              <Ionicons name="arrow-back" size={20} color={pageTheme?.textPrimary || '#ffffff'} />
            </TouchableOpacity>
          )}
          <View style={styles.titleWrap}>
            <Text style={[styles.title, { color: pageTheme?.textPrimary || '#ffffff' }]} numberOfLines={1}>
              {title}
            </Text>
            {!!subtitle && (
              <Text style={[styles.subtitle, { color: resolvedAccent }]} numberOfLines={1}>
                {subtitle}
              </Text>
            )}
          </View>
        </View>

        <View style={styles.rightWrap}>
          {rightElement}
          {showLangToggle && (
            <LanguageToggle
              accentColor={pageTheme?.accent || accentColor}
              onToggle={() => {
                if (showLangTip) dismissLangTip();
              }}
            />
          )}
          {showProBadge && (
            <ProBadge small label="PRO" onPress={() => navigate('Pro')} />
          )}
          {showProfileAvatar && currentScreen !== 'Profile' && (
            <TouchableOpacity
              style={[
                styles.avatarBtn,
                {
                  backgroundColor: pageTheme?.surfaceVariant || 'rgba(30, 48, 92, 0.65)',
                  borderColor: pageTheme?.borderStrong || (resolvedAccent + '66'),
                },
              ]}
              onPress={() => navigate('Profile')}
              activeOpacity={0.8}
            >
              <Image
                source={{ uri: getUserAvatar(user) }}
                style={styles.avatarImg}
              />
            </TouchableOpacity>
          )}
        </View>
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingTop: Platform.OS === 'ios' ? 12 : 14,
    paddingBottom: 12,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(96, 165, 250, 0.15)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 50,
  },
  leftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 10,
    paddingRight: 8,
  },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(59, 130, 246, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(96, 165, 250, 0.25)',
  },
  titleWrap: {
    flex: 1,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: '#ffffff',
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 11.5,
    color: '#93c5fd',
    marginTop: 1,
    fontWeight: '600',
  },
  rightWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  langSwitchTrack: {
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
  langSwitchThumb: {
    position: 'absolute',
    left: 2,
    top: 2,
    width: 26,
    height: 20,
    borderRadius: 10,
  },
  langSwitchPill: {
    width: 26,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  langSwitchText: {
    fontSize: 9.5,
    fontWeight: '900',
    color: '#cbd5e1',
    letterSpacing: 0.4,
  },
  langTipBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(15, 23, 42, 0.96)',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(56, 189, 248, 0.28)',
  },
  langTipText: {
    flex: 1,
    fontSize: 11,
    fontWeight: '600',
    color: '#cbd5e1',
  },
  avatarBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(30, 48, 92, 0.65)',
    borderWidth: 1.5,
    borderColor: 'rgba(96, 165, 250, 0.35)',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImg: {
    width: '100%',
    height: '100%',
    borderRadius: 17,
  },
});
