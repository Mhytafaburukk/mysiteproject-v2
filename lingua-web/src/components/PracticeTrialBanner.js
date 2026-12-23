// src/components/PracticeTrialBanner.js - Modern Minimal Segmented Indicator for Shared 4-Turn Practice Trial
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export default function PracticeTrialBanner({
  variant = 'card', // 'card' (Lobby) | 'pill' (Active Voice/Scenario) | 'bar' (Mentor Input)
  remaining = 4,
  limit = 4,
  onPress,
  theme,
  t,
}) {
  const safeLimit = Math.max(1, Number(limit) || 4);
  const safeRemaining = Math.max(0, Math.min(safeLimit, Number(remaining) || 0));
  const isExhausted = safeRemaining === 0;
  const isLow = safeRemaining === 1;

  const activeColor = isExhausted
    ? (theme?.dangerStrong || '#fb7185')
    : isLow
    ? (theme?.warningStrong || '#fbbf24')
    : (theme?.accentStrong || '#38bdf8');

  const softBg = isExhausted
    ? (theme?.dangerSoft || 'rgba(244, 63, 94, 0.14)')
    : isLow
    ? (theme?.warningSoft || 'rgba(245, 158, 11, 0.14)')
    : (theme?.surfaceTint1 || 'rgba(15, 23, 42, 0.55)');

  const borderCol = isExhausted
    ? (theme?.danger || 'rgba(244, 63, 94, 0.42)')
    : isLow
    ? (theme?.warning || 'rgba(245, 158, 11, 0.42)')
    : (theme?.borderTint || theme?.border || 'rgba(148, 163, 184, 0.22)');

  const trackColor = Boolean(theme?.isLight)
    ? 'rgba(15, 23, 42, 0.12)'
    : 'rgba(255, 255, 255, 0.14)';

  const renderDots = (size = 6, gap = 4) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap }}>
      {Array.from({ length: safeLimit }).map((_, idx) => {
        const filled = idx < safeRemaining;
        return (
          <View
            key={idx}
            style={{
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: filled ? activeColor : trackColor,
            }}
          />
        );
      })}
    </View>
  );

  if (variant === 'pill') {
    return (
      <TouchableOpacity
        activeOpacity={0.82}
        onPress={onPress}
        style={[
          styles.pillContainer,
          {
            backgroundColor: softBg,
            borderColor: borderCol,
          },
        ]}
      >
        {renderDots(6, 3.5)}
        <Text style={[styles.pillCount, { color: activeColor }]}>
          {safeRemaining}/{safeLimit}
        </Text>
        <Text style={[styles.pillLabel, { color: theme?.textSecondary || '#cbd5e1' }]} numberOfLines={1}>
          {t('trialPillLabel')}
        </Text>
        <View style={[styles.microActionChip, { backgroundColor: `${activeColor}22`, borderColor: `${activeColor}55` }]}>
          <Text style={[styles.microActionText, { color: activeColor }]}>{t('trialKeyProAction')}</Text>
        </View>
      </TouchableOpacity>
    );
  }

  if (variant === 'bar') {
    return (
      <TouchableOpacity
        activeOpacity={0.82}
        onPress={onPress}
        style={[
          styles.barContainer,
          {
            backgroundColor: softBg,
            borderTopColor: borderCol,
          },
        ]}
      >
        <View style={styles.barLeft}>
          {renderDots(6, 4)}
          <Text style={[styles.barCount, { color: activeColor }]}>
            {safeRemaining}/{safeLimit}
          </Text>
          <Text style={[styles.barText, { color: theme?.textSecondary || '#94a3b8' }]} numberOfLines={1}>
            {t('trialMentorBarLabel')}
          </Text>
        </View>
        <View style={[styles.microActionChip, { backgroundColor: `${activeColor}20`, borderColor: `${activeColor}55` }]}>
          <Text style={[styles.microActionText, { color: activeColor }]}>{t('trialKeyProAction')}</Text>
        </View>
      </TouchableOpacity>
    );
  }

  // Default: 'card' (Practice Lobby top glass bar)
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      style={[
        styles.cardContainer,
        {
          backgroundColor: softBg,
          borderColor: borderCol,
        },
      ]}
    >
      <View style={styles.cardTopRow}>
        <View style={styles.cardTitleGroup}>
          <View style={[styles.iconBadge, { backgroundColor: `${activeColor}22`, borderColor: `${activeColor}48` }]}>
            <Ionicons name={isExhausted ? 'lock-closed-outline' : 'sparkles'} size={13} color={activeColor} />
          </View>
          <Text style={[styles.cardTitle, { color: theme?.textPrimary || '#f8fafc' }]} numberOfLines={1}>
            {t('trialTitle')}
          </Text>
          <View style={[styles.countPill, { backgroundColor: `${activeColor}22`, borderColor: `${activeColor}55` }]}>
            <Text style={[styles.countPillText, { color: activeColor }]}>
              {safeRemaining}/{safeLimit}
            </Text>
          </View>
        </View>

        <View style={styles.cardActionRow}>
          <Text style={[styles.cardActionText, { color: activeColor }]}>{t('trialKeyProAction')}</Text>
          <Ionicons name="chevron-forward" size={13} color={activeColor} />
        </View>
      </View>

      {/* 4 Modern Segmented Progress Bars */}
      <View style={styles.segmentRow}>
        {Array.from({ length: safeLimit }).map((_, idx) => {
          const filled = idx < safeRemaining;
          return (
            <View
              key={idx}
              style={[
                styles.segmentBar,
                {
                  backgroundColor: filled ? activeColor : trackColor,
                  opacity: filled ? 1 : 0.7,
                },
              ]}
            />
          );
        })}
      </View>

      <Text
        style={[
          styles.cardSubtext,
          { color: isExhausted ? activeColor : (theme?.textSecondary || '#94a3b8') },
        ]}
        numberOfLines={2}
      >
        {isExhausted ? t('trialExhaustedSub') : t('trialSharedSub')}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  cardContainer: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 10,
    marginBottom: 14,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
  },
  iconBadge: {
    width: 24,
    height: 24,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  countPill: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 1.5,
  },
  countPillText: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.2,
  },
  cardActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  cardActionText: {
    fontSize: 11,
    fontWeight: '800',
  },
  segmentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 8,
    marginBottom: 6,
  },
  segmentBar: {
    flex: 1,
    height: 5,
    borderRadius: 99,
  },
  cardSubtext: {
    fontSize: 11,
    fontWeight: '600',
    lineHeight: 15,
  },
  pillContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    marginBottom: 8,
    maxWidth: '96%',
  },
  pillCount: {
    fontSize: 11,
    fontWeight: '900',
  },
  pillLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    flexShrink: 1,
  },
  microActionChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 1.5,
  },
  microActionText: {
    fontSize: 9.5,
    fontWeight: '800',
  },
  barContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 6.5,
    borderTopWidth: 1,
  },
  barLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  barCount: {
    fontSize: 11,
    fontWeight: '900',
  },
  barText: {
    fontSize: 10.5,
    fontWeight: '600',
    flex: 1,
  },
});
