// App.js - Main Application Entry Point
import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet, TouchableOpacity, Text, Platform, BackHandler, Animated, Easing } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import SiteShell from './src/web/SiteShell';
import { useIsDesktop } from './src/hooks/useWebLayout';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { AuthProvider, useAuth } from './src/context/AuthContext';
import { LanguageProvider, useLanguage } from './src/context/LanguageContext';
import { ThemeProvider, useTheme } from './src/context/ThemeContext';
import { BaseNavigation, NavigationProvider, useNav } from './src/context/NavigationContext';
import SplashLoader from './src/components/SplashLoader';
import SpotlightTour from './src/components/SpotlightTour';
import StreakCelebrationModal from './src/components/StreakCelebrationModal';
import ModernAlertModal from './src/components/ModernAlertModal';
import Storage from './src/services/storage';
import { verifyAccountLink } from './src/services/accountApi';
import { showDialog } from './web/lib/dialog';
import { clearMailLink, peekMailLink } from './web/lib/mailLink';
import AdService from './src/services/adService';
import TelemetryService from './src/services/telemetryService';
import { setActiveChatNavigationState } from './src/services/notifications';
import { probeNetworkSpeed, useNetworkQuality } from './src/services/networkQuality';

import AuthScreen from './src/screens/AuthScreen';
import OnboardingScreen from './src/screens/OnboardingScreen';
import ProScreen from './src/screens/ProScreen';
import DashboardScreen from './src/screens/DashboardScreen';
import ProfileScreen from './src/screens/ProfileScreen';
import OtherProfileScreen from './src/screens/OtherProfileScreen';
import WordListScreen from './src/screens/WordListScreen';
import WordQuizScreen from './src/screens/WordQuizScreen';
import WordMatchScreen from './src/screens/WordMatchScreen';
import MentorScreen from './src/screens/MentorScreen';
import DirectMessageScreen from './src/screens/DirectMessageScreen';
import SohbetlerScreen from './src/screens/SohbetlerScreen';
import MockInterviewScreen from './src/screens/MockInterviewScreen';
import VideoCallScreen from './src/screens/VideoCallScreen';
import ProgressScreen from './src/screens/ProgressScreen';
import DailyReviewScreen from './src/screens/DailyReviewScreen';

const TAB_ACCENTS = {
  Dashboard: '#38bdf8',
  WordList: '#34d399',
  Sohbetler: '#a78bfa',
  DirectMessage: '#a78bfa',
  VideoCall: '#f472b6',
  Progress: '#22d3ee',
  DailyReview: '#34d399',
  Mentor: '#f472b6',
  Chat: '#f472b6',
  Profile: '#22d3ee',
  WordQuiz: '#38bdf8',
  WordMatch: '#22d3ee',
  Pro: '#a78bfa',
};

