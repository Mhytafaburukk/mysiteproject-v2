// src/components/SpotlightTour.js - Unified SVG-Masked Spotlight Coachmark Tour
import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import Svg, { Defs, Mask, Rect } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { useLanguage } from '../context/LanguageContext';

const DEFAULT_TAB_STEPS = [
  { key: 'community', icon: 'people', labelKey: 'panel', tipKey: 'spotCommunityTip', accent: '#38bdf8' },
  { key: 'words', icon: 'book', labelKey: 'tabWords', tipKey: 'spotWordsTip', accent: '#34d399' },
  { key: 'chats', icon: 'chatbubbles', labelKey: 'tabChats', tipKey: 'spotChatsTip', accent: '#a78bfa' },
  { key: 'practice', icon: 'layers', labelKey: 'tabScenarios', tipKey: 'spotPracticeTip', accent: '#f472b6' },
  { key: 'progress', icon: 'stats-chart', labelKey: 'progressTitle', tipKey: 'spotProgressTip', accent: '#22d3ee' },
];

export function measureRectInWindow(ref, rootRef = null) {
  return new Promise((resolve) => {
    if (!ref || typeof ref.measureInWindow !== 'function') {
      resolve(null);
      return;
    }
    const measureTarget = (rx = 0, ry = 0) => {
      try {
        ref.measureInWindow((x, y, width, height) => {
          if (!width || !height) {
            resolve(null);
            return;
          }
          resolve({ x: x - rx, y: y - ry, width, height });
        });
      } catch (_) {
        resolve(null);
      }
    };
    if (rootRef && typeof rootRef.measureInWindow === 'function') {
      try {
        rootRef.measureInWindow((rx, ry) => measureTarget(rx || 0, ry || 0));
      } catch (_) {
        measureTarget(0, 0);
      }
    } else {
      measureTarget(0, 0);
    }
  });
}

