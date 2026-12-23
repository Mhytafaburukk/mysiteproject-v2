// src/screens/ProScreen.js - Luxury Animated Lingua Pro Showcase & Plan Activation
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StatusBar as RNStatusBar,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useLanguage } from '../context/LanguageContext';
import { useNav } from '../context/NavigationContext';
import ProAuraBackground from '../components/ProAuraBackground';
import ProBadge from '../components/ProBadge';
import LanguageToggle from '../components/LanguageToggle';
import LinguaMascot from '../components/LinguaMascot';
import MascotTipBanner from '../components/MascotTipBanner';
import ModernAlertModal from '../components/ModernAlertModal';
import BillingService, { DEFAULT_PLAN_PRICES, PRO_PACKAGE_NAME } from '../services/billingService';
import TelemetryService from '../services/telemetryService';
import { startNativeClock, pingPongEase } from '../utils/smoothClock';

export default function ProScreen() {
  const {
    user,
    isPro,
    knownWords,
    streak,
    favorites,
    masteredWords,
    activatePro,
    cancelPro,
    toggleWeeklyReport,
  } = useAuth();
  const { theme: rawTheme, getPageTheme, applyThemeToAll } = useTheme();
  const theme = getPageTheme ? getPageTheme('Pro') : rawTheme;
  const { t, nativeLang, uiLangMode, toggleUiLangMode } = useLanguage();
  const isTr = (uiLangMode || nativeLang) !== 'en';
  const showLangToggle = true;
  const nativeShort =
    nativeLang && nativeLang !== 'en'
      ? String(nativeLang).toUpperCase().slice(0, 2)
      : 'TR';
  const { goBack, screenParams } = useNav();
  const insets = useSafeAreaInsets();
  const topSafePad = Math.max(
    insets.top || 0,
    Platform.OS === 'android' ? (RNStatusBar.currentHeight || 24) : 0,
    20
  ) + 10;

  const [selectedPlan, setSelectedPlan] = useState('yearly'); // 'yearly' | 'monthly'
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [offers, setOffers] = useState({
    monthly: { ...DEFAULT_PLAN_PRICES.monthly, liveFromPlay: false },
    yearly: { ...DEFAULT_PLAN_PRICES.yearly, liveFromPlay: false },
  });
  const [alertState, setAlertState] = useState({
    visible: false,
    title: '',
    message: '',
    icon: 'sparkles',
    iconColor: '#a855f7',
  });
  const [weeklyPreviewVisible, setWeeklyPreviewVisible] = useState(
    Boolean(screenParams?.openWeeklyPreview)
  );

  useEffect(() => {
    let active = true;
    BillingService.getCachedSubscriptionOffers()
      .then((cached) => {
        if (active && cached) setOffers(cached);
      })
      .catch(() => { });
    BillingService.fetchSubscriptionOffers()
      .then((res) => {
        if (active && res) setOffers(res);
      })
      .catch(() => { });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (screenParams?.openWeeklyPreview) {
      setWeeklyPreviewVisible(true);
    }
  }, [screenParams?.openWeeklyPreview]);

  const proClock = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    TelemetryService.trackEvent(TelemetryService.EVENTS.PAYWALL_VIEW, {
      isPro: Boolean(isPro),
    }).catch(() => {});
    const loop = startNativeClock(proClock, 5000);
    return () => loop.stop();
  }, []);

  const ringRotate = proClock.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });
  const pulseAnim = pingPongEase(proClock, { min: 1, max: 1.055, freq: 2 });

  const handleActivate = async () => {
    if (busy || restoring) return;
    setBusy(true);
    TelemetryService.trackEvent(TelemetryService.EVENTS.PURCHASE_START, {
      plan: selectedPlan,
    }).catch(() => {});
    try {
      const res = await BillingService.purchasePlan(selectedPlan, user?.username || '');
      if (res?.ok && res?.subscription) {
        await activatePro(res.plan || selectedPlan, res.subscription);
        TelemetryService.trackEvent(TelemetryService.EVENTS.PURCHASE_SUCCESS, {
          plan: res.plan || selectedPlan,
        }).catch(() => {});
        await applyThemeToAll('aurora');
        setAlertState({
          visible: true,
          title: isTr ? 'Lingua Pro Aktif!' : 'Welcome to Lingua Pro!',
          message: isTr
            ? 'Google Play ödemeniz onaylandı. Tüm Pro ayrıcalıkları ve animasyonlu temalar hesabınız için açıldı!'
            : 'Your Google Play subscription is confirmed. All Pro features and luxury themes are now unlocked!',
          icon: 'sparkles',
          iconColor: '#34d399',
        });
      } else if (!res?.canceled) {
        setAlertState({
          visible: true,
          title: res?.pending
            ? (isTr ? 'Ödeme Onay Bekliyor' : 'Payment Pending')
            : (isTr ? 'Ödeme Başlatılamadı' : 'Payment Unavailable'),
          message:
            res?.error ||
            (isTr
              ? 'Google Play ödeme penceresi açılamadı. Uygulama Play Store üzerinden yayınlandığında gerçek abonelik anında açılır.'
              : 'Could not launch Google Play checkout. Please verify your Google Play account.'),
          icon: res?.pending ? 'time-outline' : 'card-outline',
          iconColor: '#f59e0b',
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRestorePurchases = async () => {
    if (busy || restoring) return;
    setRestoring(true);
    try {
      const res = await BillingService.restoreSubscriptions(user?.username || '');
      if (res?.ok && res?.restored && res?.subscription) {
        await activatePro(res.plan || 'yearly', res.subscription);
        setAlertState({
          visible: true,
          title: isTr ? 'Abonelik Geri Yüklendi' : 'Subscription Restored',
          message: isTr
            ? 'Google Play hesabınızdaki aktif Lingua Pro aboneliği başarıyla geri yüklendi.'
            : 'Your active Lingua Pro subscription from Google Play has been restored.',
          icon: 'checkmark-circle-outline',
          iconColor: '#34d399',
        });
      } else {
        setAlertState({
          visible: true,
          title: isTr ? 'Aktif Abonelik Bulunamadı' : 'No Active Subscription Found',
          message:
            res?.error ||
            (isTr
              ? 'Bu Google Play hesabında aktif bir Lingua Pro aboneliği bulunamadı.'
              : 'No active Lingua Pro subscription was found for this Google Play account.'),
          icon: 'information-circle-outline',
          iconColor: '#38bdf8',
        });
      }
    } finally {
      setRestoring(false);
    }
  };

  const handleManageSubscription = () => {
    Linking.openURL(
      `https://play.google.com/store/account/subscriptions?package=${PRO_PACKAGE_NAME}`
    ).catch(() => { });
  };

  const handleApplyAnimatedTheme = async () => {
    await applyThemeToAll('aurora');
    setAlertState({
      visible: true,
      title: 'Aurora Prism Applied',
      message: 'Luxury animated Pro theme has been applied across all screens.',
      icon: 'color-wand-outline',
      iconColor: '#38bdf8',
    });
  };

  const handleCancelTest = async () => {
    setBusy(true);
    try {
      await cancelPro();
      setAlertState({
        visible: true,
        title: 'Switched to Free Tier',
        message: 'Your account is now on the Free plan for testing.',
        icon: 'information-circle-outline',
        iconColor: '#f59e0b',
      });
    } finally {
      setBusy(false);
    }
  };

  const featureRows = [
    {
      icon: 'bookmark-outline',
      color: '#38bdf8',
      title: isTr ? 'Kelime & Neon Kalıp Kaydetme' : 'Word & Neon Phrase Saving',
      desc: isTr
        ? 'Ücretsizde günde 5 kelime; Pro’da sınırsız kaydetme ve neon sürükle-seç ile birden fazla kelime/kalıp kaydetme.'
        : '5 words/day on Free; unlimited saves + multi-word neon drag-select for phrases in Pro.',
      free: isTr ? '5 / Gün' : '5 / Day',
      pro: isTr ? '∞ + Kalıp' : '∞ + Phrases',
    },
    {
      icon: 'language-outline',
      color: '#a78bfa',
      title: isTr ? 'Komple Metin Çevirisi' : 'Full Text Translation',
      desc: isTr
        ? 'Senaryo, Serbest Konuşma, AI Mentor ve sohbetlerde tek dokunuşla komple metin çevirisi.'
        : 'One-tap full text translation across Scenarios, Free Talk, AI Mentor & chats.',
      free: isTr ? 'Kilitli' : 'Locked',
      pro: isTr ? 'Sınırsız' : 'Unlimited',
    },
    {
      icon: 'ban-outline',
      color: '#34d399',
      title: t('proFeat1Title'),
      desc: t('proFeat1Desc'),
      free: 'Ads',
      pro: '100% Ad-Free',
    },
    {
      icon: 'trending-up-outline',
      color: '#34d399',
      title: t('proFeat2Title'),
      desc: t('proFeat2Desc'),
      free: '1-Time',
      pro: 'Live CEFR',
    },
    {
      icon: 'sparkles-outline',
      color: '#38bdf8',
      title: t('proFeat3Title'),
      desc: t('proFeat3Desc'),
      free: 'Locked',
      pro: 'Unlimited',
    },
    {
      icon: 'ribbon-outline',
      color: '#fbbf24',
      title: t('proFeat4Title'),
      desc: t('proFeat4Desc'),
      free: '1 Tip',
      pro: 'Full Archive',
    },
    {
      icon: 'construct-outline',
      color: '#f472b6',
      title: t('proFeat5Title'),
      desc: t('proFeat5Desc'),
      free: 'Preset',
      pro: 'Custom AI',
    },
    {
      icon: 'key-outline',
      color: '#38bdf8',
      title: isTr ? 'Kotandan Yemeyen Hazır AI Anahtarı' : 'Managed Cloud AI Key (Zero Quota Cost)',
      desc: isTr
        ? 'Kendi API anahtarını girmeden veya kota harcamadan sunucu destekli anında sesli ve yazılı AI pratik.'
        : 'Instant cloud voice and chat AI out of the box — no personal API key or quota consumption needed.',
      free: isTr ? "Key'siz 4 Hak" : '4 Trial Turns',
      pro: isTr ? 'Sınırsız Hazır AI' : 'Unlimited Cloud AI',
    },
    {
      icon: 'color-palette-outline',
      color: '#a78bfa',
      title: isTr ? 'Lüks Animasyonlu Temalar' : 'Luxury Animated Themes',
      desc: isTr
        ? 'Aurora Prism, Cyber Sunset, Emerald Void ve Velvet Neon canlı hareketli özel Premium temalar.'
        : 'Unlock 4 live animated holographic themes: Aurora Prism, Cyber Sunset, Emerald Void, and Velvet Neon.',
      free: isTr ? 'Temel' : 'Standard',
      pro: isTr ? '4 Lüks Tema' : '4 Luxe Themes',
    },
    {
      icon: 'diamond-outline',
      color: '#34d399',
      title: isTr ? 'Sohbet Elmas AI & Çeviri' : 'Chat Diamond AI & Translate',
      desc: isTr
        ? 'Elmas simgesiyle ana dilde yazıp anında doğal İngilizceye çevir, sesli mesaj & canlı düzeltme al.'
        : 'Tap the diamond icon to convert native text into natural English, get voice & live corrections.',
      free: isTr ? 'Standart' : 'Basic',
      pro: isTr ? 'Elmas + Sesli Koç' : 'Diamond + Coach',
    },
    {
      icon: 'scan-outline',
      color: '#38bdf8',
      title: isTr ? 'Basılı Tut & Sürükle Kayıt' : 'Long-Press & Drag Saver',
      desc: isTr
        ? 'Metinlerde basılı tutup sürükleyerek deyim ve kalıpları anlamı ve örnek cümleleriyle kaydet.'
        : 'Press & drag across any text to save idioms & phrases with meaning and usage examples.',
      free: isTr ? 'Tek Kelime' : 'Single Word',
      pro: isTr ? 'Sınırsız Kalıp' : 'Full Phrases',
    },
    {
      icon: 'flash-outline',
      color: '#f59e0b',
      title: isTr ? 'Güç Paketi & Cümle Yükseltici' : 'Power Pack & Sentence Upgrader',
      desc: isTr
        ? 'Günlük B1→B2 Güç Paketi, Cümle Yükseltici, Konuya Göre 10’lu AI Kelime Paketi ve Sesli Pratik.'
        : 'Daily B1→B2 Power Pack, Sentence Upgrader, Topic Word Generator & AI Voice Practice.',
      free: isTr ? 'Kısıtlı' : 'Locked',
      pro: isTr ? 'Tam Erişim' : 'Full Access',
    },
    {
      icon: 'analytics-outline',
      color: '#ec4899',
      title: isTr ? 'Son Etkinlik & Odak Analizi' : 'Mistakes & Focus Diagnosis',
      desc: isTr
        ? 'Yanlış yaptığın gramer konusu/tense ve kelime seviyesini tespit eden kişisel koçluk ve günlük sorular.'
        : 'Smart diagnosis pinpointing exact grammar tenses, vocab levels & tailored daily remedy drills.',
      free: isTr ? 'Özet' : 'Basic',
      pro: isTr ? 'Derin Analiz' : 'Deep Coaching',
    },
  ];

  const expiryText = user?.proExpiresAt
    ? new Date(user.proExpiresAt).toLocaleDateString()
    : '';

  return (
    <LinearGradient
      colors={theme?.isLight ? theme.bg : ['#120c3b', '#071333', '#040817']}
      locations={[0, 0.48, 1]}
      style={[styles.root, { paddingBottom: insets.bottom }]}
    >
      <ProAuraBackground
        active={!theme?.isLight}
        theme={{ orbColors: ['#a855f7', '#38bdf8', '#34d399'] }}
      />

      {/* Header */}
      <View style={[styles.topBar, { paddingTop: topSafePad }]}>
        <TouchableOpacity
          style={[styles.backBtn, theme?.isLight && { backgroundColor: theme.surfaceTint2, borderColor: theme.borderTint }]}
          onPress={goBack}
          activeOpacity={0.8}
        >
          <Ionicons name="arrow-back" size={20} color={theme?.textPrimary || '#e2e8f0'} />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={[styles.headerTitle, theme?.isLight && { color: theme.textPrimary }]}>{t('proTitle')}</Text>
          <ProBadge small label="PRO" />
        </View>
        <LanguageToggle accentColor={theme?.accent || '#a855f7'} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: 24 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Animated Holographic Hero Mascot */}
        <View style={styles.heroSection}>
          <View style={styles.emblemStage}>
            <Animated.View
              style={[
                styles.rotatingHaloWrap,
                { transform: [{ rotate: ringRotate }, { scale: pulseAnim }] },
              ]}
            >
              <LinearGradient
                colors={['#f59e0b', '#ec4899', '#8b5cf6', '#38bdf8', '#34d399']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.rotatingHalo}
              />
            </Animated.View>

            <LinguaMascot
              variant="celebrate"
              entrance="float"
              size={130}
              proAura
            />
          </View>

          <ProBadge label={t('proAcceleratorBadge')} style={{ marginBottom: 10 }} />

          <Text style={[styles.heroTitle, theme?.isLight && { color: theme.textPrimary }]}>
            {t('proHeroTitlePrefix')}
            <Text style={[styles.heroAccent, theme?.isLight && { color: theme.accentStrong }]}>{t('proHeroTitleAccent')}</Text>
          </Text>
          <Text style={[styles.heroSub, theme?.isLight && { color: theme.textSecondary }]}>
            {screenParams?.placementResult?.cefr
              ? `${screenParams.placementResult.cefr} (${screenParams.placementResult.remainingPct}% ${t('remaining')} → ${screenParams.placementResult.nextCefr})`
              : t('proHeroSubDefault')}
          </Text>
        </View>

        {isPro ? (
          /* Active Pro Member Card (Minimalist: Lingua Pro Active only) */
          <LinearGradient
            colors={theme?.isLight ? [theme.surfaceTint1, theme.surfaceTint1] : ['rgba(88, 28, 135, 0.55)', 'rgba(15, 23, 42, 0.9)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[styles.activeProCard, theme?.isLight && { borderColor: theme.borderTint }]}
          >
            <View style={styles.activeHeaderRow}>
              <View style={[styles.activeIconCircle, theme?.isLight && { backgroundColor: theme.successSoft }]}>
                <Ionicons name="checkmark-circle" size={24} color={theme?.successStrong || '#34d399'} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.activeTitle, theme?.isLight && { color: theme.textPrimary }]}>
                  {isTr ? 'Lingua Pro Aktif' : 'Lingua Pro Active'}
                </Text>
                {!!expiryText && (
                  <Text style={{ fontSize: 11.5, color: theme?.textSecondary || '#94a3b8', marginTop: 2 }}>
                    {isTr ? `Yenileme / Bitiş: ${expiryText}` : `Renews / Valid until: ${expiryText}`}
                  </Text>
                )}
              </View>
              <TouchableOpacity
                onPress={handleManageSubscription}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 10,
                  backgroundColor: theme?.isLight ? theme.surfaceTint2 : 'rgba(255,255,255,0.08)',
                  borderWidth: 1,
                  borderColor: theme?.isLight ? theme.borderTint : 'rgba(255,255,255,0.16)',
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: '800', color: theme?.isLight ? theme.accentStrong : '#e2e8f0' }}>
                  {isTr ? 'Yönet' : 'Manage'}
                </Text>
              </TouchableOpacity>
            </View>
          </LinearGradient>
        ) : (
          /* Free -> Real Google Play Subscription Checkout Cards (No Free Trial) */
          <View style={styles.plansWrap}>
            <View style={styles.plansRow}>
              <TouchableOpacity
                style={[
                  styles.planCard,
                  theme?.isLight && { backgroundColor: theme.surfaceTint1, borderColor: theme.borderTint },
                  selectedPlan === 'yearly' && (theme?.isLight ? { backgroundColor: theme.surfaceTint2, borderColor: theme.accent } : styles.planCardSelected),
                ]}
                onPress={() => setSelectedPlan('yearly')}
                activeOpacity={0.85}
              >
                <LinearGradient
                  colors={['#f59e0b', '#ec4899']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.saveBadge}
                >
                  <Text style={styles.saveBadgeText}>{t('proSaveBadge')}</Text>
                </LinearGradient>
                <Text style={[styles.planName, theme?.isLight && { color: theme.textPrimary }]}>{t('proPlanYearly')}</Text>
                <Text style={[styles.planPrice, theme?.isLight && { color: theme.accentStrong }]}>
                  {offers.yearly.formattedPrice} {isTr ? offers.yearly.periodTr : offers.yearly.periodEn}
                </Text>
                <Text style={{ fontSize: 11, fontWeight: '700', color: theme?.isLight ? theme.textSecondary : '#94a3b8', marginTop: 3 }}>
                  {isTr
                    ? `${offers.yearly.monthlyEquivalentTr || 'Aylık ₺90'} • KDV dahil`
                    : `${offers.yearly.monthlyEquivalentEn || '₺90 / mo'} • VAT incl.`}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.planCard,
                  theme?.isLight && { backgroundColor: theme.surfaceTint1, borderColor: theme.borderTint },
                  selectedPlan === 'monthly' && (theme?.isLight ? { backgroundColor: theme.surfaceTint2, borderColor: theme.accent } : styles.planCardSelected),
                ]}
                onPress={() => setSelectedPlan('monthly')}
                activeOpacity={0.85}
              >
                <Text style={[styles.planName, { marginTop: 10 }, theme?.isLight && { color: theme.textPrimary }]}>
                  {t('proPlanMonthly')}
                </Text>
                <Text style={[styles.planPrice, theme?.isLight && { color: theme.accentStrong }]}>
                  {offers.monthly.formattedPrice} {isTr ? offers.monthly.periodTr : offers.monthly.periodEn}
                </Text>
                <Text style={{ fontSize: 11, fontWeight: '600', color: theme?.isLight ? theme.textSecondary : '#94a3b8', marginTop: 3 }}>
                  {isTr ? 'KDV dahil • İstediğin zaman iptal et' : 'VAT incl. • Cancel anytime'}
                </Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={[styles.ctaWrap, (busy || restoring) && { opacity: 0.7 }]}
              onPress={handleActivate}
              disabled={busy || restoring}
              activeOpacity={0.88}
            >
              <LinearGradient
                colors={theme?.isLight ? [theme.accent, theme.accent] : ['#ffffff', '#e0f2fe']}
                style={styles.ctaButton3D}
              >
                {busy ? (
                  <ActivityIndicator size="small" color={theme?.isLight ? theme.onAccent : '#4f46e5'} />
                ) : (
                  <Ionicons name="shield-checkmark" size={18} color={theme?.isLight ? theme.onAccent : '#4f46e5'} />
                )}
                <Text style={[styles.ctaText, theme?.isLight && { color: theme.onAccent }]}>
                  {busy
                    ? (isTr ? 'Google Play Açılıyor...' : 'Opening Google Play...')
                    : selectedPlan === 'yearly'
                      ? (isTr ? `Yıllık Pro Satın Al • ${offers.yearly.formattedPrice}` : `Subscribe Yearly • ${offers.yearly.formattedPrice}`)
                      : (isTr ? `Aylık Pro Satın Al • ${offers.monthly.formattedPrice}` : `Subscribe Monthly • ${offers.monthly.formattedPrice}`)}
                </Text>
              </LinearGradient>
            </TouchableOpacity>

            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, paddingHorizontal: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <Ionicons name="logo-google-playstore" size={14} color={theme?.isLight ? theme.textSecondary : '#94a3b8'} />
                <Text style={{ fontSize: 11.5, fontWeight: '600', color: theme?.isLight ? theme.textSecondary : '#94a3b8' }}>
                  {isTr ? 'Google Play Güvenli Ödeme' : 'Google Play Secure Checkout'}
                </Text>
              </View>
              <TouchableOpacity onPress={handleRestorePurchases} disabled={restoring || busy} activeOpacity={0.75}>
                <Text style={{ fontSize: 11.5, fontWeight: '800', color: theme?.isLight ? theme.accentStrong : '#38bdf8' }}>
                  {restoring
                    ? (isTr ? 'Kontrol ediliyor...' : 'Checking...')
                    : (isTr ? 'Satın Alımları Geri Yükle' : 'Restore Purchases')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Side-by-Side Detailed Free vs Pro Comparison Matrix */}
        <View style={[styles.tableCard, theme?.isLight && { backgroundColor: theme.surfaceTint1, borderColor: theme.borderTint }]}>
          <Text style={[styles.tableHeading, theme?.isLight && { color: theme.textPrimary }]}>Free vs. Lingua Pro Comparison</Text>
          <Text style={[styles.tableSubHeading, theme?.isLight && { color: theme.textSecondary }]}>
            See every advantage included with your Pro membership
          </Text>

          <View style={styles.tableColHeaders}>
            <Text style={[styles.colHeaderFeature, theme?.isLight && { color: theme.textSecondary }]}>FEATURE</Text>
            <Text style={[styles.colHeaderFree, theme?.isLight && { color: theme.textSecondary }]}>FREE</Text>
            <Text style={[styles.colHeaderPro, theme?.isLight && { color: theme.accentStrong }]}>PRO</Text>
          </View>

          {featureRows.map((row, idx) => (
            <View
              key={row.title}
              style={[
                styles.tableRow,
                idx < featureRows.length - 1 && [styles.tableRowBorder, theme?.isLight && { borderBottomColor: theme.borderTint }],
              ]}
            >
              <View style={styles.featLeft}>
                <View
                  style={[
                    styles.featIconBox,
                    {
                      backgroundColor: theme?.isLight ? theme.surfaceTint2 : (row.color + '20'),
                      borderColor: theme?.isLight ? theme.borderTint : (row.color + '55'),
                    },
                  ]}
                >
                  <Ionicons name={row.icon} size={16} color={theme?.isLight ? theme.accentStrong : row.color} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.featTitle, theme?.isLight && { color: theme.textPrimary }]}>{row.title}</Text>
                  <Text style={[styles.featDesc, theme?.isLight && { color: theme.textSecondary }]}>{row.desc}</Text>
                </View>
              </View>

              <View style={styles.compareBadgesRow}>
                <View style={[styles.freeBadgeBox, theme?.isLight && { backgroundColor: theme.surfaceTint2, borderColor: theme.borderTint }]}>
                  <Text style={[styles.freeBadgeLabel, theme?.isLight && { color: theme.textSecondary }]}>FREE</Text>
                  <Text style={[styles.featFreeVal, theme?.isLight && { color: theme.textPrimary }]}>{row.free}</Text>
                </View>

                <LinearGradient
                  colors={theme?.isLight ? [theme.surfaceTint2, theme.surfaceTint3] : ['rgba(168, 85, 247, 0.26)', 'rgba(52, 211, 153, 0.22)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={[styles.featProPill, theme?.isLight && { borderColor: theme.accent }]}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <Ionicons name="checkmark-circle" size={12} color={theme?.isLight ? theme.successStrong : '#34d399'} />
                    <Text style={[styles.proBadgeLabel, theme?.isLight && { color: theme.accentStrong }]}>PRO</Text>
                  </View>
                  <Text style={[styles.featProVal, theme?.isLight && { color: theme.textPrimary }]}>{row.pro}</Text>
                </LinearGradient>
              </View>
            </View>
          ))}

          <TouchableOpacity
            style={[styles.weeklyPreviewCta, theme?.isLight && { backgroundColor: theme.surfaceTint2, borderColor: theme.borderTint }]}
            onPress={() => setWeeklyPreviewVisible(true)}
            activeOpacity={0.85}
          >
            <Ionicons name="mail-open-outline" size={16} color={theme?.isLight ? theme.accentStrong : '#c4b5fd'} />
            <Text style={[styles.weeklyPreviewCtaText, theme?.isLight && { color: theme.accentStrong }]}>{t('weeklyPreviewBtn')}</Text>
          </TouchableOpacity>
        </View>

        <Text style={[styles.billingNote, theme?.isLight && { color: theme.textSecondary }]}>{t('proBillingNote')}</Text>
      </ScrollView>

      {/* Weekly Progress Digest Modal */}
      <Modal
        visible={weeklyPreviewVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setWeeklyPreviewVisible(false)}
      >
        <View style={[styles.previewBackdrop, theme?.isLight && { backgroundColor: 'rgba(15, 23, 42, 0.45)' }]}>
          <View style={[styles.previewSheet, theme?.isLight && { backgroundColor: theme.modalSurface, borderColor: theme.borderStrong }]}>
            <View style={styles.previewHeaderRow}>
              <LinguaMascot variant="hero" size={54} proAura={isPro} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.previewTitle, theme?.isLight && { color: theme.textPrimary }]}>{t('weeklyPreviewTitle')}</Text>
                <Text style={[styles.previewSub, theme?.isLight && { color: theme.textSecondary }]}>
                  {t('weeklyPreviewSub').replace(
                    '{email}',
                    user?.email || 'learner@lingua.app'
                  )}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setWeeklyPreviewVisible(false)}>
                <Ionicons name="close" size={22} color="#94a3b8" />
              </TouchableOpacity>
            </View>

            <LinearGradient
              colors={['rgba(56, 189, 248, 0.14)', 'rgba(139, 92, 246, 0.16)']}
              style={styles.emailDigestCard}
            >
              <View style={styles.digestStatsRow}>
                <View style={styles.digestStatBox}>
                  <Text style={styles.digestStatVal}>{knownWords || 0}</Text>
                  <Text style={styles.digestStatLbl}>{t('weeklyPreviewWords')}</Text>
                </View>
                <View style={styles.digestStatBox}>
                  <Text style={[styles.digestStatVal, { color: '#fbbf24' }]}>
                    {streak || 0} {t('daysUnit')}
                  </Text>
                  <Text style={styles.digestStatLbl}>{t('weeklyPreviewStreak')}</Text>
                </View>
                <View style={styles.digestStatBox}>
                  <Text style={[styles.digestStatVal, { color: '#34d399' }]}>
                    {(favorites?.length || 0) + (masteredWords?.length || 0)}
                  </Text>
                  <Text style={styles.digestStatLbl}>{t('weeklyPreviewSaved')}</Text>
                </View>
              </View>

              {isPro && (
                <View style={styles.weeklySwitchModalRow}>
                  <Text style={styles.weeklySwitchModalText}>{t('weeklyReportTitle')}</Text>
                  <Switch
                    value={Boolean(user?.weeklyReportEnabled)}
                    onValueChange={(nextVal) => toggleWeeklyReport(nextVal)}
                    trackColor={{ false: '#334155', true: '#10b981' }}
                    thumbColor="#ffffff"
                  />
                </View>
              )}
            </LinearGradient>

            <TouchableOpacity
              style={styles.previewCloseBtn}
              onPress={() => setWeeklyPreviewVisible(false)}
              activeOpacity={0.85}
            >
              <Text style={styles.previewCloseBtnText}>{t('weeklyPreviewClose')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <ModernAlertModal
        visible={alertState.visible}
        title={alertState.title}
        message={alertState.message}
        icon={alertState.icon}
        iconColor={alertState.iconColor}
        confirmText="Awesome"
        onConfirm={() => setAlertState((s) => ({ ...s, visible: false }))}
      />
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#040817',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: '#ffffff',
  },
  scrollContent: {
    paddingHorizontal: 18,
  },
  heroSection: {
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 18,
  },
  emblemStage: {
    width: 152,
    height: 152,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  rotatingHaloWrap: {
    position: 'absolute',
    width: 150,
    height: 150,
    borderRadius: 75,
    padding: 3,
    opacity: 0.9,
  },
  rotatingHalo: {
    flex: 1,
    borderRadius: 75,
  },
  heroTitle: {
    fontSize: 25,
    fontWeight: '900',
    color: '#ffffff',
    textAlign: 'center',
    letterSpacing: -0.5,
  },
  heroAccent: {
    color: '#34d399',
  },
  heroSub: {
    fontSize: 13,
    color: '#cbd5e1',
    textAlign: 'center',
    lineHeight: 19,
    marginTop: 8,
    paddingHorizontal: 8,
  },
  plansWrap: {
    marginBottom: 20,
  },
  plansRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 14,
  },
  planCard: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1.5,
    borderColor: 'rgba(148, 163, 184, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 104,
  },
  planCardSelected: {
    borderColor: '#34d399',
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
  },
  saveBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    marginBottom: 6,
  },
  saveBadgeText: {
    fontSize: 9.5,
    fontWeight: '900',
    color: '#ffffff',
    letterSpacing: 0.5,
  },
  planName: {
    fontSize: 14,
    fontWeight: '800',
    color: '#e2e8f0',
  },
  planPrice: {
    fontSize: 17,
    fontWeight: '900',
    color: '#ffffff',
    marginTop: 4,
  },
  ctaWrap: {
    borderRadius: 16,
    overflow: 'hidden',
  },
  ctaButton3D: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 15,
    borderRadius: 16,
  },
  ctaText: {
    fontSize: 15,
    fontWeight: '900',
    color: '#1e1b4b',
  },
  activeProCard: {
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(168, 85, 247, 0.45)',
    marginBottom: 20,
    gap: 12,
  },
  activeHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  activeIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(52, 211, 153, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: '#ffffff',
  },
  activeSub: {
    fontSize: 12,
    color: '#cbd5e1',
    marginTop: 2,
    lineHeight: 17,
  },
  expiryText: {
    fontSize: 11,
    color: '#34d399',
    fontWeight: '700',
    marginTop: 4,
  },
  freezeInfoBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.25)',
  },
  weeklySwitchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.28)',
  },
  freezeInfoText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#bae6fd',
  },
  applyAuroraBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#34d399',
    paddingVertical: 12,
    borderRadius: 12,
  },
  applyAuroraText: {
    fontSize: 13,
    fontWeight: '900',
    color: '#050811',
  },
  cancelTestBtn: {
    alignItems: 'center',
    paddingVertical: 6,
  },
  cancelTestText: {
    fontSize: 11.5,
    color: '#94a3b8',
    textDecorationLine: 'underline',
  },
  tableCard: {
    backgroundColor: 'rgba(15, 23, 42, 0.84)',
    borderRadius: 22,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.22)',
    marginBottom: 16,
  },
  tableHeading: {
    fontSize: 16,
    fontWeight: '900',
    color: '#ffffff',
  },
  tableSubHeading: {
    fontSize: 12,
    color: '#94a3b8',
    marginTop: 2,
    marginBottom: 12,
  },
  tableColHeaders: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
  },
  colHeaderFeature: {
    flex: 1,
    fontSize: 10,
    fontWeight: '800',
    color: '#64748b',
    letterSpacing: 0.7,
  },
  colHeaderFree: {
    width: 84,
    textAlign: 'center',
    fontSize: 10,
    fontWeight: '800',
    color: '#94a3b8',
  },
  colHeaderPro: {
    width: 98,
    textAlign: 'center',
    fontSize: 10,
    fontWeight: '900',
    color: '#34d399',
  },
  tableRow: {
    paddingVertical: 13,
    gap: 10,
  },
  tableRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.07)',
  },
  featLeft: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  featIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  featTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#ffffff',
  },
  featDesc: {
    fontSize: 11.5,
    color: '#94a3b8',
    lineHeight: 16,
    marginTop: 2,
  },
  compareBadgesRow: {
    flexDirection: 'row',
    gap: 10,
    paddingLeft: 44,
  },
  freeBadgeBox: {
    flex: 1,
    backgroundColor: 'rgba(30, 41, 59, 0.7)',
    borderRadius: 10,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.18)',
  },
  freeBadgeLabel: {
    fontSize: 9,
    fontWeight: '800',
    color: '#64748b',
    letterSpacing: 0.6,
  },
  featFreeVal: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#94a3b8',
    marginTop: 2,
  },
  featProPill: {
    flex: 1.15,
    borderRadius: 10,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.45)',
  },
  proBadgeLabel: {
    fontSize: 9,
    fontWeight: '900',
    color: '#34d399',
    letterSpacing: 0.6,
  },
  featProVal: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#ffffff',
    marginTop: 2,
  },
  weeklyPreviewCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    marginTop: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(139, 92, 246, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.35)',
  },
  weeklyPreviewCtaText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#ddd6fe',
  },
  billingNote: {
    fontSize: 11,
    color: '#64748b',
    textAlign: 'center',
    lineHeight: 16,
  },
  previewBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
  },
  previewSheet: {
    width: '100%',
    backgroundColor: '#0f172a',
    borderRadius: 24,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.35)',
  },
  previewHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  previewTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#ffffff',
  },
  previewSub: {
    fontSize: 11.5,
    color: '#94a3b8',
    marginTop: 2,
  },
  emailDigestCard: {
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.22)',
    marginBottom: 14,
  },
  digestStatsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  digestStatBox: {
    alignItems: 'center',
  },
  digestStatVal: {
    fontSize: 18,
    fontWeight: '900',
    color: '#38bdf8',
  },
  digestStatLbl: {
    fontSize: 10.5,
    color: '#cbd5e1',
    marginTop: 2,
  },
  weeklySwitchModalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
  },
  weeklySwitchModalText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#e2e8f0',
  },
  previewCloseBtn: {
    backgroundColor: '#38bdf8',
    paddingVertical: 11,
    borderRadius: 12,
    alignItems: 'center',
  },
  previewCloseBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#050811',
  },
});