function MainNavigator() {
  const { user, loading, isPro, dismissAdminWarning, verifyProfileEmail } = useAuth();
  const { currentScreen, baseScreen, baseParams, navigate, goBack, screenParams, setTabTourDone } = useNav();
  const { isSlow } = useNetworkQuality();
  const isDesktop = useIsDesktop(); // [web] navigation bar and wide pages from 900px

  // Crash reporting + D1 return analytics + Ionicons preload + launch network speed probe
  const umpRequestedRef = useRef(false);
  useEffect(() => {
    Ionicons.loadFont?.().catch(() => { });
    probeNetworkSpeed().catch(() => { });
    TelemetryService.init();
    TelemetryService.checkAndTrackD1Return().catch(() => { });
  }, []);

  // [web] Links from e-mails. New accounts continue in AuthScreen; address changes are confirmed here.
  useEffect(() => {
    if (loading) return;
    const link = peekMailLink('account');
    if (link) {
      clearMailLink();
      showDialog(t('verifyEmailTitle'), t('signupLinkDesc'), [
        { text: t('cancelBtn'), style: 'cancel' },
        {
          text: t('signupLinkBtn'),
          onPress: async () => {
            const res = await verifyAccountLink(link);
            const ended = res.success && user && (await verifyProfileEmail('')).sessionEnded;
            showDialog(t('verifyEmailTitle'), !res.success ? res.message : t(ended ? 'signupSignInAgain' : 'emailVerifiedSuccessMsg'));
          },
        },
      ]);
    } else if (user && peekMailLink('signup')) {
      clearMailLink();
      showDialog(t('verifyEmailTitle'), t('signupLoggedInMsg'));
    }
  }, [loading, user?.username]);

  useEffect(() => {
    if (umpRequestedRef.current || isPro) return;
    umpRequestedRef.current = true;
    AdService.requestConsent().catch(() => { });
  }, [isPro]);
  const { t } = useLanguage();
  const { getPageTheme } = useTheme();
  const insets = useSafeAreaInsets();
  const [onboardingChecked, setOnboardingChecked] = useState(false);
  const [onboardingDone, setOnboardingDone] = useState(false);
  const [splashPhase, setSplashPhase] = useState('initial'); // 'initial' | 'none' | 'postOnboarding'
  const [splashRunId, setSplashRunId] = useState(1);
  const [spotlightVisible, setSpotlightVisible] = useState(false);
  const [tabLayouts, setTabLayouts] = useState([]);
  const rootViewRef = useRef(null);
  const tabItemRefs = useRef([null, null, null, null, null]);

  useEffect(() => {
    let active = true;
    Storage.get(Storage.KEYS.ONBOARDING_DONE, null)
      .then(async (done) => {
        if (!active) return;
        if (done === true) {
          setOnboardingDone(true);
        } else {
          const savedUser = await Storage.get(Storage.KEYS.USER, null);
          const hasExistingUser = Boolean(savedUser && savedUser.username);
          if (hasExistingUser) {
            await Storage.set(Storage.KEYS.ONBOARDING_DONE, true);
            if (active) setOnboardingDone(true);
          } else if (active) {
            setOnboardingDone(false);
          }
        }
      })
      .catch(() => {
        if (active) setOnboardingDone(false);
      })
      .finally(() => {
        if (active) setOnboardingChecked(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleOnboardingComplete = async () => {
    await Storage.set(Storage.KEYS.ONBOARDING_DONE, true);
    TelemetryService.trackEvent(TelemetryService.EVENTS.ONBOARDING_COMPLETE).catch(() => { });
    setOnboardingDone(true);
    setSplashRunId((id) => id + 1);
    setSplashPhase('postOnboarding');
  };

  const fadeAnim = useRef(new Animated.Value(1)).current;
  const slideAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const prevScreenRef = useRef(currentScreen);
  const wasLoggedInRef = useRef(Boolean(user));

  useEffect(() => {
    if (!user) {
      wasLoggedInRef.current = false;
      prevScreenRef.current = currentScreen;
      fadeAnim.setValue(1);
      slideAnim.setValue(0);
      scaleAnim.setValue(1);
      return;
    }

    if (!wasLoggedInRef.current) {
      wasLoggedInRef.current = true;
      prevScreenRef.current = currentScreen;
      fadeAnim.setValue(1);
      slideAnim.setValue(0);
      scaleAnim.setValue(1);
      return;
    }

    if (prevScreenRef.current === currentScreen) {
      return;
    }
    prevScreenRef.current = currentScreen;

    fadeAnim.setValue(0.85);
    slideAnim.setValue(10);
    scaleAnim.setValue(0.985);
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 190,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(slideAnim, {
        toValue: 0,
        damping: 22,
        stiffness: 260,
        mass: 0.75,
        useNativeDriver: true,
      }),
      Animated.spring(scaleAnim, {
        toValue: 1,
        damping: 22,
        stiffness: 260,
        mass: 0.75,
        useNativeDriver: true,
      }),
    ]).start();
  }, [currentScreen, user]);

  useEffect(() => {
    setActiveChatNavigationState(currentScreen, screenParams?.partner || null);
  }, [currentScreen, screenParams?.partner]);

  const measureSpotlightTabs = () => {
    const rootNode = rootViewRef.current;
    if (!rootNode || typeof rootNode.measureInWindow !== 'function') return;
    rootNode.measureInWindow((rx, ry) => {
      Promise.all(
        tabItemRefs.current.map(
          (ref) =>
            new Promise((resolve) => {
              if (!ref || typeof ref.measureInWindow !== 'function') {
                resolve(null);
                return;
              }
              ref.measureInWindow((x, y, width, height) => {
                resolve({ x: x - rx, y: y - ry, width, height });
              });
            })
        )
      )
        .then((coords) => {
          if (coords.some(Boolean)) setTabLayouts(coords);
        })
        .catch(() => { });
    });
  };

  useEffect(() => {
    if (!user || splashPhase !== 'none' || currentScreen !== 'Dashboard') return;
    let active = true;
    Storage.get('@lingua_spotlight_tour_done_v1', false)
      .then((done) => {
        if (!active) return;
        if (done) {
          setTabTourDone?.(true);
          return;
        }
        setTimeout(() => {
          if (!active) return;
          measureSpotlightTabs();
          setSpotlightVisible(true);
        }, 320);
      })
      .catch(() => { });
    return () => {
      active = false;
    };
  }, [Boolean(user), splashPhase, currentScreen]);

  // Android donanım geri tuşu yönetimi: Direkt kapanmak yerine önceki ekrana veya Dashboard'a döner
  useEffect(() => {
    const onBackPress = () => {
      if (currentScreen !== 'Dashboard') {
        goBack();
        return true; // Android'in uygulamayı kapatmasını engelle
      }
      return false; // Dashboard'dayken normal çıkışa izin ver
    };

    const backHandler = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => backHandler.remove();
  }, [currentScreen, goBack]);

  // Tam ekran olan sayfalar (alt menü gizlenir)
  const hideBottomBar = ['MockInterview', 'OtherProfile', 'DirectMessage', 'Mentor', 'Chat', 'Pro'].includes(currentScreen);

  // "Sohbetler" sekmesi aktif sayılan ekranlar
  const isSohbetler = currentScreen === 'Sohbetler' || currentScreen === 'DirectMessage';
  const isImprovement = ['WordList', 'WordQuiz', 'WordMatch'].includes(currentScreen);
  const isScenarios = currentScreen === 'VideoCall' || currentScreen === 'Mentor';
  const isProgress = currentScreen === 'Progress';
  const dashAccent = getPageTheme('Dashboard')?.accent || TAB_ACCENTS.Dashboard;
  const wordsAccent = getPageTheme('WordList')?.accent || TAB_ACCENTS.WordList;
  const chatsAccent = getPageTheme('Sohbetler')?.accent || TAB_ACCENTS.Sohbetler;
  const scenariosAccent = getPageTheme('VideoCall')?.accent || TAB_ACCENTS.VideoCall;
  const progressAccent = getPageTheme('Progress')?.accent || TAB_ACCENTS.Progress;
  const activeTheme = getPageTheme(currentScreen);
  const isLightScreen = Boolean(activeTheme?.isLight);
  const activeAccent = activeTheme?.accent || TAB_ACCENTS[currentScreen] || '#38bdf8';

  // Ekran yönlendirici: Pro ekranı açıldığında alttaki aktif ekran (Senaryo/Sohbet vb.) unmount edilmeden korunur
  const renderScreenByName = (targetScreen) => {
    switch (targetScreen) {
      case 'Profile':
        return <ProfileScreen />;
      case 'OtherProfile':
        return <OtherProfileScreen />;
      case 'WordList':
        return <WordListScreen />;
      case 'WordQuiz':
        return <WordListScreen initialSegment="quiz" />;
      case 'WordMatch':
        return <WordListScreen initialSegment="match" />;
      case 'Mentor':
        return <MentorScreen />;
      case 'DirectMessage':
        return isDesktop ? <SohbetlerScreen /> : <DirectMessageScreen />;
      case 'Sohbetler':
        return <SohbetlerScreen />;
      case 'Chat':
        return baseParams?.partner === 'English_Mentor' || !baseParams?.partner ? (
          <MentorScreen />
        ) : (
          <DirectMessageScreen />
        );
      case 'MockInterview':
        return <MockInterviewScreen key={baseParams?.mode || ''} />;
      case 'VideoCall':
        return <VideoCallScreen key={baseParams?.scenarioId || baseParams?.customScenarioObj?.id || ''} />;
      case 'Progress':
        return <ProgressScreen />;
      case 'DailyReview':
        return <DailyReviewScreen />;
      case 'Pro':
        return <ProScreen />;
      case 'Dashboard':
      default:
        return <DashboardScreen />;
    }
  };

  return (
    <View ref={rootViewRef} collapsable={false} style={[styles.rootContainer, isLightScreen && { backgroundColor: activeTheme?.bg?.[0] || '#f8fafc' }]}>
      {loading || !onboardingChecked ? (
        <StatusBar style="light" />
      ) : !user ? (
        <View style={styles.screenContainer}>
          <StatusBar style="light" />
          {!onboardingDone && !peekMailLink('signup') ? (
            <OnboardingScreen onComplete={handleOnboardingComplete} />
          ) : (
            <AuthScreen />
          )}
        </View>
      ) : isDesktop ? (
        <SiteShell fixed={['Sohbetler', 'DirectMessage', 'Mentor', 'Chat'].includes(currentScreen) || (currentScreen === 'MockInterview' && Boolean(screenParams?.mode)) || (currentScreen === 'VideoCall' && Boolean(screenParams?.scenarioId || screenParams?.customScenarioObj) && screenParams?.scenarioId !== 'yeni')}>
          {/* Pro keeps the page it was opened from mounted, so a running practice is not lost. */}
          {(currentScreen !== 'Pro' || baseScreen !== 'Dashboard') && (
            <div hidden={currentScreen === 'Pro'} className="page-body"><BaseNavigation>{renderScreenByName(baseScreen)}</BaseNavigation></div>
          )}
          {currentScreen === 'Pro' && <ProScreen />}
        </SiteShell>
      ) : (
        <SafeAreaView style={[styles.safeContainer, isLightScreen && { backgroundColor: activeTheme?.bg?.[0] || '#f8fafc' }]} edges={['top', 'left', 'right']}>
          <StatusBar
            style={isLightScreen ? 'dark' : 'light'}
            backgroundColor={isLightScreen ? (activeTheme?.header?.[0] || '#ffffff') : '#050811'}
          />

          {/* Ekran Yönlendirici (Revolut Spring Geçişi) */}
          <Animated.View
            style={[
              styles.screenContainer,
              {
                opacity: fadeAnim,
                transform: [{ translateY: slideAnim }, { scale: scaleAnim }],
              },
            ]}
          >
            <BaseNavigation>{renderScreenByName(baseScreen || 'Dashboard')}</BaseNavigation>
          </Animated.View>

          {currentScreen === 'Pro' && (
            <View
              style={[
                StyleSheet.absoluteFill,
                {
                  zIndex: 999,
                  elevation: 999,
                  backgroundColor: isLightScreen ? (activeTheme?.bg?.[0] || '#f8fafc') : '#040817',
                },
              ]}
            >
              <ProScreen />
            </View>
          )}

          {/* Alt Tab Bar */}
          {!hideBottomBar && (
            <View style={[
              styles.bottomTabBar,
              {
                paddingBottom: Math.max(insets.bottom, Platform.OS === 'ios' ? 24 : 28) + 6,
                borderTopColor: activeTheme?.borderTint || activeTheme?.border || 'rgba(96, 165, 250, 0.14)',
                backgroundColor: isLightScreen ? (activeTheme?.background || '#ffffff') : '#060a14',
              },
            ]}>
              {/* Community */}
              <View ref={(el) => { tabItemRefs.current[0] = el; }} collapsable={false} style={styles.tabItem}>
              <TouchableOpacity
                style={{ alignItems: 'center', justifyContent: 'center', width: '100%' }}
                onPress={() => navigate('Dashboard')}
                activeOpacity={0.7}
              >
                <View style={[styles.tabIconPill, currentScreen === 'Dashboard' && { backgroundColor: activeTheme?.surfaceTint3 || activeTheme?.accentSoft }]}>
                  <Ionicons
                    name={currentScreen === 'Dashboard' ? 'people' : 'people-outline'}
                    size={20}
                    color={currentScreen === 'Dashboard' ? (activeTheme?.accentStrong || dashAccent) : (activeTheme?.textSecondary || '#cbd5e1')}
                  />
                </View>
                <Text style={[
                  styles.tabLabel,
                  { color: activeTheme?.textSecondary || '#cbd5e1' },
                  currentScreen === 'Dashboard' && [styles.tabLabelActive, { color: activeTheme?.accentStrong || dashAccent }],
                ]}>
                  {t('panel')}
                </Text>
              </TouchableOpacity>
              </View>

              {/* Improvement */}
              <View ref={(el) => { tabItemRefs.current[1] = el; }} collapsable={false} style={styles.tabItem}>
              <TouchableOpacity
                style={{ alignItems: 'center', justifyContent: 'center', width: '100%' }}
                onPress={() => navigate('WordList')}
                activeOpacity={0.7}
              >
                <View style={[styles.tabIconPill, isImprovement && { backgroundColor: activeTheme?.surfaceTint3 || activeTheme?.accentSoft }]}>
                  <Ionicons
                    name={isImprovement ? 'book' : 'book-outline'}
                    size={20}
                    color={isImprovement ? (activeTheme?.accentStrong || wordsAccent) : (activeTheme?.textSecondary || '#cbd5e1')}
                  />
                </View>
                <Text style={[
                  styles.tabLabel,
                  { color: activeTheme?.textSecondary || '#cbd5e1' },
                  isImprovement && [styles.tabLabelActive, { color: activeTheme?.accentStrong || wordsAccent }],
                ]}>
                  {t('tabWords')}
                </Text>
              </TouchableOpacity>
              </View>

              {/* Chats */}
              <View ref={(el) => { tabItemRefs.current[2] = el; }} collapsable={false} style={styles.tabItem}>
              <TouchableOpacity
                style={{ alignItems: 'center', justifyContent: 'center', width: '100%' }}
                onPress={() => navigate('Sohbetler')}
                activeOpacity={0.7}
              >
                <View style={[styles.tabIconPill, isSohbetler && { backgroundColor: activeTheme?.surfaceTint3 || activeTheme?.accentSoft }]}>
                  <Ionicons
                    name={isSohbetler ? 'chatbubbles' : 'chatbubbles-outline'}
                    size={20}
                    color={isSohbetler ? (activeTheme?.accentStrong || chatsAccent) : (activeTheme?.textSecondary || '#cbd5e1')}
                  />
                </View>
                <Text style={[
                  styles.tabLabel,
                  { color: activeTheme?.textSecondary || '#cbd5e1' },
                  isSohbetler && [styles.tabLabelActive, { color: activeTheme?.accentStrong || chatsAccent }],
                ]}>
                  {t('tabChats')}
                </Text>
              </TouchableOpacity>
              </View>

              {/* Practice */}
              <View ref={(el) => { tabItemRefs.current[3] = el; }} collapsable={false} style={styles.tabItem}>
              <TouchableOpacity
                style={{ alignItems: 'center', justifyContent: 'center', width: '100%' }}
                onPress={() => navigate('VideoCall')}
                activeOpacity={0.7}
              >
                <View style={[styles.tabIconPill, isScenarios && { backgroundColor: activeTheme?.surfaceTint3 || activeTheme?.accentSoft }]}>
                  <Ionicons
                    name={isScenarios ? 'layers' : 'layers-outline'}
                    size={20}
                    color={isScenarios ? (activeTheme?.accentStrong || scenariosAccent) : (activeTheme?.textSecondary || '#cbd5e1')}
                  />
                </View>
                <Text style={[
                  styles.tabLabel,
                  { color: activeTheme?.textSecondary || '#cbd5e1' },
                  isScenarios && [styles.tabLabelActive, { color: activeTheme?.accentStrong || scenariosAccent }],
                ]}>
                  {t('tabScenarios')}
                </Text>
              </TouchableOpacity>
              </View>

              {/* Progress (Pro Visual Analytics) */}
              <View ref={(el) => { tabItemRefs.current[4] = el; }} collapsable={false} style={styles.tabItem}>
              <TouchableOpacity
                style={{ alignItems: 'center', justifyContent: 'center', width: '100%' }}
                onPress={() => navigate('Progress')}
                activeOpacity={0.7}
              >
                <View style={[styles.tabIconPill, isProgress && { backgroundColor: activeTheme?.surfaceTint3 || activeTheme?.accentSoft }]}>
                  <Ionicons
                    name={isProgress ? 'stats-chart' : 'stats-chart-outline'}
                    size={20}
                    color={isProgress ? (activeTheme?.accentStrong || progressAccent) : (activeTheme?.textSecondary || '#cbd5e1')}
                  />
                </View>
                <Text style={[
                  styles.tabLabel,
                  { color: activeTheme?.textSecondary || '#cbd5e1' },
                  isProgress && [styles.tabLabelActive, { color: activeTheme?.accentStrong || progressAccent }],
                ]}>
                  {t('progressTitle')}
                </Text>
              </TouchableOpacity>
              </View>
            </View>
          )}
        </SafeAreaView>
      )}
      {Boolean(user) && <StreakCelebrationModal />}
      <ModernAlertModal
        visible={Boolean(user?.adminWarning && !user.adminWarning.acknowledged && user.adminWarning.message)}
        title={user?.adminWarning?.title || 'Lingua Moderasyon Uyarısı'}
        message={user?.adminWarning?.message || ''}
        icon="warning-outline"
        iconColor="#f59e0b"
        confirmText="Anladım"
        onConfirm={() => {
          dismissAdminWarning?.();
        }}
      />
      <SpotlightTour
        visible={Boolean(user) && !isDesktop && spotlightVisible && !hideBottomBar}
        tabLayouts={tabLayouts}
        topInset={insets.top}
        bottomInset={Math.max(insets.bottom, Platform.OS === 'ios' ? 24 : 28) + 6}
        onFinish={() => {
          setSpotlightVisible(false);
          setTabTourDone?.(true);
          Storage.set('@lingua_spotlight_tour_done_v1', true).catch(() => { });
        }}
      />
      {splashPhase !== 'none' && (
        <SplashLoader
          key={`splash_${splashRunId}`}
          ready={
            splashPhase === 'postOnboarding'
              ? true
              : isSlow
                ? onboardingChecked
                : (!loading && onboardingChecked)
          }
          durationMs={splashPhase === 'postOnboarding' ? 600 : 750}
          onFinish={() => setSplashPhase('none')}
        />
      )}
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <LanguageProvider>
          <ThemeProvider>
            <NavigationProvider>
              <MainNavigator />
            </NavigationProvider>
          </ThemeProvider>
        </LanguageProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  rootContainer: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#050811',
  },
  safeContainer: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#050811',
  },
  screenContainer: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#050811',
  },
  loadingContainer: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#050811',
  },
  loadingText: {
    color: '#64748b',
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: 0.3,
  },
  bottomTabBar: {
    flexDirection: 'row',
    backgroundColor: '#090e1c',
    borderTopWidth: 1,
    borderTopColor: 'rgba(96, 165, 250, 0.14)',
    paddingVertical: 8,
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  tabItem: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 2,
    paddingHorizontal: 6,
    flex: 1,
  },
  tabIconPill: {
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabLabel: {
    fontSize: 10,
    color: '#64748b',
    marginTop: 3,
    fontWeight: '500',
    letterSpacing: 0.2,
  },
  tabLabelActive: {
    color: '#38bdf8',
    fontWeight: '700',
  },
});