export function SpotlightOverlay({
  visible,
  steps = [],
  useModal = false,
  bottomInset = 24,
  topInset = 36,
  onStepChange,
  onFinish,
}) {
  const { t } = useLanguage();
  const { width: rawWinW, height: rawWinH } = useWindowDimensions();
  const [boxSize, setBoxSize] = useState(null);
  const winW = boxSize?.width || rawWinW;
  const winH = boxSize?.height || rawWinH;
  const [step, setStep] = useState(0);
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const arrowBounce = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) return;
    setStep(0);
    fadeAnim.setValue(0);
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 220,
      useNativeDriver: true,
    }).start();
  }, [visible]);

  useEffect(() => {
    if (visible && onStepChange) {
      onStepChange(step, steps[step]);
    }
  }, [visible, step]);

  const active = steps[step] || steps[0];
  const showArrow = Boolean(visible && active?.showScrollArrow);

  useEffect(() => {
    if (!showArrow) {
      arrowBounce.setValue(0);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(arrowBounce, {
          toValue: 9,
          duration: 550,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(arrowBounce, {
          toValue: 0,
          duration: 550,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [showArrow]);

  if (!visible || !steps.length || !active) return null;

  const r = active.rect;
  const pad = active.padding ?? 4;
  const hx = r ? Math.max(4, r.x - pad) : Math.max(16, winW * 0.1);
  const hy = r ? Math.max(4, r.y - pad) : Math.max(80, winH * 0.35);
  const hw = r ? Math.max(36, Math.min(winW - hx - 4, r.width + pad * 2)) : winW * 0.8;
  const maxBot = active.clipBottom != null ? Math.min(winH - 4, active.clipBottom) : winH - 4;
  const hh = r ? Math.max(32, Math.min(maxBot - hy, r.height + pad * 2)) : 54;
  const bottomStart = Math.min(winH, hy + hh);
  const rad = active.borderRadius ?? 15;

  const centerX = hx + hw / 2;
  const accent = active.accent || '#38bdf8';
  const cardWidth = Math.min(winW - 32, 336);
  const cardLeft = Math.max(16, Math.min(winW - cardWidth - 16, centerX - cardWidth / 2));
  const pointerOffset = Math.max(18, Math.min(cardWidth - 28, centerX - cardLeft - 7));

  const safeTopBound = Math.max(topInset + 52, 92);
  const safeBottomBound = winH - Math.max(bottomInset + 64, 88);

  let placement = active.placement || 'auto';
  if (placement === 'auto') {
    const roomBelow = safeBottomBound - bottomStart;
    const roomAbove = hy - safeTopBound;
    placement = roomBelow >= 155 ? 'below' : roomAbove >= 155 ? 'above' : (roomBelow >= roomAbove ? 'below' : 'above');
  }

  const cardTopClamped =
    placement === 'below'
      ? Math.max(safeTopBound, Math.min(winH - Math.max(bottomInset, 24) - 175, bottomStart + 14))
      : Math.max(safeTopBound, Math.min(winH - Math.max(bottomInset, 24) - 180, hy - 172));

  const handleNext = () => {
    if (step < steps.length - 1) {
      setStep((s) => s + 1);
    } else {
      onFinish?.();
    }
  };

  const titleText = active.label || (active.labelKey ? t(active.labelKey) : '');
  const tipText = active.tip || (active.tipKey ? t(active.tipKey) : '');

  const body = (
    <Animated.View
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout || {};
        if (width && height && (!boxSize || boxSize.width !== width || boxSize.height !== height)) {
          setBoxSize({ width, height });
        }
      }}
      style={[styles.root, { opacity: fadeAnim }]}
      pointerEvents="box-none"
    >
      {/* Crisp SVG Dark Veil with Rounded Cutout Over Target */}
      <Svg width={winW} height={winH} style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <Mask id="linguaSpotlightMask">
            <Rect x="0" y="0" width={winW} height={winH} fill="white" />
            <Rect x={hx} y={hy} width={hw} height={hh} rx={rad} ry={rad} fill="black" />
          </Mask>
        </Defs>
        <Rect
          x="0"
          y="0"
          width={winW}
          height={winH}
          fill="rgba(2, 6, 18, 0.84)"
          mask="url(#linguaSpotlightMask)"
        />
      </Svg>

      {/* Tapping outside advances/closes cleanly so screen never feels trapped */}
      <Pressable style={StyleSheet.absoluteFill} onPress={handleNext} />

      {/* Glowing Highlight Ring */}
      <TouchableOpacity
        activeOpacity={0.92}
        onPress={handleNext}
        style={[
          styles.highlightRing,
          {
            left: hx,
            top: hy,
            width: hw,
            height: hh,
            borderRadius: rad,
            borderColor: accent,
          },
        ]}
      />

      {/* Always-Visible Top-Right Skip Pill */}
      <TouchableOpacity
        onPress={() => onFinish?.()}
        activeOpacity={0.8}
        style={[
          styles.topSkipPill,
          { top: Math.max(topInset + 8, Platform.OS === 'ios' ? 50 : 38) },
        ]}
      >
        <Text style={styles.topSkipText}>{t('spotSkip')}</Text>
        <Ionicons name="close" size={14} color="#e2e8f0" />
      </TouchableOpacity>

      {/* Clamped Floating Tip Card */}
      <View
        style={[
          styles.card,
          {
            top: cardTopClamped,
            left: cardLeft,
            width: cardWidth,
            borderColor: `${accent}88`,
          },
        ]}
      >
        {placement === 'below' && (
          <View
            style={[
              styles.pointerUp,
              {
                left: pointerOffset,
                borderBottomColor: '#0f172a',
              },
            ]}
          />
        )}

        <View style={styles.cardHeader}>
          <View style={[styles.tipBadge, { backgroundColor: `${accent}24`, borderColor: `${accent}66` }]}>
            <Ionicons name={active.icon || 'bulb-outline'} size={13} color={accent} />
            <Text style={[styles.tipBadgeText, { color: accent }]}>
              TIP • {step + 1} / {steps.length}
            </Text>
          </View>
          {Boolean(titleText) && (
            <Text style={styles.tabTitle} numberOfLines={1}>
              {titleText}
            </Text>
          )}
        </View>

        <Text style={styles.tipBody}>{tipText}</Text>

        <View style={styles.actionsRow}>
          <TouchableOpacity onPress={() => onFinish?.()} style={styles.skipBtn} activeOpacity={0.75}>
            <Text style={styles.skipText}>{t('spotSkip')}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handleNext}
            style={[styles.nextBtn, { backgroundColor: accent }]}
            activeOpacity={0.85}
          >
            <Text style={styles.nextText}>
              {step === steps.length - 1 ? t('spotStart') : t('spotNext')}
            </Text>
            <Ionicons
              name={step === steps.length - 1 ? 'checkmark' : 'arrow-forward'}
              size={14}
              color="#041226"
            />
          </TouchableOpacity>
        </View>

        {placement !== 'below' && (
          <View
            style={[
              styles.pointerDown,
              {
                left: pointerOffset,
                borderTopColor: '#0f172a',
              },
            ]}
          />
        )}
      </View>

      {/* Bouncing Downward Scroll Arrow Just Above Bottom Tabs */}
      {showArrow && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.scrollArrowWrap,
            {
              bottom: Math.max(bottomInset + 64, 86),
              transform: [{ translateY: arrowBounce }],
            },
          ]}
        >
          <View style={[styles.scrollArrowPill, { borderColor: `${accent}88` }]}>
            <Ionicons name="chevron-down" size={18} color={accent} />
            <Ionicons name="chevron-down" size={18} color={accent} style={{ marginTop: -11 }} />
          </View>
        </Animated.View>
      )}
    </Animated.View>
  );

  if (useModal) {
    return (
      <Modal visible={visible} transparent statusBarTranslucent animationType="none" onRequestClose={onFinish}>
        {body}
      </Modal>
    );
  }

  return body;
}

