// src/components/MascotTipBanner.js - Frameless Full-Body Mascot Pop-Up Tip Modal
import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { useNav } from '../context/NavigationContext';
import Storage from '../services/storage';
import LinguaMascot from './LinguaMascot';

export default function MascotTipBanner({
  tipId,
  text,
  username = '',
  accentColor,
  style,
}) {
  const { isPro } = useAuth();
  const { t } = useLanguage();
  const { getPageTheme } = useTheme();
  const { currentScreen } = useNav();
  const theme = getPageTheme(currentScreen);
  const resolvedAccent = accentColor || theme.accent;
  const resolvedAccentText = theme.isLight ? theme.accentStrong : resolvedAccent;
  const [visible, setVisible] = useState(false);

  const scaleAnim = useRef(new Animated.Value(0.82)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;

  const cleanUser = String(username || 'guest').trim().toLowerCase() || 'guest';
  const storageKey = `@app_mascot_tip_${cleanUser}_${tipId}`;

  useEffect(() => {
    let mounted = true;
    let openTimer = null;
    setVisible(false);
    opacityAnim.setValue(0);
    scaleAnim.setValue(0.82);

    Storage.get(storageKey, false).then((dismissed) => {
      if (!mounted || dismissed) return;
      openTimer = setTimeout(() => {
        if (!mounted) return;
        setVisible(true);
        Animated.parallel([
          Animated.timing(opacityAnim, {
            toValue: 1,
            duration: 240,
            useNativeDriver: true,
          }),
          Animated.spring(scaleAnim, {
            toValue: 1,
            tension: 66,
            friction: 7,
            useNativeDriver: true,
          }),
        ]).start();
      }, 450);
    });

    return () => {
      mounted = false;
      if (openTimer) clearTimeout(openTimer);
    };
  }, [storageKey]);

  const handleDismiss = async () => {
    await Storage.set(storageKey, true);
    Animated.parallel([
      Animated.timing(opacityAnim, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }),
      Animated.timing(scaleAnim, {
        toValue: 0.88,
        duration: 180,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setVisible(false);
    });
  };

  if (!visible || !text) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={handleDismiss}
    >
      <View style={[styles.backdrop, theme.isLight && { backgroundColor: 'rgba(15, 23, 42, 0.45)' }]}>
        <Animated.View
          style={[
            styles.popupWrap,
            {
              opacity: opacityAnim,
              transform: [{ scale: scaleAnim }],
            },
            style,
          ]}
        >
          <View style={styles.mascotFloatHead}>
            <LinguaMascot variant="hero" size={146} proAura={isPro} />
          </View>

          <LinearGradient
            colors={theme.isLight ? [theme.modalSurface, theme.modalSurface] : ['#0f1b3d', '#091026']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[styles.bubbleCard, { borderColor: theme.isLight ? theme.borderStrong : `${resolvedAccent}66` }]}
          >
            <View style={[styles.pointerTriangle, { borderBottomColor: theme.isLight ? theme.modalSurface : '#0f1b3d' }]} />

            <View
              style={[
                styles.badgePill,
                {
                  backgroundColor: theme.isLight ? theme.surfaceTint2 : `${resolvedAccent}22`,
                  borderColor: theme.isLight ? theme.borderTint : `${resolvedAccent}55`,
                },
              ]}
            >
              <Ionicons name="sparkles" size={12} color={resolvedAccentText} />
              <Text style={[styles.badgeText, { color: resolvedAccentText }]}>
                {t('mascotTipBadge')}
              </Text>
            </View>

            <Text style={[styles.tipText, { color: theme.textPrimary }]}>{text}</Text>

            <TouchableOpacity
              style={[styles.ctaBtn, { backgroundColor: theme.isLight ? theme.accent : resolvedAccent }]}
              onPress={handleDismiss}
              activeOpacity={0.86}
            >
              <Text style={[styles.ctaBtnText, { color: theme.isLight ? theme.onAccent : '#050b1f' }]}>{t('mascotGotItBtn')}</Text>
              <Ionicons name="checkmark-circle" size={17} color={theme.isLight ? theme.onAccent : '#050b1f'} />
            </TouchableOpacity>
          </LinearGradient>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.74)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 26,
  },
  popupWrap: {
    width: '100%',
    maxWidth: 340,
    alignItems: 'center',
  },
  mascotFloatHead: {
    marginBottom: -20,
    zIndex: 2,
    alignItems: 'center',
  },
  bubbleCard: {
    width: '100%',
    borderRadius: 24,
    borderWidth: 1.5,
    paddingTop: 28,
    paddingHorizontal: 20,
    paddingBottom: 18,
    alignItems: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.5,
    shadowRadius: 24,
    elevation: 14,
  },
  pointerTriangle: {
    position: 'absolute',
    top: -10,
    width: 0,
    height: 0,
    borderLeftWidth: 11,
    borderRightWidth: 11,
    borderBottomWidth: 11,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  badgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    marginBottom: 10,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  tipText: {
    fontSize: 14.5,
    color: '#f1f5f9',
    textAlign: 'center',
    lineHeight: 21,
    fontWeight: '600',
    marginBottom: 18,
  },
  ctaBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 13,
    borderRadius: 15,
  },
  ctaBtnText: {
    fontSize: 14,
    fontWeight: '900',
    color: '#050b1f',
  },
});
