// src/components/StreakCelebrationModal.js - Premium Animated Daily Streak Completion Celebration
import React, { useEffect, useRef } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Easing,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { useNav } from '../context/NavigationContext';
import LinguaMascot from './LinguaMascot';
import { startNativeClock, periodicPulse, pingPongEase } from '../utils/smoothClock';

const WEEKDAY_LABELS = {
  en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
};

import StreakDialog from '../web/StreakDialog';
import { useIsDesktop } from '../hooks/useWebLayout';

export default function StreakCelebrationModal() {
  const isDesktop = useIsDesktop(); // [web]
  const { streakCelebration, dismissStreakCelebration, isPro } = useAuth();
  const { nativeLang, t } = useLanguage();
  const { getPageTheme } = useTheme();
  const { currentScreen } = useNav();
  const theme = getPageTheme(currentScreen);

  const visible = Boolean(streakCelebration);
  const streakCount = Math.max(1, Number(streakCelebration?.streak || 1));

  const cardOpacity = useRef(new Animated.Value(0)).current;
  const cardScale = useRef(new Animated.Value(0.8)).current;
  const flameScale = useRef(new Animated.Value(0.3)).current;
  const fxClock = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) return undefined;

    cardOpacity.setValue(0);
    cardScale.setValue(0.8);
    flameScale.setValue(0.25);

    Animated.parallel([
      Animated.timing(cardOpacity, {
        toValue: 1,
        duration: 280,
        useNativeDriver: true,
      }),
      Animated.spring(cardScale, {
        toValue: 1,
        tension: 65,
        friction: 7,
        useNativeDriver: true,
      }),
      Animated.spring(flameScale, {
        toValue: 1,
        tension: 58,
        friction: 5,
        delay: 80,
        useNativeDriver: true,
      }),
    ]).start();

    const fxLoop = startNativeClock(fxClock, 2400);
    return () => {
      fxLoop.stop();
    };
  }, [visible, streakCelebration?.triggeredAt]);

  if (!visible) return null;

  const dayLabels = WEEKDAY_LABELS.en;
  // Convert JS getDay() (Sun=0..Sat=6) -> Mon=0..Sun=6
  const todayMonIdx = (new Date().getDay() + 6) % 7;
  const activeSpan = Math.min(todayMonIdx + 1, streakCount);
  const startActiveIdx = todayMonIdx - activeSpan + 1;

  if (isDesktop) return <StreakDialog streak={streakCount} from={startActiveIdx} today={todayMonIdx} onClose={dismissStreakCelebration} />;

  const ring1Scale = periodicPulse(fxClock, 0, 0.72, (p) => 0.85 + (1.72 - 0.85) * (1 - Math.pow(1 - p, 3)));
  const ring1Opacity = periodicPulse(fxClock, 0, 0.72, (p, active) => (!active ? 0 : 0.52 * (1 - p)));
  const ring2Scale = periodicPulse(fxClock, 0.5, 0.72, (p) => 0.85 + (1.72 - 0.85) * (1 - Math.pow(1 - p, 3)));
  const ring2Opacity = periodicPulse(fxClock, 0.5, 0.72, (p, active) => (!active ? 0 : 0.44 * (1 - p)));
  const sparkleScale = pingPongEase(fxClock, { min: 0.82, max: 1.2, freq: 2 });
  const sparkleOpacity = pingPongEase(fxClock, { min: 0.4, max: 1.0, freq: 2 });

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={dismissStreakCelebration}
    >
      <View style={[styles.backdrop, theme.isLight && { backgroundColor: 'rgba(15, 23, 42, 0.45)' }]}>
        <Animated.View
          style={[
            styles.cardOuter,
            theme.isLight && { borderColor: theme.warning || '#f59e0b' },
            {
              opacity: cardOpacity,
              transform: [{ scale: cardScale }],
            },
          ]}
        >
          <LinearGradient
            colors={theme.isLight ? [theme.modalSurface, theme.modalSurface] : ['#1e1307', '#0f172a', '#090d1a']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.card}
          >
            <View style={styles.stage}>
              <Animated.View
                style={[
                  styles.shockwaveRing,
                  { transform: [{ scale: ring1Scale }], opacity: ring1Opacity },
                ]}
              />
              <Animated.View
                style={[
                  styles.shockwaveRing,
                  { transform: [{ scale: ring2Scale }], opacity: ring2Opacity },
                ]}
              />

              <Animated.View
                style={[
                  styles.sparkleTL,
                  { opacity: sparkleOpacity, transform: [{ scale: sparkleScale }] },
                ]}
              >
                <Ionicons name="sparkles" size={18} color="#fde047" />
              </Animated.View>
              <Animated.View
                style={[
                  styles.sparkleTR,
                  { opacity: sparkleOpacity, transform: [{ scale: sparkleScale }] },
                ]}
              >
                <Ionicons name="star" size={15} color="#fb923c" />
              </Animated.View>
              <Animated.View
                style={[
                  styles.sparkleBL,
                  { opacity: sparkleOpacity, transform: [{ scale: sparkleScale }] },
                ]}
              >
                <Ionicons name="star" size={13} color="#fbbf24" />
              </Animated.View>
              <Animated.View
                style={[
                  styles.sparkleBR,
                  { opacity: sparkleOpacity, transform: [{ scale: sparkleScale }] },
                ]}
              >
                <Ionicons name="sparkles" size={16} color="#fcd34d" />
              </Animated.View>

              <Animated.View
                style={[
                  styles.flameOrbWrap,
                  { transform: [{ scale: flameScale }] },
                ]}
              >
                {visible && (
                  <LinguaMascot
                    variant="random"
                    entrance="dropIn"
                    size={144}
                    proAura={isPro}
                  />
                )}
                <View style={styles.streakFlameBadge}>
                  <Ionicons name="flame" size={14} color="#fde047" />
                </View>
                <View style={styles.plusOnePill}>
                  <Text style={styles.plusOneText}>+1</Text>
                </View>
              </Animated.View>
            </View>

            <Text style={[styles.bigStreakCount, theme.isLight && { color: theme.warningStrong || '#b45309' }]}>
              {streakCount} {t('daysUnit')}
            </Text>
            <Text style={[styles.title, { color: theme.textPrimary }]}>{t('streakDoneTitle')}</Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>{t('streakDoneSub')}</Text>

            <View style={[styles.weekRow, theme.isLight && { backgroundColor: theme.surfaceTint1, borderColor: theme.borderTint }]}>
              {dayLabels.map((lbl, idx) => {
                const isToday = idx === todayMonIdx;
                const isDone = idx >= startActiveIdx && idx <= todayMonIdx;
                return (
                  <View key={`wk_${idx}`} style={styles.dayCol}>
                    <View
                      style={[
                        styles.dayBubble,
                        theme.isLight && { backgroundColor: theme.surfaceTint2, borderColor: theme.borderTint },
                        isDone && (theme.isLight ? { backgroundColor: theme.warningSoft, borderColor: theme.warning } : styles.dayBubbleDone),
                        isToday && styles.dayBubbleToday,
                      ]}
                    >
                      {isToday ? (
                        <Ionicons name="flame" size={15} color="#050811" />
                      ) : isDone ? (
                        <Ionicons name="checkmark" size={14} color={theme.isLight ? theme.warningStrong : '#fbbf24'} />
                      ) : (
                        <View style={[styles.dayDot, theme.isLight && { backgroundColor: theme.textMuted }]} />
                      )}
                    </View>
                    <Text
                      style={[
                        styles.dayText,
                        { color: theme.textSecondary },
                        isToday && [styles.dayTextToday, theme.isLight && { color: theme.warningStrong }],
                      ]}
                    >
                      {lbl}
                    </Text>
                  </View>
                );
              })}
            </View>

            <TouchableOpacity
              style={styles.ctaWrap}
              onPress={dismissStreakCelebration}
              activeOpacity={0.86}
            >
              <LinearGradient
                colors={['#f59e0b', '#ea580c']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.ctaBtn}
              >
                <Text style={styles.ctaText}>{t('streakDoneBtn')}</Text>
                <Ionicons name="arrow-forward" size={17} color="#ffffff" />
              </LinearGradient>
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
    backgroundColor: 'rgba(2, 6, 23, 0.84)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 22,
  },
  cardOuter: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 28,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(251, 191, 36, 0.45)',
    shadowColor: '#f59e0b',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.45,
    shadowRadius: 28,
    elevation: 16,
  },
  card: {
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 22,
    alignItems: 'center',
  },
  stage: {
    width: 170,
    height: 162,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  shockwaveRing: {
    position: 'absolute',
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 2,
    borderColor: '#f59e0b',
  },
  sparkleTL: { position: 'absolute', top: 10, left: 16 },
  sparkleTR: { position: 'absolute', top: 14, right: 14 },
  sparkleBL: { position: 'absolute', bottom: 16, left: 20 },
  sparkleBR: { position: 'absolute', bottom: 12, right: 18 },
  flameOrbWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  streakFlameBadge: {
    position: 'absolute',
    top: -4,
    left: -6,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#ea580c',
    borderWidth: 2,
    borderColor: '#0f172a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusOnePill: {
    position: 'absolute',
    top: -4,
    right: -8,
    backgroundColor: '#10b981',
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderWidth: 2,
    borderColor: '#0f172a',
  },
  plusOneText: {
    fontSize: 12,
    fontWeight: '900',
    color: '#ffffff',
  },
  bigStreakCount: {
    fontSize: 34,
    fontWeight: '900',
    color: '#fde047',
    letterSpacing: -0.6,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: '#ffffff',
    textAlign: 'center',
    marginTop: 4,
  },
  subtitle: {
    fontSize: 13,
    color: '#cbd5e1',
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 19,
  },
  weekRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    borderRadius: 18,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.2)',
    marginTop: 18,
    marginBottom: 20,
  },
  dayCol: {
    alignItems: 'center',
    gap: 5,
    flex: 1,
  },
  dayBubble: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(148, 163, 184, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayBubbleDone: {
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
    borderColor: 'rgba(251, 191, 36, 0.5)',
  },
  dayBubbleToday: {
    backgroundColor: '#fbbf24',
    borderColor: '#fde047',
  },
  dayDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#475569',
  },
  dayText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#64748b',
  },
  dayTextToday: {
    color: '#fde047',
    fontWeight: '800',
  },
  ctaWrap: {
    width: '100%',
    borderRadius: 16,
    overflow: 'hidden',
  },
  ctaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
  },
  ctaText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#ffffff',
  },
});