export default function SpotlightTour({ visible, tabLayouts = [], bottomInset = 24, topInset = 36, onFinish }) {
  const { width: winW, height: winH } = useWindowDimensions();
  const fallbackW = winW / 5;
  const steps = DEFAULT_TAB_STEPS.map((item, idx) => {
    const measured = tabLayouts[idx];
    return {
      ...item,
      placement: 'above',
      padding: 4,
      rect: measured || {
        x: idx * fallbackW + 8,
        y: Math.max(0, winH - bottomInset - 54),
        width: fallbackW - 16,
        height: 46,
      },
    };
  });

  return (
    <SpotlightOverlay
      visible={visible}
      steps={steps}
      bottomInset={bottomInset}
      topInset={topInset}
      onFinish={onFinish}
    />
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 995,
  },
  highlightRing: {
    position: 'absolute',
    borderWidth: 2,
    backgroundColor: 'transparent',
    shadowColor: '#38bdf8',
    shadowOpacity: 0.55,
    shadowRadius: 12,
    elevation: 8,
  },
  topSkipPill: {
    position: 'absolute',
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(15, 23, 42, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.45)',
    zIndex: 1002,
    elevation: 15,
  },
  topSkipText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#e2e8f0',
  },
  card: {
    position: 'absolute',
    backgroundColor: '#0f172a',
    borderRadius: 18,
    padding: 15,
    borderWidth: 1.4,
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 16,
    elevation: 14,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    gap: 8,
  },
  tipBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  tipBadgeText: {
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  tabTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#f8fafc',
    flexShrink: 1,
  },
  tipBody: {
    fontSize: 13,
    lineHeight: 19,
    color: '#cbd5e1',
    marginBottom: 14,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  skipBtn: {
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: 'rgba(148, 163, 184, 0.14)',
  },
  skipText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#cbd5e1',
  },
  nextBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: 11,
  },
  nextText: {
    fontSize: 12.5,
    fontWeight: '900',
    color: '#041226',
  },
  pointerDown: {
    position: 'absolute',
    bottom: -9,
    width: 0,
    height: 0,
    borderLeftWidth: 8,
    borderRightWidth: 8,
    borderTopWidth: 9,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  pointerUp: {
    position: 'absolute',
    top: -9,
    width: 0,
    height: 0,
    borderLeftWidth: 8,
    borderRightWidth: 8,
    borderBottomWidth: 9,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  scrollArrowWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 999,
  },
  scrollArrowPill: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(15, 23, 42, 0.92)',
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 10,
  },
});
