// src/screens/OnboardingScreen.js - Super-Inspired First-Launch Onboarding Flow
import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import LinguaMascot from '../components/LinguaMascot';
import Storage from '../services/storage';
import { startNativeClock, pingPongEase } from '../utils/smoothClock';

const AUTONYMS = {
  en: 'English',
  tr: 'Turkish',
  de: 'German',
  es: 'Spanish',
  fr: 'French',
  it: 'Italian',
  ru: 'Russian',
};

const LANG_ORDER = ['en', 'tr', 'de', 'es', 'fr', 'it', 'ru'];

import OnboardingPage from '../web/pages/OnboardingPage';
import { useIsDesktop } from '../hooks/useWebLayout';

export default function OnboardingScreen({ onComplete }) {
  const isDesktop = useIsDesktop(); // [web]
  const { nativeLang, learningLang, languages, setLanguages, t } = useLanguage();
  const { getPageTheme } = useTheme();
  const theme = getPageTheme('Onboarding');
  const isLight = Boolean(theme?.isLight);
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState(0); // 0: showcase | 1: native | 2: learning
  const [aiConsent, setAiConsent] = useState(true);
  const [consentError, setConsentError] = useState(false);

  const onbClock = useRef(new Animated.Value(0)).current;
  const streakSlide = useRef(new Animated.Value(-40)).current;
  const stepFade = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(streakSlide, {
      toValue: 0,
      duration: 650,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();

    const clockLoop = startNativeClock(onbClock, 3000);
    return () => {
      clockLoop.stop();
    };
  }, []);

  const sparklePulse = pingPongEase(onbClock, { min: 0.45, max: 1.0, freq: 2 });

  useEffect(() => {
    stepFade.setValue(0);
    Animated.timing(stepFade, {
      toValue: 1,
      duration: 240,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [step]);

  const handleSelectNative = async (code) => {
    const nextLearning = code === 'en' ? 'tr' : (learningLang === code ? 'en' : learningLang);
    await setLanguages(code, nextLearning);
  };

  const handleSelectLearning = async (code) => {
    await setLanguages(nativeLang, code);
  };

  const handleFinish = async () => {
    if (!aiConsent) {
      setConsentError(true);
      return;
    }
    const safeLearning = learningLang === nativeLang ? (nativeLang === 'en' ? 'tr' : 'en') : learningLang;
    await Storage.set('@lingua_ai_consent_v1', true).catch(() => {});
    await setLanguages(nativeLang, safeLearning);
    if (onComplete) onComplete();
  };

  const topPad = Math.max(insets.top, 20) + 8;
  const bottomPad = Math.max(insets.bottom, 22) + 10;

  if (isDesktop) {
    return (
      <OnboardingPage
        {...{ step, nativeLang, learningLang, consentError }} onStep={setStep} languages={LANG_ORDER.map((code) => languages[code]).filter(Boolean)}
        onNative={handleSelectNative} onLearning={handleSelectLearning} consent={aiConsent} onFinish={handleFinish}
        onConsent={() => { if (!aiConsent) setConsentError(false); setAiConsent(!aiConsent); }}
      />
    );
  }

  return (
    <LinearGradient
      colors={isLight ? [theme.background, theme.background, theme.surfaceTint1] : ['#0e245c', '#091538', '#050b1f']}
      locations={[0, 0.55, 1]}
      style={[styles.root, isLight && { backgroundColor: theme.background }]}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: topPad, paddingBottom: bottomPad },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {step === 0 ? (
          <Animated.View style={[styles.stepWrap, { opacity: stepFade }]}>
            {/* Brand Header Pill + Wordmark */}
            <View style={styles.brandHeader}>
              <LinearGradient
                colors={['#34d399', '#38bdf8', '#818cf8']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.studioPill}
              >
                <Text style={styles.studioPillText}>{t('onbBadge')}</Text>
              </LinearGradient>
              <Text style={[styles.brandWordmark, isLight && { color: theme.textPrimary }]}>Lingua</Text>
            </View>

            {/* Kinetic Comet Hero Visual (No Owl Mascot) */}
            <View style={styles.heroStage}>
              <Animated.View
                style={[
                  styles.cometTrailWrap,
                  { transform: [{ translateX: streakSlide }] },
                ]}
              >
                <LinearGradient
                  colors={['rgba(56, 189, 248, 0.04)', 'rgba(56, 189, 248, 0.36)', 'rgba(224, 242, 254, 0.94)']}
                  start={{ x: 0, y: 0.5 }}
                  end={{ x: 1, y: 0.5 }}
                  style={styles.cometTrail}
                />
              </Animated.View>

              <Animated.View
                style={[
                  styles.sparkleTopLeft,
                  { opacity: sparklePulse, transform: [{ scale: sparklePulse }] },
                ]}
              >
                <Ionicons name="sparkles" size={18} color="#34d399" />
              </Animated.View>
              <Animated.View
                style={[
                  styles.sparkleBottomRight,
                  { opacity: sparklePulse, transform: [{ scale: sparklePulse }] },
                ]}
              >
                <Ionicons name="sparkles" size={16} color="#a78bfa" />
              </Animated.View>
              <Animated.View style={[styles.sparkleDotCyan, { opacity: sparklePulse }]} />

              <LinguaMascot variant="hero" size={168} />
            </View>

            {/* Hero Copy & Services List */}
            <View style={styles.copySection}>
              <Text style={[styles.heroHeadline, isLight && { color: theme.textPrimary }]}>
                {t('onbHeroLine1')}{' '}
                <Text style={[styles.heroHeadlineAccent, isLight && { color: theme.accentStrong }]}>{t('onbHeroAccent')}</Text>
              </Text>
              <Text style={[styles.heroSubtext, isLight && { color: theme.textSecondary }]}>{t('onbHeroSub')}</Text>

              <View style={[styles.servicesCard, isLight && { backgroundColor: theme.surfaceTint1, borderColor: theme.borderTint }]}>
                <View style={styles.serviceRow}>
                  <View style={[styles.serviceIconBox, isLight ? { backgroundColor: theme.successSoft, borderColor: theme.success } : { backgroundColor: 'rgba(52, 211, 153, 0.16)', borderColor: 'rgba(52, 211, 153, 0.35)' }]}>
                    <Ionicons name="book-outline" size={18} color={isLight ? theme.successStrong : '#34d399'} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.serviceTitle, isLight && { color: theme.textPrimary }]}>{t('onbSvc1Title')}</Text>
                    <Text style={[styles.serviceDesc, isLight && { color: theme.textSecondary }]}>{t('onbSvc1Desc')}</Text>
                  </View>
                </View>

                <View style={[styles.serviceDivider, isLight && { backgroundColor: theme.borderTint }]} />

                <View style={styles.serviceRow}>
                  <View style={[styles.serviceIconBox, isLight ? { backgroundColor: theme.surfaceTint2, borderColor: theme.borderTint } : { backgroundColor: 'rgba(56, 189, 248, 0.16)', borderColor: 'rgba(56, 189, 248, 0.35)' }]}>
                    <Ionicons name="mic-outline" size={18} color={isLight ? theme.accentStrong : '#38bdf8'} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.serviceTitle, isLight && { color: theme.textPrimary }]}>{t('onbSvc2Title')}</Text>
                    <Text style={[styles.serviceDesc, isLight && { color: theme.textSecondary }]}>{t('onbSvc2Desc')}</Text>
                  </View>
                </View>

                <View style={[styles.serviceDivider, isLight && { backgroundColor: theme.borderTint }]} />

                <View style={styles.serviceRow}>
                  <View style={[styles.serviceIconBox, isLight ? { backgroundColor: theme.surfaceTint2, borderColor: theme.borderTint } : { backgroundColor: 'rgba(167, 139, 250, 0.16)', borderColor: 'rgba(167, 139, 250, 0.35)' }]}>
                    <Ionicons name="people-outline" size={18} color={isLight ? theme.accentStrong : '#a78bfa'} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.serviceTitle, isLight && { color: theme.textPrimary }]}>{t('onbSvc3Title')}</Text>
                    <Text style={[styles.serviceDesc, isLight && { color: theme.textSecondary }]}>{t('onbSvc3Desc')}</Text>
                  </View>
                </View>
              </View>
            </View>

            {/* Chunky 3D CTA Button */}
            <View style={styles.ctaArea}>
              <TouchableOpacity
                style={[styles.ctaButton3D, isLight && { backgroundColor: theme.accent, borderBottomColor: theme.accentStrong }]}
                onPress={() => setStep(1)}
                activeOpacity={0.85}
                accessibilityLabel={t('onbGetStarted')}
              >
                <Text style={[styles.ctaButtonText, isLight && { color: theme.onAccent }]}>{t('onbGetStarted')}</Text>
              </TouchableOpacity>
            </View>
          </Animated.View>
        ) : (
          <Animated.View style={[styles.stepWrap, { opacity: stepFade }]}>
            {/* Step Progress Bar Header */}
            <View style={styles.progressHeader}>
              <TouchableOpacity
                style={[styles.backIconBtn, isLight && { backgroundColor: theme.surfaceTint2, borderColor: theme.borderTint }]}
                onPress={() => setStep(step === 2 ? 1 : 0)}
                activeOpacity={0.75}
              >
                <Ionicons name="arrow-back" size={20} color={isLight ? theme.textPrimary : '#e2e8f0'} />
              </TouchableOpacity>

              <View style={styles.progressTrackWrap}>
                <View style={[styles.progressTrack, isLight && { backgroundColor: theme.surfaceTint2 }]}>
                  <LinearGradient
                    colors={isLight ? [theme.accent, theme.accentStrong] : ['#34d399', '#38bdf8']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={[styles.progressFill, { width: step === 1 ? '50%' : '100%' }]}
                  />
                </View>
                <Text style={[styles.stepLabelText, isLight && { color: theme.textSecondary }]}>
                  {t('onbStepLabel').replace('{cur}', String(step))}
                </Text>
              </View>
            </View>

            {/* Step Title & Language List */}
            <View style={{ flex: 1, marginTop: 12 }}>
              <Text style={[styles.stepHeading, isLight && { color: theme.textPrimary }]}>
                {step === 1 ? t('onbNativeTitle') : t('onbLearningTitle')}
              </Text>
              <Text style={[styles.stepSubheading, isLight && { color: theme.textSecondary }]}>
                {step === 1 ? t('onbNativeSub') : t('langModalCommunityNote')}
              </Text>

              <View style={styles.langList}>
                {LANG_ORDER.filter((code) => step === 1 || code !== nativeLang).map((code) => {
                  const meta = languages[code] || { code, flag: code.toUpperCase(), nameEn: code };
                  const isSelected = step === 1 ? nativeLang === code : learningLang === code;
                  const translatedName = t(`langName_${code}`);
                  const autonym = AUTONYMS[code] || meta.nameEn;

                  return (
                    <TouchableOpacity
                      key={`${step}_${code}`}
                      style={[
                        styles.langCard,
                        isLight && { backgroundColor: theme.surfaceTint1, borderColor: theme.borderTint },
                        isSelected && (isLight ? { backgroundColor: theme.surfaceTint3, borderColor: theme.accent } : styles.langCardSelected),
                      ]}
                      onPress={() =>
                        step === 1 ? handleSelectNative(code) : handleSelectLearning(code)
                      }
                      activeOpacity={0.8}
                    >
                      <View
                        style={[
                          styles.langCodeBadge,
                          isLight && { backgroundColor: theme.surfaceTint2, borderColor: theme.borderTint },
                          isSelected && (isLight ? { backgroundColor: theme.accent, borderColor: theme.accent } : styles.langCodeBadgeSelected),
                        ]}
                      >
                        <Text
                          style={[
                            styles.langCodeText,
                            isLight && { color: theme.accentStrong },
                            isSelected && { color: isLight ? theme.onAccent : '#06122c' },
                          ]}
                        >
                          {meta.flag || code.toUpperCase()}
                        </Text>
                      </View>

                      <View style={{ flex: 1 }}>
                        <Text style={[styles.langAutonym, isLight && { color: theme.textPrimary }]}>{autonym}</Text>
                        {translatedName && translatedName !== autonym && (
                          <Text style={[styles.langTranslatedSub, isLight && { color: theme.textSecondary }]}>{translatedName}</Text>
                        )}
                      </View>

                      <Ionicons
                        name={isSelected ? 'checkmark-circle' : 'ellipse-outline'}
                        size={22}
                        color={isSelected ? (isLight ? theme.accentStrong : '#34d399') : (isLight ? theme.textMuted : '#475569')}
                      />
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Bottom 3D CTA Button */}
            <View style={styles.ctaArea}>
              {step === 2 && (
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={() => {
                    const next = !aiConsent;
                    setAiConsent(next);
                    if (next) setConsentError(false);
                  }}
                  style={[
                    styles.aiNoticeBox,
                    isLight && { backgroundColor: theme.surfaceTint1, borderColor: theme.borderTint },
                    consentError && { borderColor: '#f43f5e' },
                  ]}
                >
                  <Ionicons
                    name={aiConsent ? 'checkbox' : 'square-outline'}
                    size={19}
                    color={consentError ? '#fb7185' : aiConsent ? (isLight ? theme.accentStrong : '#38bdf8') : '#94a3b8'}
                    style={{ marginTop: 1 }}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.aiNoticeText, isLight && { color: theme.textSecondary }]}>
                      {t('onbAiDataNotice')}
                    </Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 5 }}>
                      <TouchableOpacity
                        onPress={() => Linking.openURL('https://linguaweb.onrender.com/privacy').catch(() => {})}
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      >
                        <Text style={{ fontSize: 11, fontWeight: '700', color: isLight ? theme.accentStrong : '#7dd3fc', textDecorationLine: 'underline' }}>
                          {t('privacyPolicyBtn')}
                        </Text>
                      </TouchableOpacity>
                      {consentError && (
                        <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#fb7185' }}>
                          {t('onbConsentRequired')}
                        </Text>
                      )}
                    </View>
                  </View>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={[styles.ctaButton3D, isLight && { backgroundColor: theme.accent, borderBottomColor: theme.accentStrong }]}
                onPress={() => (step === 1 ? setStep(2) : handleFinish())}
                activeOpacity={0.85}
                accessibilityLabel={step === 1 ? t('onbContinueBtn') : t('onbFinishBtn')}
              >
                <Text style={[styles.ctaButtonText, isLight && { color: theme.onAccent }]}>
                  {step === 1 ? t('onbContinueBtn') : t('onbFinishBtn')}
                </Text>
              </TouchableOpacity>
            </View>
          </Animated.View>
        )}
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#050b1f',
  },
  aiNoticeBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.28)',
    marginBottom: 10,
  },
  aiNoticeText: {
    flex: 1,
    fontSize: 11,
    lineHeight: 15.5,
    color: '#cbd5e1',
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 22,
  },
  stepWrap: {
    flex: 1,
    justifyContent: 'space-between',
  },
  brandHeader: {
    alignItems: 'center',
    marginTop: 4,
  },
  studioPill: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    marginBottom: 6,
  },
  studioPillText: {
    fontSize: 10,
    fontWeight: '900',
    color: '#041226',
    letterSpacing: 1.1,
  },
  brandWordmark: {
    fontSize: 30,
    fontWeight: '900',
    color: '#ffffff',
    letterSpacing: 0.4,
  },
  heroStage: {
    height: 196,
    justifyContent: 'center',
    alignItems: 'center',
    marginVertical: 8,
    position: 'relative',
  },
  cometTrailWrap: {
    position: 'absolute',
    left: -26,
    right: '36%',
    height: 82,
    justifyContent: 'center',
  },
  cometTrail: {
    width: '100%',
    height: 82,
    borderTopRightRadius: 41,
    borderBottomRightRadius: 41,
  },
  emblemOuterRing: {
    shadowColor: '#38bdf8',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.48,
    shadowRadius: 22,
    elevation: 14,
  },
  emblemGradientBorder: {
    width: 112,
    height: 112,
    borderRadius: 34,
    padding: 3.5,
  },
  emblemInnerCard: {
    flex: 1,
    borderRadius: 31,
    overflow: 'hidden',
    backgroundColor: '#071128',
  },
  emblemIcon: {
    width: '100%',
    height: '100%',
  },
  sparkleTopLeft: {
    position: 'absolute',
    top: 16,
    left: '24%',
  },
  sparkleBottomRight: {
    position: 'absolute',
    bottom: 18,
    right: '20%',
  },
  sparkleDotCyan: {
    position: 'absolute',
    top: 28,
    right: '24%',
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#38bdf8',
  },
  copySection: {
    alignItems: 'center',
    marginBottom: 14,
  },
  heroHeadline: {
    fontSize: 25,
    fontWeight: '900',
    color: '#ffffff',
    textAlign: 'center',
    lineHeight: 32,
  },
  heroHeadlineAccent: {
    color: '#34d399',
  },
  heroSubtext: {
    fontSize: 13.5,
    color: '#cbd5e1',
    textAlign: 'center',
    lineHeight: 19,
    marginTop: 8,
    paddingHorizontal: 8,
  },
  servicesCard: {
    width: '100%',
    marginTop: 18,
    backgroundColor: 'rgba(13, 27, 66, 0.78)',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(96, 165, 250, 0.24)',
    padding: 14,
    gap: 10,
  },
  serviceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  serviceIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  serviceTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#ffffff',
  },
  serviceDesc: {
    fontSize: 11.5,
    color: '#94a3b8',
    marginTop: 2,
    lineHeight: 15,
  },
  serviceDivider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  ctaArea: {
    paddingTop: 14,
  },
  ctaButton3D: {
    backgroundColor: '#ffffff',
    borderRadius: 18,
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 5,
    borderBottomColor: '#cbd5e1',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 6,
  },
  ctaButtonText: {
    color: '#0b1c48',
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  progressHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 4,
  },
  backIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrackWrap: {
    flex: 1,
    gap: 4,
  },
  progressTrack: {
    height: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderRadius: 5,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 5,
  },
  stepLabelText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#94a3b8',
    letterSpacing: 0.8,
  },
  stepHeading: {
    fontSize: 22,
    fontWeight: '900',
    color: '#ffffff',
    marginTop: 6,
  },
  stepSubheading: {
    fontSize: 13,
    color: '#94a3b8',
    lineHeight: 18,
    marginTop: 4,
    marginBottom: 14,
  },
  langList: {
    gap: 10,
  },
  langCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    backgroundColor: 'rgba(13, 27, 66, 0.78)',
    borderWidth: 1.5,
    borderColor: 'rgba(148, 163, 184, 0.2)',
  },
  langCardSelected: {
    backgroundColor: 'rgba(52, 211, 153, 0.14)',
    borderColor: '#34d399',
  },
  langCodeBadge: {
    width: 40,
    height: 32,
    borderRadius: 10,
    backgroundColor: 'rgba(56, 189, 248, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  langCodeBadgeSelected: {
    backgroundColor: '#34d399',
    borderColor: '#34d399',
  },
  langCodeText: {
    fontSize: 12,
    fontWeight: '900',
    color: '#7dd3fc',
    letterSpacing: 0.6,
  },
  langAutonym: {
    fontSize: 15,
    fontWeight: '800',
    color: '#ffffff',
  },
  langTranslatedSub: {
    fontSize: 11.5,
    color: '#94a3b8',
    marginTop: 1,
  },
});
