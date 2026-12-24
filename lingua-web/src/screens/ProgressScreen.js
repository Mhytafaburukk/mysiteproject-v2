// src/screens/ProgressScreen.js - Luxury Revolut/Apple Stocks Visual Aesthetic + Intuitive CEFR Trajectory + Pro AI Coaching Labs
import React, { useMemo, useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Dimensions,
  Image,
  Modal,
  TextInput,
} from 'react-native';
import Svg, {
  Path,
  Defs,
  LinearGradient as SvgLinearGradient,
  Stop,
  Circle,
  Line,
  Text as SvgText,
} from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useAuth } from '../context/AuthContext';
import { useNav } from '../context/NavigationContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import {
  useAudioRecorder,
  useAudioRecorderState,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
} from 'expo-audio';
import Header from '../components/Header';
import ProBadge from '../components/ProBadge';
import ProAuraBackground from '../components/ProAuraBackground';
import GaussianBlurredText from '../components/GaussianBlurredText';
import PlacementTestModal from '../components/PlacementTestModal';
import LearnedWordsModal from '../components/LearnedWordsModal';
import TappableText from '../components/TappableText';
import WordLookupModal from '../components/WordLookupModal';
import Storage from '../services/storage';
import AIService from '../services/aiService';
import { speakWord, stopSpeech } from '../services/speech';
import { startNativeClock, pingPongEase } from '../utils/smoothClock';
import { computeUnifiedWeakCategories } from '../utils/placementEngine';
import { computeMovingAverageCefr } from '../utils/cefrMovingAvg';
import { SECTION_LABELS_TR, getCategoryLabelTr } from '../config/placementConfig';
import {
  computeAiSkillProfile,
  buildSmoothSvgPaths,
  buildMiniSparkline,
} from '../features/progress/utils/progressMetrics';
import { getDailyPowerPacksByCefr } from '../features/progress/utils/progressDataPools';
import ProgressPage from '../web/pages/ProgressPage';
import { AlertDialog } from '../web/dialogs';
import { useIsDesktop } from '../hooks/useWebLayout';
import ProgressAuditModals from '../features/progress/components/ProgressAuditModals';

export { computeAiSkillProfile };

const { width: SCREEN_WIDTH } = Dimensions.get('window');

export default function ProgressScreen() {
  const {
    user,
    isPro,
    knownWords,
    wrongWords = [],
    wrongWordsCount = 0,
    removeWrongWord,
    streak,
    streakCompletedToday,
    masteredWords,
    updatePlacementCefr,
  } = useAuth();
  const { navigate } = useNav();
  const isDesktop = useIsDesktop();
  const { nativeLang, effectiveUiLang, t } = useLanguage();
  const isTr = effectiveUiLang === 'tr';
  const { getPageTheme } = useTheme();
  const theme = getPageTheme('Progress');
  const isLightTheme = Boolean(theme?.isLight);

  const [selectedWeekIdx, setSelectedWeekIdx] = useState(3);
  const [telemetry, setTelemetry] = useState({
    scenarioMistakes: [],
    userSentences: [],
    quizMistakes: [],
    gapFillMistakes: [],
    completedScenarios: [],
    mentorMessagesCount: 0,
    performanceAdjustment: 0,
    lastPerformanceDelta: 0,
  });

  // Pro Interactive AI Coaching Modals & Report Archive Filter
  const [activeLabModal, setActiveLabModal] = useState(null); // 'remedy' | 'rephrase' | null
  const [dailyEvalDetailModal, setDailyEvalDetailModal] = useState(false);
  const [freePlacementInviteModal, setFreePlacementInviteModal] = useState(false);
  const [drillIdx, setDrillIdx] = useState(0);
  const [drillPicked, setDrillPicked] = useState(null);
  const [customPhraseInput, setCustomPhraseInput] = useState('');
  const [archivePeriod, setArchivePeriod] = useState('recent');
  const [archiveTypeFilter, setArchiveTypeFilter] = useState('all'); // 'recent' | '1m' | '2m'
  const [archiveVisibleCount, setArchiveVisibleCount] = useState(5);
  const [selectedReportDetail, setSelectedReportDetail] = useState(null);
  const [selectedSkillDetail, setSelectedSkillDetail] = useState(null);
  const [lookupState, setLookupState] = useState({ visible: false, word: '', context: '' });
  const [levelAuditModal, setLevelAuditModal] = useState(false);
  const [reportQuizIdx, setReportQuizIdx] = useState(0);
  const [reportQuizPicked, setReportQuizPicked] = useState(null);
  const [shadowingIdx, setShadowingIdx] = useState(null);
  const [shadowingBusyKey, setShadowingBusyKey] = useState(null);
  const [powerTryInput, setPowerTryInput] = useState('');
  const [powerTryFeedback, setPowerTryFeedback] = useState(null);
  const [powerTryBusy, setPowerTryBusy] = useState(false);
  const [powerPackOffset, setPowerPackOffset] = useState(0);
  const [dynamicPowerPack, setDynamicPowerPack] = useState(null);
  const [powerPackBusy, setPowerPackBusy] = useState(false);
  const [seenPowerItems, setSeenPowerItems] = useState([]);
  const [shadowingScoredMap, setShadowingScoredMap] = useState({});
  const [shadowingErrorMap, setShadowingErrorMap] = useState({});
  const [placementModalVisible, setPlacementModalVisible] = useState(false);
  const [levelUpModalVisible, setLevelUpModalVisible] = useState(false);
  const [learnedModalVisible, setLearnedModalVisible] = useState(false);
  const [wrongWordsModalVisible, setWrongWordsModalVisible] = useState(false);
  const [placementState, setPlacementState] = useState({ completed: false });

  // Dynamic Continuously-Updated AI Coaching State (No repetitive clichés)
  const [refreshSeed, setRefreshSeed] = useState(0);
  const [aiDynamicDrills, setAiDynamicDrills] = useState([]);
  const [aiDynamicRephrases, setAiDynamicRephrases] = useState([]);
  const [loadingDynamicAi, setLoadingDynamicAi] = useState(false);
  const [customAiResult, setCustomAiResult] = useState(null);
  const [loadingCustomAi, setLoadingCustomAi] = useState(false);
  const [customAiError, setCustomAiError] = useState(false); // [web]
  const [drillCategory, setDrillCategory] = useState('all'); // 'all' | 'grammar' | 'vocab' | 'speaking'
  const [drillCorrectCount, setDrillCorrectCount] = useState(0);

  const shadowStartMsRef = useRef(0);
  const shadowLoudFramesRef = useRef(0);
  const shadowPeakDbRef = useRef(-160);
  const shadowHasMeteringRef = useRef(false);

  const shadowRecorder = useAudioRecorder({
    ...RecordingPresets.HIGH_QUALITY,
    sampleRate: 16000,
    numberOfChannels: 1,
    bitRate: 24000,
    isMeteringEnabled: true,
  });
  const shadowRecorderState = useAudioRecorderState(shadowRecorder, 120);

  useEffect(() => {
    if (shadowingIdx && typeof shadowRecorderState?.metering === 'number') {
      shadowHasMeteringRef.current = true;
      if (shadowRecorderState.metering > shadowPeakDbRef.current) {
        shadowPeakDbRef.current = shadowRecorderState.metering;
      }
      if (shadowRecorderState.metering > -38) {
        shadowLoudFramesRef.current += 1;
      }
    }
  }, [shadowingIdx, shadowRecorderState?.metering]);

  const handleToggleShadowPractice = async (shadowKey, targetSentence) => {
    if (shadowingBusyKey) return;
    setShadowingErrorMap((prev) => ({ ...prev, [shadowKey]: null }));

    if (shadowingIdx !== shadowKey) {
      try {
        stopSpeech();
        const perm = await requestRecordingPermissionsAsync();
        if (!perm?.granted) {
          setShadowingErrorMap((prev) => ({
            ...prev,
            [shadowKey]: 'Microphone permission is required for voice analysis.',
          }));
          return;
        }
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        await shadowRecorder.prepareToRecordAsync();
        shadowStartMsRef.current = Date.now();
        shadowLoudFramesRef.current = 0;
        shadowPeakDbRef.current = -160;
        shadowHasMeteringRef.current = false;
        shadowRecorder.record();
        setShadowingIdx(shadowKey);
      } catch (_) {
        setShadowingErrorMap((prev) => ({
          ...prev,
          [shadowKey]: 'Could not start microphone.',
        }));
      }
    } else {
      const durationMs = Date.now() - shadowStartMsRef.current;
      setShadowingIdx(null);
      setShadowingBusyKey(shadowKey);
      try {
        await shadowRecorder.stop();
        await new Promise((r) => setTimeout(r, 150));
        const res = await AIService.transcribeAndEvaluatePlacementSpeech({
          audioUri: shadowRecorder.uri,
          durationMs,
          loudFrames: shadowLoudFramesRef.current,
          peakDb: shadowPeakDbRef.current,
          hasMetering: shadowHasMeteringRef.current,
          mode: 'read_aloud',
          targetSentence,
        });
        if (res?.silent) {
          setShadowingErrorMap((prev) => ({
            ...prev,
            [shadowKey]:
              res.detail || 'No speech detected! Please speak the sentence clearly into the mic.',
          }));
        } else {
          setShadowingScoredMap((prev) => ({
            ...prev,
            [shadowKey]: {
              score: res.accentScore,
              transcript: res.transcript,
              feedback: res.feedback,
            },
          }));
        }
      } catch (_) {
        setShadowingErrorMap((prev) => ({
          ...prev,
          [shadowKey]: 'Could not analyze audio. Please speak again.',
        }));
      } finally {
        setShadowingBusyKey(null);
      }
    }
  };

  useEffect(() => {
    Storage.getAiTelemetry(user?.username)
      .then((data) => {
        if (data) setTelemetry(data);
      })
      .catch(() => { });
    Storage.getPlacementTestState(user?.username)
      .then(async (st) => {
        if (st) setPlacementState(st);
        if (!isPro && !st?.completed) {
          const inviteKey = `@app_placement_invite_seen_${String(user?.username || 'default').toLowerCase()}`;
          const seen = await Storage.get(inviteKey, false);
          if (!seen) {
            await Storage.set(inviteKey, true);
            setFreePlacementInviteModal(true);
          }
        }
      })
      .catch(() => { });
  }, [user?.username, isPro]);

  useEffect(() => {
    if (!isPro) return;
    let cancelled = false;
    const todayKey = new Date().toISOString().slice(0, 10);
    const uiLangKey = effectiveUiLang || nativeLang || 'tr';
    const curCefr = placementState?.cefr || 'B1';
    const nextCefr = placementState?.nextCefr || 'B2';
    const cacheKey = `@lingua_daily_power_pack_v3_${curCefr}_${uiLangKey}`;
    Storage.get(cacheKey, null)
      .then(async (cached) => {
        if (cancelled) return;
        if (cached?.date === todayKey && cached?.pack?.idiom) {
          setDynamicPowerPack(cached.pack);
          return;
        }
        setDynamicPowerPack(null);
        const res = await AIService.generateDailyPowerPack({
          currentCefr: curCefr,
          nextCefr,
          nativeLang: uiLangKey,
        });
        if (!cancelled && res?.ok && res?.pack) {
          setDynamicPowerPack(res.pack);
          Storage.set(cacheKey, { date: todayKey, pack: res.pack }).catch(() => { });
        }
      })
      .catch(() => { });
    return () => {
      cancelled = true;
    };
  }, [isPro, effectiveUiLang, nativeLang, placementState?.cefr]);

  const pulseClock = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = startNativeClock(pulseClock, 4000);
    return () => loop.stop();
  }, []);
  const liveDotScale = pingPongEase(pulseClock, { min: 0.9, max: 1.28, freq: 2 });
  const neonOrbTranslateY = pingPongEase(pulseClock, { min: -16, max: 16, freq: 1 });
  const neonOrbScale = pingPongEase(pulseClock, { min: 0.94, max: 1.12, freq: 1 });
  const neonCardGlowOpacity = pingPongEase(pulseClock, { min: 0.45, max: 0.95, freq: 2 });

  const profile = useMemo(() => {
    const rawProfile = computeAiSkillProfile({
      knownWords,
      streak,
      masteredCount: masteredWords?.length || 0,
      performanceAdjustment: telemetry?.performanceAdjustment || 0,
      lastPerformanceDelta: telemetry?.lastPerformanceDelta || 0,
      placementCefr: placementState?.cefr || null,
      skillBaseline: placementState?.skillBaseline || null,
    });
    const sessionScores = (telemetry?.reports || [])
      .slice(-5)
      .map((r) => {
        const parts = [r?.fluencyScore, r?.grammarScore, r?.idiomScore, r?.toneScore]
          .map((n) => Number(n))
          .filter((n) => Number.isFinite(n) && n > 0);
        return parts.length > 0
          ? Math.round(parts.reduce((a, b) => a + b, 0) / parts.length)
          : Number(r?.overallScore || 0);
      })
      .filter((s) => s > 0);
    const ma = computeMovingAverageCefr({
      sessionScores,
      baseCompositeScore: rawProfile.compositeScore,
      placementCefr: placementState?.cefr || null,
      windowSize: 5,
    });
    return {
      ...rawProfile,
      cefr: ma.userCefr,
      nextCefr: ma.nextCefr,
      cefrApproxLabel: ma.userCefrDisplay,
      cefrSampleCount: ma.sampleCount,
    };
  }, [knownWords, streak, masteredWords?.length, telemetry?.performanceAdjustment, telemetry?.lastPerformanceDelta, telemetry?.reports, placementState?.cefr, placementState?.skillBaseline]);

  const weakAnalysis = useMemo(
    () => computeUnifiedWeakCategories({ placementState, telemetry, isPro }),
    [placementState, telemetry, isPro]
  );

  const handleRefreshAiCoaching = async (forceRefresh = true) => {
    const todayKey = new Date().toISOString().slice(0, 10);
    const cacheKey = `@app_daily_coach_${user?.username || 'default'}_${todayKey}_${profile.cefr}`;
    if (!forceRefresh) {
      const cached = await Storage.get(cacheKey, null);
      if (cached && Array.isArray(cached.drills) && cached.drills.length > 0) {
        setAiDynamicDrills(cached.drills);
        if (Array.isArray(cached.rephrases) && cached.rephrases.length > 0) {
          setAiDynamicRephrases(cached.rephrases);
        }
        return;
      }
    }
    setRefreshSeed((prev) => prev + 1);
    setDrillIdx(0);
    setDrillPicked(null);
    setLoadingDynamicAi(true);
    try {
      const res = await AIService.generateDynamicProgressInsights({
        telemetry,
        cefrLevel: profile.cefr,
        nextCefr: profile.nextCefr,
      });
      if (Array.isArray(res?.drills) && res.drills.length > 0) {
        setAiDynamicDrills(res.drills);
      }
      if (Array.isArray(res?.rephrases) && res.rephrases.length > 0) {
        setAiDynamicRephrases(res.rephrases);
      }
      if (res && (res.drills?.length || res.rephrases?.length)) {
        await Storage.set(cacheKey, res);
      }
    } catch (_) {
    } finally {
      setLoadingDynamicAi(false);
    }
  };

  useEffect(() => {
    if (isPro) {
      handleRefreshAiCoaching(false);
    }
  }, [isPro, profile.cefr]);

  const handleAnalyzeCustomSentence = async () => {
    const trimmed = customPhraseInput.trim();
    if (!trimmed || loadingCustomAi) return;
    setLoadingCustomAi(true);
    setCustomAiError(false);
    try {
      const res = await AIService.generateDynamicProgressInsights({
        customSentence: trimmed,
        cefrLevel: profile.cefr,
        nextCefr: profile.nextCefr,
      });
      if (res?.upgradedSentence || res?.idiomaticC1 || res?.casualNative) {
        const upg = res.upgradedSentence || res.idiomaticC1 || res.casualNative || trimmed;
        setCustomAiResult({
          userSaid: trimmed,
          nativeUpgrade: upg,
          keyPoint: res.keyStructure || res.expressionHighlighted || `${profile.nextCefr} Level Structure`,
          why: res.explanation || res.grammarNuance || `Upgraded for ${profile.cefr} → ${profile.nextCefr} fluency.`,
        });
      } else setCustomAiError(true);
    } catch (_) {
      setCustomAiError(true);
    } finally {
      setLoadingCustomAi(false);
    }
  };

  // Real 4-Week CEFR Trajectory Data backed by telemetry.scoreHistory
  const weeklyPoints = useMemo(() => {
    const s = profile.composite;
    const nowMs = Date.now();
    const dayMs = 86400000;
    const history = Array.isArray(telemetry.scoreHistory) ? telemetry.scoreHistory : [];

    const sumDeltaAfter = (daysAgo) => {
      const cutoff = nowMs - daysAgo * dayMs;
      return history.reduce((acc, ev) => {
        const ts = ev?.at ? new Date(ev.at).getTime() : 0;
        return ts >= cutoff ? acc + Number(ev.delta || 0) : acc;
      }, 0);
    };

    const d7 = sumDeltaAfter(7);
    const d14 = sumDeltaAfter(14);
    const d21 = sumDeltaAfter(21);

    const scoreAt = (deltaSinceThen, fallbackOffset) => {
      if (history.length > 0) {
        return Math.max(12, Math.min(98, Math.round(s - deltaSinceThen * 0.45)));
      }
      return Math.max(12, s - fallbackOffset);
    };

    const cefrForScore = (val) =>
      val >= 87 ? 'C1' : val >= 72 ? 'B2' : val >= 54 ? 'B1' : val >= 36 ? 'A2' : 'A1';

    const s1 = scoreAt(d21, 10);
    const s2 = scoreAt(d14, 7);
    const s3 = scoreAt(d7, 3);

    return [
      {
        weekLabel: t('twoMonthsAgoTab'),
        shortLabel: t('wk1Short'),
        score: s1,
        cefr: cefrForScore(s1),
        summary: `${(telemetry.reportArchive || []).length} ${t('totalReportsLabel')}`,
      },
      {
        weekLabel: t('oneMonthAgoTab'),
        shortLabel: t('wk2Short'),
        score: s2,
        cefr: cefrForScore(s2),
        summary: `${knownWords} ${t('knownWordsSmall')}`,
      },
      {
        weekLabel: t('lastWeekLabel'),
        shortLabel: t('lastWkShort'),
        score: s3,
        cefr: cefrForScore(s3),
        summary: history.length > 0 ? `${d7 >= 0 ? `+${d7}` : d7} pts` : '—',
      },
      {
        weekLabel: t('thisWeekTab'),
        shortLabel: t('thisWkShort'),
        score: s,
        cefr: profile.cefr,
        summary: `${knownWords} ${t('knownWordsSmall')} • ${(telemetry.reportArchive || []).length} ${t('totalReportsLabel')}`,
      },
    ];
  }, [profile, telemetry.scoreHistory, telemetry.reportArchive, knownWords, t]);

  const chartWidth = Math.max(260, SCREEN_WIDTH - 68);
  const chartHeight = 186;

  const { linePath, areaPath, coords } = useMemo(
    () => buildSmoothSvgPaths(weeklyPoints, chartWidth, chartHeight),
    [weeklyPoints, chartWidth]
  );

  const activePoint = coords[selectedWeekIdx] || coords[coords.length - 1];

  const skillCards = [
    {
      key: 'speaking',
      title: isTr ? 'Konuşma Akıcılığı' : 'Speaking Fluency',
      subtitle: isTr ? 'Sesli Senaryolar & Akış' : 'Voice Scenarios & Flow',
      score: profile.fluencyScore,
      growth: isTr ? '+8% bu hafta' : '+8% this week',
      color: isLightTheme ? theme.successStrong : '#34d399',
      icon: 'mic-outline',
      spark: [profile.fluencyScore - 14, profile.fluencyScore - 9, profile.fluencyScore - 6, profile.fluencyScore - 2, profile.fluencyScore],
    },
    {
      key: 'grammar',
      title: isTr ? 'Gramer & Cümle Yapısı' : 'Grammar & Structure',
      subtitle: isTr ? 'AI Mentor Cümleleri' : 'AI Mentor Sentences',
      score: profile.grammarScore,
      growth: isTr ? '+6% bu hafta' : '+6% this week',
      color: isLightTheme ? theme.infoStrong : '#38bdf8',
      icon: 'chatbubble-ellipses-outline',
      spark: [profile.grammarScore - 12, profile.grammarScore - 8, profile.grammarScore - 5, profile.grammarScore - 3, profile.grammarScore],
    },
    {
      key: 'pronunciation',
      title: isTr ? 'Telaffuz & Netlik' : 'Accent & Clarity',
      subtitle: isTr ? 'Whisper Ses Analizi' : 'Whisper Voice Analysis',
      score: profile.pronunciationScore,
      growth: isTr ? '+5% bu hafta' : '+5% this week',
      color: isLightTheme ? theme.accentStrong : '#a78bfa',
      icon: 'pulse-outline',
      spark: [profile.pronunciationScore - 10, profile.pronunciationScore - 7, profile.pronunciationScore - 4, profile.pronunciationScore - 1, profile.pronunciationScore],
    },
    {
      key: 'vocab',
      title: isTr ? 'Kelime Gücü' : 'Vocabulary Power',
      subtitle: isTr ? `Quiz & Boşluk (${knownWords}k)` : `Quiz & Gap-Fill (${knownWords}w)`,
      score: profile.vocabScore,
      growth: isTr ? '+12% bu hafta' : '+12% this week',
      color: isLightTheme ? theme.warningStrong : '#fbbf24',
      icon: 'book-outline',
      spark: [profile.vocabScore - 16, profile.vocabScore - 11, profile.vocabScore - 7, profile.vocabScore - 3, profile.vocabScore],
    },
  ];

  // Dynamic Cross-Skill Remedy Drill built from User's real telemetry + level-appropriate pool (profile.cefr -> profile.nextCefr) + live AI
  const personalRemedyQuestions = useMemo(() => {
    const list = [];
    const targetLvl = profile.nextCefr || 'B2';

    telemetry.scenarioMistakes
      .filter((m) => m?.skill !== 'reading' && m?.skill !== 'listening')
      .slice(0, 4)
      .forEach((m) => {
        if (m?.original && m?.corrected && m.original !== m.corrected) {
          const origClean = String(m.original).trim();
          const corrClean = String(m.corrected).trim();
          const isBlankPrompt = /_{2,}/.test(origClean);
          const fallbackDistractors = isBlankPrompt
            ? ['suggestion', 'request', 'information', 'decision', 'support']
            : [
                'Could you help me with this issue, please?',
                'I would appreciate it if you could look into this.',
                'Let me know if you need any further details.',
                'We should consider all options before deciding.',
              ];
          const rawOptions = [
            corrClean,
            ...(m.userAnswer && m.userAnswer !== origClean && m.userAnswer !== corrClean && m.userAnswer !== 'Bilmiyorum'
              ? [String(m.userAnswer).trim()]
              : []),
            ...fallbackDistractors,
          ];
          const uniqueOptions = [];
          for (const opt of rawOptions) {
            if (
              opt &&
              opt.toLowerCase() !== origClean.toLowerCase() &&
              !uniqueOptions.some((u) => u.toLowerCase() === opt.toLowerCase())
            ) {
              uniqueOptions.push(opt);
            }
            if (uniqueOptions.length >= 3) break;
          }
          list.push({
            category: 'speaking',
            grammarRule: `${profile.cefr} → ${targetLvl} Spoken Phrasing`,
            sourceTag: `FROM YOUR SCENARIO: ${(m.scenarioTitle || m.source || 'Roleplay').toUpperCase()}`,
            prompt: isBlankPrompt
              ? `Fill in the blank for natural ${targetLvl} English:\n"${origClean}"`
              : `Which ${targetLvl}-level sentence is the natural correction for:\n"${origClean}"`,
            correct: corrClean,
            options: uniqueOptions.sort(() => 0.5 - Math.random()),
            explanation: m.explanation || `Upgrades your sentence to natural ${targetLvl} fluency.`,
          });
        }
      });

    telemetry.gapFillMistakes.slice(0, 4).forEach((g) => {
      if (g?.word && g?.correctAnswer) {
        const escapedWord = String(g.correctAnswer).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const maskedSentence = g.sentence
          ? (g.sentence.includes('___')
            ? g.sentence
            : g.sentence.replace(new RegExp(`\\b${escapedWord}\\b`, 'gi'), '_____'))
          : '';
        list.push({
          category: 'vocab',
          grammarRule: `${targetLvl} Contextual Vocabulary`,
          sourceTag: 'FROM YOUR GAP-FILL MISTAKES',
          prompt: maskedSentence && maskedSentence.includes('___')
            ? `Fill in the blank:\n"${maskedSentence}"`
            : `Which word fits the ${targetLvl} context for "${g.correctAnswer}"?`,
          correct: g.correctAnswer,
          options: Array.from(
            new Set([g.correctAnswer, g.userAnswer || 'postpone', 'improve', 'retain'])
          )
            .slice(0, 3)
            .sort(() => 0.5 - Math.random()),
          explanation: `You previously picked "${g.userAnswer || 'another word'}". Mastering "${g.correctAnswer}" directly advances your ${targetLvl} vocabulary.`,
        });
      }
    });

    telemetry.quizMistakes.slice(0, 4).forEach((q) => {
      if (q?.word && q?.correctAnswer) {
        list.push({
          category: 'vocab',
          grammarRule: `${targetLvl} Active Word Recall`,
          sourceTag: 'FROM YOUR QUIZ MISTAKES',
          prompt: `Select the accurate meaning for "${q.word}":`,
          correct: q.correctAnswer,
          options: Array.from(
            new Set([q.correctAnswer, q.userAnswer || 'temporary', 'flexible', 'accurate'])
          )
            .slice(0, 3)
            .sort(() => 0.5 - Math.random()),
          explanation: `Reviewing missed quiz words turns passive recognition into active ${targetLvl} recall.`,
        });
      }
    });

    const poolsByCefr = {
      A1: [
        {
          category: 'grammar',
          grammarRule: 'A1 → A2 Past & Present Tense',
          sourceTag: 'A1 → A2 LEVEL DRILL',
          prompt: 'Choose the correct past tense sentence for "Yesterday I go to the market":',
          correct: 'Yesterday I went to the market to buy some fruit.',
          options: [
            'Yesterday I went to the market to buy some fruit.',
            'Yesterday I go to the market for buy fruit.',
            'Yesterday I was go to market.',
          ],
          explanation: 'Use the past simple "went" with past time markers like "yesterday".',
        },
        {
          category: 'speaking',
          grammarRule: 'A1 → A2 Polite Requests',
          sourceTag: 'A1 → A2 SPEAKING DRILL',
          prompt: 'Which is the most natural way to order or ask for help at A2 level?',
          correct: 'Could I have a glass of water, please?',
          options: [
            'Could I have a glass of water, please?',
            'Give me water now please.',
            'I am wanting water.',
          ],
          explanation: '"Could I have..." is polite and natural in everyday situations.',
        },
      ],
      A2: [
        {
          category: 'grammar',
          grammarRule: 'A2 → B1 Present Perfect vs. Past Simple',
          sourceTag: 'A2 → B1 GRAMMAR DRILL',
          prompt: 'Which sentence correctly connects a past action to the present (B1 level)?',
          correct: "I've lived in this city for three years, so I know the area well.",
          options: [
            "I've lived in this city for three years, so I know the area well.",
            'I am living in this city since three years.',
            'I lived here since three years ago.',
          ],
          explanation: 'Use Present Perfect ("have lived") with "for" + duration when the situation continues today.',
        },
        {
          category: 'speaking',
          grammarRule: 'A2 → B1 Connecting Ideas',
          sourceTag: 'A2 → B1 FLUENCY DRILL',
          prompt: 'How can you naturally connect two contrasting ideas at B1 level?',
          correct: 'Although the traffic was heavy, we arrived on time for the meeting.',
          options: [
            'Although the traffic was heavy, we arrived on time for the meeting.',
            'Because traffic was heavy, but we arrived on time.',
            'Traffic heavy, however we arrive.',
          ],
          explanation: 'Using "Although" without "but" in the same sentence is a core B1 milestone.',
        },
      ],
      B1: [
        {
          category: 'grammar',
          grammarRule: 'B1 → B2 Articles & Polite Problem Reporting',
          sourceTag: 'B1 → B2 GRAMMAR DRILL',
          prompt: 'Upgrade "I have observed a insect in my bedroom, fix that please" to natural B2 English:',
          correct: "I noticed an insect in my room—could someone please take care of it?",
          options: [
            "I noticed an insect in my room—could someone please take care of it?",
            'I have observed a insect in my bedroom, fix that please.',
            'There is a insect in bedroom, I want you fix.',
          ],
          explanation: 'Use "an" before vowel sounds ("an insect"), "noticed" instead of overly formal "observed", and "could someone take care of it?".',
        },
        {
          category: 'grammar',
          grammarRule: 'B1 → B2 Second Conditional',
          sourceTag: 'B1 → B2 STRUCTURE DRILL',
          prompt: 'Choose the accurate B2 conditional sentence for an unreal present situation:',
          correct: 'If I had a more flexible schedule, I would travel abroad more often.',
          options: [
            'If I had a more flexible schedule, I would travel abroad more often.',
            'If I will have a flexible schedule, I would travel more.',
            'If I have time, I would traveled more.',
          ],
          explanation: '"If + past simple, would + base verb" expresses hypothetical present situations at B2 level.',
        },
        {
          category: 'vocab',
          grammarRule: 'B1 → B2 Natural Collocations',
          sourceTag: 'B1 → B2 VOCABULARY DRILL',
          prompt: 'Which verb naturally pairs with "a decision" and "progress" at B2 level?',
          correct: 'make a decision / make progress',
          options: [
            'make a decision / make progress',
            'do a decision / do progress',
            'take a progress / do a choice',
          ],
          explanation: 'In English we "make a decision" and "make progress", never "do progress".',
        },
      ],
      B2: [
        {
          category: 'grammar',
          grammarRule: 'B2 → C1 Mixed Conditionals',
          sourceTag: 'B2 → C1 GRAMMAR DRILL',
          prompt: 'Choose the accurate C1 mixed conditional connecting a past choice to a present result:',
          correct: "Had we reserved the rooms earlier, we wouldn't be searching for a hotel now.",
          options: [
            "Had we reserved the rooms earlier, we wouldn't be searching for a hotel now.",
            'If we reserved earlier, we will not searching now.',
            'Did we reserve earlier, we would not search today.',
          ],
          explanation: '"Had we + past participle, we wouldn\'t be + -ing" links a past condition to the present.',
        },
        {
          category: 'speaking',
          grammarRule: 'B2 → C1 Nuanced Disagreement',
          sourceTag: 'B2 → C1 SPEAKING DRILL',
          prompt: 'Which sentence expresses polite C1 disagreement in a discussion?',
          correct: "I see the merit in that approach, though we should also consider the long-term impact.",
          options: [
            "I see the merit in that approach, though we should also consider the long-term impact.",
            'That idea is wrong and we cannot do it.',
            'I am not agree with your point.',
          ],
          explanation: 'Acknowledging merit before introducing a counter-point is a key B2 → C1 transition.',
        },
      ],
      C1: [
        {
          category: 'grammar',
          grammarRule: 'C1 → C2 Negative Inversion',
          sourceTag: 'C1 → C2 ADVANCED DRILL',
          prompt: 'Which sentence accurately uses negative inversion for emphasis?',
          correct: 'Little did we realize how quickly the project would expand internationally.',
          options: [
            'Little did we realize how quickly the project would expand internationally.',
            'Little we realized how quickly the project expanded.',
            'Not only we realized, also it expanded.',
          ],
          explanation: 'Placing a negative adverb ("Little", "Seldom") at the start triggers auxiliary inversion ("did we realize").',
        },
      ],
    };

    const levelPool = poolsByCefr[profile.cefr] || poolsByCefr.B1;
    const offset = refreshSeed % levelPool.length;
    const rotated = [...levelPool.slice(offset), ...levelPool.slice(0, offset)];
    const combined = [...aiDynamicDrills, ...list, ...rotated];

    const filtered =
      drillCategory === 'all'
        ? combined
        : combined.filter((item) => (item.category || 'grammar') === drillCategory);

    return (filtered.length > 0 ? filtered : combined).slice(0, 6);
  }, [telemetry, refreshSeed, aiDynamicDrills, drillCategory, profile.cefr, profile.nextCefr]);

  // Real Sentence Upgrades tailored to User's actual mistakes & current level (profile.cefr -> profile.nextCefr), zero fake wrapper templates!
  const rephraseItems = useMemo(() => {
    const targetLvl = profile.nextCefr || 'B2';

    const realMistakeUpgrades = telemetry.scenarioMistakes
      .filter((m) => m?.original && m?.corrected && m.original.trim() !== m.corrected.trim())
      .slice(0, 4)
      .map((m) => ({
        source: m.scenarioTitle ? `From: ${m.scenarioTitle}` : `Your ${profile.cefr} → ${targetLvl} Correction`,
        userSaid: m.original,
        nativeUpgrade: m.corrected,
        keyPoint: `${profile.cefr} → ${targetLvl} Phrasing Upgrade`,
        why: m.explanation || `Fixes grammar and upgrades phrasing to natural ${targetLvl} level.`,
      }));

    const levelExamplesByCefr = {
      A1: [
        {
          source: 'A1 → A2 Everyday Request',
          userSaid: 'I want room for two nights, how much money?',
          nativeUpgrade: "I'd like a room for two nights, please. How much is it per night?",
          keyPoint: '"I\'d like..." & "How much is it..."',
          why: 'Replaces direct word-by-word translation with polite A2 travel phrasing.',
        },
      ],
      A2: [
        {
          source: 'A2 → B1 Explaining a Situation',
          userSaid: 'I cannot come today because I have big work.',
          nativeUpgrade: "I won't be able to make it today because I have an urgent deadline at work.",
          keyPoint: '"Make it" (attend) & "Urgent deadline"',
          why: 'Uses natural B1 vocabulary instead of "big work".',
        },
      ],
      B1: [
        {
          source: 'B1 → B2 Hotel & Travel Issue',
          userSaid: 'I have observed a insect in my bedroom. So I want you to fix that, please.',
          nativeUpgrade: "I just noticed an insect in my room—could you send someone to take care of it, or move me to another room?",
          keyPoint: '"Noticed an insect" & "Take care of it"',
          why: 'Fixes "a insect" → "an insect", replaces overly stiff "observed" with "noticed", and uses polite B2 request structure.',
        },
        {
          source: 'B1 → B2 Expressing Opinions',
          userSaid: 'For me, I think both choices have good things and bad things.',
          nativeUpgrade: 'Both options have clear advantages and drawbacks, depending on our budget.',
          keyPoint: '"Advantages and drawbacks" & "Depending on"',
          why: 'Upgrades repetitive "good things and bad things" to clear B2 vocabulary.',
        },
      ],
      B2: [
        {
          source: 'B2 → C1 Professional & Daily Nuance',
          userSaid: 'We did not have enough time, so we changed the plan quickly.',
          nativeUpgrade: 'Given the tight timeline, we had to adapt our plan on short notice.',
          keyPoint: '"Given the tight timeline" & "On short notice"',
          why: 'Replaces simple "because" clauses with concise C1 participial framing.',
        },
      ],
      C1: [
        {
          source: 'C1 → C2 Advanced Precision',
          userSaid: 'Not many people expected the policy to succeed so fast.',
          nativeUpgrade: 'Few could have anticipated how rapidly the new policy would yield results.',
          keyPoint: '"Anticipate" & "Yield results"',
          why: 'Elevates C1 phrasing to effortless C2 precision.',
        },
      ],
    };

    const fallbackCards = levelExamplesByCefr[profile.cefr] || levelExamplesByCefr.B1;
    const offset = refreshSeed % fallbackCards.length;
    const rotated = [...fallbackCards.slice(offset), ...fallbackCards.slice(0, offset)];

    return [
      ...(customAiResult
        ? [
          {
            source: `Live AI ${profile.cefr} → ${targetLvl} Rewrite`,
            userSaid: customAiResult.userSaid,
            nativeUpgrade: customAiResult.nativeUpgrade,
            keyPoint: customAiResult.keyPoint,
            why: customAiResult.why,
          },
        ]
        : []),
      ...realMistakeUpgrades,
      ...aiDynamicRephrases.map((r) => ({
        source: r.source || `${profile.cefr} → ${targetLvl} AI Upgrade`,
        userSaid: r.userSaid,
        nativeUpgrade: r.nativeUpgrade || r.idiomaticC1 || r.diplomaticPro || r.casualNative,
        keyPoint: r.keyPoint || r.idiomToUse || `${targetLvl} Structure`,
        why: r.why,
      })),
      ...rotated.map((r) => ({ ...r, example: true })),
    ].slice(0, 5);
  }, [telemetry.scenarioMistakes, customAiResult, aiDynamicRephrases, refreshSeed, profile.cefr, profile.nextCefr]);

  const handleLaunchWeaknessRoleplay = () => {
    const recentSlip = telemetry.scenarioMistakes[0];
    const recentWord = telemetry.quizMistakes[0]?.word || telemetry.gapFillMistakes[0]?.word;
    const targetLvl = profile.nextCefr || 'B2';
    const targetUpgrade = rephraseItems[0]?.nativeUpgrade || recentSlip?.corrected || `I'd like to practice expressing my thoughts clearly at ${targetLvl} level.`;

    const targetedScenario = {
      id: `pro_coach_${Date.now()}`,
      title: `${profile.cefr} → ${targetLvl} Targeted Speaking Coach`,
      role: `Jordan (${profile.cefr} → ${targetLvl} AI Fluency Coach)`,
      setting: `Personal ${profile.cefr} → ${targetLvl} Speaking Session`,
      level: `${profile.cefr} → ${targetLvl}`,
      levelCategory: 'custom',
      difficulty: `Level Target: ${profile.cefr} → ${targetLvl}`,
      avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&auto=format&fit=crop&q=80',
      initialReply: `Welcome to your ${profile.cefr} → ${targetLvl} speaking practice!${recentSlip?.corrected
        ? ` In your recent session, we upgraded "${recentSlip.original}" to "${recentSlip.corrected}".`
        : ''
        }${recentWord ? ` We'll also activate your vocabulary word "${recentWord}".` : ''
        } Let's start right away—try using a complete ${targetLvl}-level sentence in your first reply!`,
      tasks: [
        {
          id: 1,
          description: recentSlip?.corrected
            ? `Say your upgraded ${targetLvl} sentence: "${recentSlip.corrected}"`
            : `Speak a complete ${targetLvl} sentence using "${targetUpgrade}"`,
          hints: [targetUpgrade],
        },
        {
          id: 2,
          description: recentWord
            ? `Use the word "${recentWord}" naturally in a sentence`
            : `Connect two ideas smoothly using a ${targetLvl} connector ("Although", "However", "Since")`,
          hints: [
            recentWord
              ? `I want to make sure I use "${recentWord}" accurately in our conversation.`
              : 'Although it was challenging at first, I quickly adapted to the situation.',
          ],
        },
        {
          id: 3,
          description: `Respond with a detailed 2-sentence explanation at ${targetLvl} level`,
          hints: [
            `From my experience, practicing realistic conversations is the fastest way to reach ${targetLvl}.`,
          ],
        },
      ],
    };

    navigate('VideoCall', { customScenarioObj: targetedScenario });
  };

  const placementTest = (
      <PlacementTestModal
        visible={placementModalVisible}
        nativeLang={effectiveUiLang}
        levelUpTarget={levelUpModalVisible ? { from: profile.cefr, to: profile.nextCefr } : null}
        onClose={() => {
          setPlacementModalVisible(false);
          setLevelUpModalVisible(false);
        }}
        onCompleted={async (res) => {
          const saved = await Storage.setPlacementTestState(user?.username, res);
          setPlacementState(saved);
          updatePlacementCefr?.(saved?.cefr || res?.cefr || null);
          if (Array.isArray(res?.mistakes) && res.mistakes.length > 0) {
            await Storage.recordAiTelemetry(user?.username, {
              examMistakes: res.mistakes,
              performanceDelta: 0,
            }).catch(() => { });
          } else {
            setTelemetry((prev) => ({
              ...prev,
              performanceAdjustment: 0,
              lastPerformanceDelta: 0,
            }));
          }
          const latestTel = await Storage.getAiTelemetry(user?.username);
          setTelemetry(latestTel);
        }}
        onOpenPro={(res) => {
          navigate('Pro', { fromPlacement: true, placementResult: res });
        }}
      />
  );

  const DAILY_POWER_PACKS_BY_CEFR = getDailyPowerPacksByCefr(isTr);
  const DAILY_POWER_PACKS = DAILY_POWER_PACKS_BY_CEFR[profile.cefr] || DAILY_POWER_PACKS_BY_CEFR.B1;
  const dayIdx = (Math.floor(Date.now() / 86400000) + powerPackOffset) % DAILY_POWER_PACKS.length;
  const pack = dynamicPowerPack || DAILY_POWER_PACKS[dayIdx];
  const handleNextPowerPack = async () => {
    if (powerPackBusy) return;
    setPowerPackBusy(true);
    setPowerTryFeedback(null);
    const nextSeen = Array.from(
      new Set([...seenPowerItems, pack.idiom, pack.powerWord].filter(Boolean))
    ).slice(-24);
    setSeenPowerItems(nextSeen);
    try {
      const uiLangKey = effectiveUiLang || nativeLang || 'tr';
      const res = await AIService.generateDailyPowerPack({
        currentCefr: profile.cefr,
        nextCefr: profile.nextCefr,
        nativeLang: uiLangKey,
        excludeItems: nextSeen,
      });
      if (res?.ok && res?.pack) {
        setDynamicPowerPack(res.pack);
        const todayKey = new Date().toISOString().slice(0, 10);
        Storage.set(`@lingua_daily_power_pack_v2_${uiLangKey}`, { date: todayKey, pack: res.pack }).catch(() => { });
        return;
      }
    } catch (_) {
    } finally {
      setPowerPackBusy(false);
    }
    setPowerPackOffset((o) => o + 1);
  };

  const handlePowerTry = async () => {
    const txt = powerTryInput.trim();
    if (!txt || powerTryBusy) return;
    setPowerTryBusy(true);
    try {
      const corr = await AIService.extractSentenceCorrection(txt);
      await Storage.recordAiTelemetry(user?.username, {
        userSentence: txt,
        source: `${profile.cefr}→${profile.nextCefr} Power Pack`,
        ...(corr?.hasMistake && corr?.corrected
          ? {
              scenarioMistake: {
                original: txt,
                corrected: corr.corrected,
                explanation: corr.explanation,
                scenarioTitle: `${profile.cefr}→${profile.nextCefr} Power Pack`,
              },
            }
          : {}),
      });
      setPowerTryFeedback(
        corr?.hasMistake && corr?.corrected
          ? {
              ok: false,
              original: txt,
              corrected: corr.corrected,
              explanation: corr.explanation || '',
            }
          : {
              ok: true,
              original: txt,
              corrected: txt,
              explanation: isTr ? 'Harika cümle! Doğal ve akıcı görünüyor (+0.6 puan).' : 'Great sentence! Natural and fluent (+0.6 pts).',
            }
      );
      setPowerTryInput('');
    } catch (_) {
    } finally {
      setPowerTryBusy(false);
    }
  };

  // [web] Desktop page; the phone layout follows below.
  if (isDesktop) {
    return (
      <>
        <ProgressPage
          {...{ telemetry, profile, placementState, weakAnalysis, wrongWords, removeWrongWord, pack, powerPackBusy, powerTryInput, setPowerTryInput, powerTryFeedback, powerTryBusy, customPhraseInput, setCustomPhraseInput, loadingCustomAi, customAiError, loadingDynamicAi, rephraseItems, drillCategory, drillIdx, drillPicked, drillCorrectCount, shadowingIdx, shadowingBusyKey, shadowingScoredMap, shadowingErrorMap }}
          drills={personalRemedyQuestions}
          onNextPack={handleNextPowerPack} onPowerTry={handlePowerTry} onUpgrade={handleAnalyzeCustomSentence}
          onRefresh={() => handleRefreshAiCoaching(true)} onVoice={handleLaunchWeaknessRoleplay} onShadow={handleToggleShadowPractice}
          onDrillCategory={(c) => { setDrillCategory(c); setDrillIdx(0); setDrillPicked(null); setDrillCorrectCount(0); }}
          onDrillPick={(opt, right) => { setDrillPicked(opt); if (right) setDrillCorrectCount((c) => c + 1); }}
          onDrillGo={(i) => { setDrillIdx(i); setDrillPicked(null); if (i === 0) setDrillCorrectCount(0); }}
          onWord={(word, context) => setLookupState({ visible: true, word, context })}
          onPlacement={() => setPlacementModalVisible(true)}
          onLevelUp={() => { setLevelUpModalVisible(true); setPlacementModalVisible(true); }}
        />
        {freePlacementInviteModal && (
          <AlertDialog
            icon="compass-outline" title={(effectiveUiLang || nativeLang) === 'en' ? 'Free level test' : 'Ücretsiz seviye testi'} message={(effectiveUiLang || nativeLang) === 'en' ? 'Grammar, reading, listening, writing and speaking, about 10-12 minutes. Free accounts can take it once.' : 'Dil bilgisi, okuma, dinleme, yazma ve konuşma; yaklaşık 10-12 dakika. Ücretsiz hesapta bir kez çözebilirsin.'}
            confirmText={(effectiveUiLang || nativeLang) === 'en' ? 'Start the test' : 'Teste başla'} cancelText={t('freePlacementLaterBtn')}
            onConfirm={() => { setFreePlacementInviteModal(false); setPlacementModalVisible(true); }} onCancel={() => setFreePlacementInviteModal(false)}
          />
        )}
        {placementTest}
        <WordLookupModal visible={lookupState.visible} word={lookupState.word} contextSentence={lookupState.context} onClose={() => setLookupState({ visible: false, word: '', context: '' })} />
      </>
    );
  }

  return (
    <LinearGradient
      colors={theme.bg}
      locations={[0, 0.45, 1]}
      style={styles.container}
    >
      <ProAuraBackground
        active={Boolean(theme?.animated) || (isPro && !isLightTheme)}
        theme={theme}
      />

      {/* Ambient Floating Neon Light Beams (hidden on static light themes) */}
      {!isLightTheme && (
        <>
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 68,
              right: -45,
              width: 210,
              height: 210,
              borderRadius: 105,
              backgroundColor: 'rgba(52, 211, 153, 0.14)',
              transform: [{ translateY: neonOrbTranslateY }, { scale: neonOrbScale }],
            }}
          />
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 290,
              left: -55,
              width: 220,
              height: 220,
              borderRadius: 110,
              backgroundColor: 'rgba(56, 189, 248, 0.12)',
              transform: [{ translateY: neonOrbTranslateY }, { scale: neonOrbScale }],
            }}
          />
        </>
      )}

      <Header
        title={t('progressTitle')}
        showBack={false}
        gradientColors={theme.header}
        accentColor={theme.accent}
      />

      <View style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={(e) => {
            if (!isPro) return;
            const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
            if (layoutMeasurement.height + contentOffset.y >= contentSize.height - 140) {
              setArchiveVisibleCount((prev) => prev + 5);
            }
          }}
        >
          {/* ── 0. ORIGINAL YOUR PROGRESS CARD (Shows Wrong Words count only; no mastery inflation) ── */}
          <TouchableOpacity
            activeOpacity={0.86}
            onPress={() => setWrongWordsModalVisible(true)}
            style={{ marginBottom: 4 }}
          >
            <LinearGradient
              colors={isLightTheme ? [theme.surfaceTint1, theme.surfaceTint1] : ['#122b3e', '#091826']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={[
                styles.heroChartCard,
                { borderColor: isLightTheme ? theme.borderTint : 'rgba(52, 211, 153, 0.35)', padding: 16, gap: 10 },
              ]}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <View style={{ flex: 1, gap: 6, paddingRight: 10 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                    <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
                      <Text style={{ fontSize: 11, fontWeight: '900', color: theme.accentStrong, letterSpacing: 1 }}>
                        {t('yourProgress').toUpperCase()}
                      </Text>
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 5,
                          alignSelf: 'flex-start',
                          maxWidth: '100%',
                          paddingHorizontal: 10,
                          paddingVertical: 4,
                          borderRadius: 10,
                          borderWidth: 1,
                          borderColor: isLightTheme ? theme.accent : profile.color,
                          backgroundColor: isLightTheme ? theme.accentSoft : 'rgba(15, 23, 42, 0.5)',
                        }}
                      >
                        <Ionicons name="sparkles" size={11} color={isLightTheme ? theme.accentStrong : profile.color} />
                        <Text style={{ fontSize: 11, fontWeight: '800', color: isLightTheme ? theme.accentStrong : profile.color, flexShrink: 1 }} numberOfLines={1}>
                          {isPro
                            ? `${t('aiLevelPrefix')}: ${profile.cefr} • ${t(`cefrSub${profile.cefr}`)}`
                            : `${t('aiLevelPrefix')}: ${placementState?.completed && placementState?.cefr
                              ? placementState.cefr
                              : t('levelNotDetermined')
                            }`}
                        </Text>
                      </View>
                    </View>

                    <View style={{ alignItems: 'flex-end', gap: 5 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}>
                        <Text style={{ fontSize: 28, fontWeight: '900', color: wrongWordsCount > 0 ? theme.warningStrong : theme.textPrimary, lineHeight: 30 }}>
                          {wrongWordsCount}
                        </Text>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary }}>
                          {isTr ? 'yanlış kelime' : 'wrong words'}
                        </Text>
                      </View>
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 4,
                          backgroundColor: streakCompletedToday ? theme.warningSoft : theme.surfaceVariant,
                          paddingHorizontal: 8,
                          paddingVertical: 3,
                          borderRadius: 999,
                          borderWidth: 1,
                          borderColor: streakCompletedToday ? theme.warning : theme.border,
                        }}
                      >
                        <Ionicons
                          name={streakCompletedToday ? 'flame' : 'flame-outline'}
                          size={12}
                          color={streakCompletedToday ? theme.warningStrong : theme.textSecondary}
                        />
                        <Text style={{ fontSize: 11, fontWeight: '800', color: streakCompletedToday ? theme.warningStrong : theme.textSecondary }}>
                          {streak} {t('daysUnit')}
                        </Text>
                      </View>
                    </View>
                  </View>

                  <View style={{ height: 7, borderRadius: 4, backgroundColor: theme.surfaceVariant, overflow: 'hidden' }}>
                    <LinearGradient
                      colors={[theme.accent, theme.success]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={{
                        width: `${placementState?.completed
                          ? Math.min(100, Math.max(12, Number(placementState?.overallScore || profile.composite || 45)))
                          : isPro && (telemetry?.reports?.length || 0) > 0
                            ? Math.min(100, Math.max(10, profile.levelProgress))
                            : 6
                          }%`,
                        height: '100%',
                        borderRadius: 4,
                      }}
                    />
                  </View>

                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Text style={{ fontSize: 11.5, color: theme.textSecondary, fontWeight: '600' }}>
                      {placementState?.completed
                        ? `${placementState.cefr}`
                        : isPro && (telemetry?.reports?.length || 0) > 0
                          ? `${profile.cefr}`
                          : t('levelNotDetermined')}
                    </Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                      <Text style={{ fontSize: 11.5, fontWeight: '800', color: theme.accentStrong }}>
                        {isTr ? 'Yanlış Kelimeleri Gör' : 'View Wrong Words'}
                      </Text>
                      <Ionicons name="chevron-forward" size={13} color={theme.accentStrong} />
                    </View>
                  </View>
                </View>
              </View>
            </LinearGradient>
          </TouchableOpacity>

          {/* ── 0B. GITHUB-STYLE 7-DAY COLOR-CODED ACTIVITY STRIP ── */}
          {(() => {
            const actMap = telemetry?.dailyActivityMap && typeof telemetry.dailyActivityMap === 'object' ? telemetry.dailyActivityMap : {};
            const dayNamesTr = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
            const dayNamesEn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
            const days = [];
            for (let i = 6; i >= 0; i--) {
              const d = new Date();
              d.setDate(d.getDate() - i);
              const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
              const cats = Array.isArray(actMap[key]) ? actMap[key] : [];
              const hasImp = cats.includes('improvement');
              const hasPrac = cats.includes('practice') || (i === 0 && streakCompletedToday && !hasImp);
              const color = hasImp && hasPrac ? '#34d399' : hasImp ? '#38bdf8' : hasPrac ? '#f472b6' : null;
              days.push({
                key,
                label: (isTr ? dayNamesTr : dayNamesEn)[d.getDay()],
                color,
                isToday: i === 0,
              });
            }
            return (
              <View
                style={{
                  backgroundColor: isLightTheme ? 'rgba(255, 255, 255, 0.94)' : 'rgba(15, 23, 42, 0.72)',
                  borderRadius: 16,
                  paddingHorizontal: 14,
                  paddingVertical: 11,
                  borderWidth: 1,
                  borderColor: isLightTheme ? theme.border : 'rgba(148, 163, 184, 0.16)',
                  gap: 9,
                  marginBottom: 4,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Text style={{ fontSize: 11.5, fontWeight: '800', color: theme.textPrimary }}>
                    {t('weeklyActivityTitle')}
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.infoStrong }} />
                      <Text style={{ fontSize: 9.5, color: theme.textSecondary, fontWeight: '700' }}>{t('legendImprovement')}</Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.accentStrong }} />
                      <Text style={{ fontSize: 9.5, color: theme.textSecondary, fontWeight: '700' }}>{t('legendPractice')}</Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.successStrong }} />
                      <Text style={{ fontSize: 9.5, color: theme.textSecondary, fontWeight: '700' }}>{t('legendBoth')}</Text>
                    </View>
                  </View>
                </View>

                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  {days.map((day) => (
                    <View key={day.key} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                      <View
                        style={{
                          width: 28,
                          height: 28,
                          borderRadius: 9,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: day.color ? `${day.color}26` : theme.surfaceVariant,
                          borderWidth: 1.5,
                          borderColor: day.color || (day.isToday ? theme.accent : theme.border),
                        }}
                      >
                        <View
                          style={{
                            width: 9,
                            height: 9,
                            borderRadius: 4.5,
                            backgroundColor: day.color || theme.textDisabled,
                          }}
                        />
                      </View>
                      <Text style={{ fontSize: 10, fontWeight: day.isToday ? '800' : '600', color: day.isToday ? theme.textPrimary : theme.textSecondary }}>
                        {day.label}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            );
          })()}

          {/* ── 1. REVOLUT / APPLE STOCKS STYLE GLOWING CEFR TRAJECTORY CARD ── */}
          <LinearGradient
            colors={isLightTheme ? [theme.surfaceTint1, theme.surfaceTint1] : ['rgba(26, 21, 70, 0.96)', 'rgba(8, 15, 36, 0.98)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[
              styles.heroChartCard,
              isLightTheme && { borderColor: theme.border },
              {
                shadowColor: isLightTheme ? theme.accent : '#34d399',
                shadowOffset: { width: 0, height: 8 },
                shadowOpacity: isLightTheme ? 0.12 : 0.28,
                shadowRadius: 18,
                elevation: 10,
              },
            ]}
          >
            {/* Animated Top Neon Shimmer Strip */}
            <Animated.View
              style={{
                height: 2.5,
                borderRadius: 2,
                overflow: 'hidden',
                marginBottom: 2,
                opacity: neonCardGlowOpacity,
              }}
            >
              <LinearGradient
                colors={['#a855f7', '#38bdf8', '#34d399', '#f472b6']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={{ flex: 1 }}
              />
            </Animated.View>

            {/* Clean Balanced Header Row: Level Status without truncation */}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 8 }}>
              <View style={{ flex: 1 }}>
                {isPro ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <View
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 4,
                        borderRadius: 8,
                        backgroundColor: theme.successSoft,
                        borderWidth: 1,
                        borderColor: theme.success,
                      }}
                    >
                      <Text style={{ fontSize: 13, fontWeight: '900', color: theme.successStrong }}>
                        ~{profile.cefr}
                      </Text>
                    </View>
                    <Text style={{ fontSize: 14, fontWeight: '800', color: isLightTheme ? '#0f172a' : theme.textPrimary, flexShrink: 1 }}>
                      {isTr ? 'Güncel Seviye' : 'Current Level'}
                    </Text>
                  </View>
                ) : (
                  <Text style={{ fontSize: 11, fontWeight: '800', color: '#94a3b8', letterSpacing: 0.4 }}>
                    {placementState?.completed ? t('liveContinuousTracking') : t('yourCurrentLevelEyebrow')}
                  </Text>
                )}
              </View>
              {isPro && (
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => setLevelAuditModal(true)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                    backgroundColor: theme.accentSoft,
                    borderWidth: 1,
                    borderColor: theme.accent,
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                    borderRadius: 999,
                  }}
                >
                  <Ionicons name="analytics-outline" size={12} color={theme.accentStrong} />
                  <Text style={{ fontSize: 11.5, fontWeight: '800', color: theme.accentStrong }}>
                    {profile.composite}/100
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Streamlined Level Summary & Actions */}
            {isPro ? (
              <View style={{ gap: 10 }}>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    backgroundColor: theme.surfaceVariant,
                    borderRadius: 14,
                    paddingVertical: 10,
                    paddingHorizontal: 14,
                    borderWidth: 1,
                    borderColor: theme.border,
                    gap: 10,
                  }}
                >
                  <View style={{ alignItems: 'center', minWidth: 68 }}>
                    <Text style={{ fontSize: 9.5, fontWeight: '700', color: theme.textSecondary, textTransform: 'uppercase' }}>
                      {t('lastWeekLabel')}
                    </Text>
                    <Text style={{ fontSize: 17, fontWeight: '900', color: theme.textPrimary, marginTop: 2 }}>
                      {profile.prevWeekCefr}
                    </Text>
                  </View>

                  <Ionicons name="arrow-forward" size={18} color={theme.successStrong} />

                  <View style={{ alignItems: 'center', minWidth: 78 }}>
                    <Text style={{ fontSize: 9.5, fontWeight: '700', color: theme.successStrong, textTransform: 'uppercase' }}>
                      {t('thisWeekLabel')}
                    </Text>
                    <Text style={{ fontSize: 17, fontWeight: '900', color: theme.successStrong, marginTop: 2 }}>
                      ~{profile.cefr}
                    </Text>
                  </View>

                  <View
                    style={{
                      paddingHorizontal: 9,
                      paddingVertical: 4,
                      borderRadius: 999,
                      backgroundColor: profile.lastPerformanceDelta < 0 ? theme.dangerSoft : theme.successSoft,
                      borderWidth: 1,
                      borderColor: profile.lastPerformanceDelta < 0 ? theme.danger : theme.success,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: '800',
                        color: profile.lastPerformanceDelta < 0 ? theme.dangerStrong : theme.successStrong,
                      }}
                    >
                      {profile.lastPerformanceDelta < 0
                        ? `${Math.round(profile.lastPerformanceDelta * 10) / 10}%`
                        : `+${Math.round(Math.max(4, 12 + profile.lastPerformanceDelta))}%`}
                    </Text>
                  </View>
                </View>

                <TouchableOpacity
                  onPress={() => setPlacementModalVisible(true)}
                  activeOpacity={0.86}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                    backgroundColor: theme.accentSoft,
                    borderWidth: 1,
                    borderColor: theme.accent,
                    paddingHorizontal: 12,
                    paddingVertical: 9,
                    borderRadius: 12,
                  }}
                >
                  <Ionicons name="ribbon-outline" size={16} color={theme.accentStrong} />
                  <Text style={{ flex: 1, fontSize: 11.5, fontWeight: '800', color: theme.accentStrong }}>
                    {placementState?.completed ? t('retake4SkillTestBtn') : t('take4SkillTestBtn')}
                  </Text>
                  <Ionicons name="chevron-forward" size={14} color={theme.accentStrong} />
                </TouchableOpacity>

                {profile.cefr !== 'C1' && (
                  <TouchableOpacity
                    onPress={() => {
                      setLevelUpModalVisible(true);
                      setPlacementModalVisible(true);
                    }}
                    activeOpacity={0.86}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 8,
                      backgroundColor: theme.successSoft,
                      borderWidth: 1,
                      borderColor: theme.success,
                      paddingHorizontal: 12,
                      paddingVertical: 9,
                      borderRadius: 12,
                    }}
                  >
                    <Ionicons name="trending-up" size={16} color={theme.successStrong} />
                    <Text style={{ flex: 1, fontSize: 11.5, fontWeight: '800', color: theme.successStrong }}>
                      {t('levelUpExamBtn')} ({profile.cefr} → {profile.nextCefr})
                    </Text>
                    <Ionicons name="chevron-forward" size={14} color={theme.successStrong} />
                  </TouchableOpacity>
                )}

                {profile.severeDropDetected && (
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 6,
                      backgroundColor: theme.dangerSoft,
                      borderWidth: 1,
                      borderColor: theme.danger,
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      borderRadius: 10,
                    }}
                  >
                    <Ionicons name="warning" size={13} color={theme.dangerStrong} />
                    <Text style={{ flex: 1, fontSize: 11, fontWeight: '800', color: theme.dangerStrong }}>
                      {t('majorSkillShift')} {profile.cefr}
                    </Text>
                  </View>
                )}
              </View>
            ) : !placementState?.completed ? (
              <View style={styles.levelSummaryRow}>
                <View style={{ flex: 1, gap: 6 }}>
                  <TouchableOpacity
                    onPress={() => setPlacementModalVisible(true)}
                    activeOpacity={0.88}
                    style={{ width: '100%' }}
                  >
                    <LinearGradient
                      colors={['#34d399', '#38bdf8']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8,
                        paddingHorizontal: 14,
                        paddingVertical: 11,
                        borderRadius: 12,
                      }}
                    >
                      <Ionicons name="compass-outline" size={16} color="#04131a" />
                      <Text style={{ fontSize: 13, fontWeight: '900', color: '#04131a' }}>
                        {t('findOutLevelBtn')}
                      </Text>
                    </LinearGradient>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <TouchableOpacity
                style={styles.levelSummaryRow}
                activeOpacity={0.88}
                onPress={() => navigate('Pro')}
              >
                <View style={{ flex: 1, gap: 6 }}>
                  <GaussianBlurredText
                    lines={1}
                    width={150}
                    lineHeight={20}
                    accentColor="rgba(52, 211, 153, 0.92)"
                  />
                </View>
                <ProBadge label={t('unlockLevelBadge')} />
              </TouchableOpacity>
            )}

            <View style={styles.chartStage}>
              <Svg width={chartWidth} height={chartHeight}>
                <Defs>
                  <SvgLinearGradient id="revolutArea" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0%" stopColor={theme.success} stopOpacity="0.34" />
                    <Stop offset="100%" stopColor={theme.accent} stopOpacity="0.02" />
                  </SvgLinearGradient>
                  <SvgLinearGradient id="revolutLine" x1="0" y1="0" x2="1" y2="0">
                    <Stop offset="0%" stopColor="#a855f7" />
                    <Stop offset="55%" stopColor={theme.info} />
                    <Stop offset="100%" stopColor={theme.success} />
                  </SvgLinearGradient>
                </Defs>

                {/* Y-Axis Guides */}
                {[
                  { lvl: 'C1', y: 24 },
                  { lvl: 'B2', y: 58 },
                  { lvl: 'B1', y: 92 },
                  { lvl: 'A2', y: 126 },
                  { lvl: 'A1', y: 156 },
                ].map((row) => (
                  <React.Fragment key={row.lvl}>
                    {isPro && (
                      <SvgText
                        x="4"
                        y={row.y + 4}
                        fill={theme.textSecondary}
                        fontSize="10"
                        fontWeight="bold"
                      >
                        {row.lvl}
                      </SvgText>
                    )}
                    <Line
                      x1="26"
                      y1={row.y}
                      x2={chartWidth - 8}
                      y2={row.y}
                      stroke={theme.border}
                      strokeDasharray="3 4"
                      strokeWidth="1"
                    />
                  </React.Fragment>
                ))}

                {/* Area Fill & Main Curve */}
                {areaPath ? <Path d={areaPath} fill="url(#revolutArea)" /> : null}
                {linePath ? (
                  <Path
                    d={linePath}
                    fill="none"
                    stroke="url(#revolutLine)"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                  />
                ) : null}

                {/* Data Nodes & X-Axis Week Labels */}
                {coords.map((pt, idx) => {
                  const isSel = idx === selectedWeekIdx;
                  return (
                    <React.Fragment key={`node_${idx}`}>
                      {isPro && isSel && (
                        <Line
                          x1={pt.x}
                          y1={16}
                          x2={pt.x}
                          y2={chartHeight - 26}
                          stroke={theme.successStrong}
                          strokeOpacity="0.55"
                          strokeDasharray="3 3"
                          strokeWidth="1.2"
                        />
                      )}
                      <Circle
                        cx={pt.x}
                        cy={pt.y}
                        r={isSel ? '7.5' : '4.5'}
                        fill={isSel ? theme.successSoft : theme.surfaceSolid}
                        stroke={theme.successStrong}
                        strokeWidth={isSel ? '2' : '1.8'}
                      />
                      {isSel && <Circle cx={pt.x} cy={pt.y} r="3" fill={theme.successStrong} />}
                      <SvgText
                        x={pt.x}
                        y={chartHeight - 8}
                        fill={isSel ? theme.successStrong : theme.textSecondary}
                        fontSize="10"
                        fontWeight={isSel ? 'bold' : 'normal'}
                        textAnchor="middle"
                      >
                        {pt.shortLabel}
                      </SvgText>
                    </React.Fragment>
                  );
                })}
              </Svg>

              {isPro && (
                <View style={styles.chartTouchOverlay}>
                  {coords.map((pt, idx) => (
                    <TouchableOpacity
                      key={`touch_${idx}`}
                      style={styles.chartTouchCol}
                      onPress={() => setSelectedWeekIdx(idx)}
                      activeOpacity={0.9}
                    />
                  ))}
                </View>
              )}
            </View>

            {/* Clean Selected Point Inspector (Pro) */}
            {isPro && activePoint && (
              <View style={[styles.pointInspectorBar, { backgroundColor: theme.surfaceVariant, borderColor: theme.border, marginTop: 6 }]}>
                <View style={[styles.inspectorCefrBadge, { backgroundColor: theme.accentSoft, borderColor: theme.accent }]}>
                  <Text style={[styles.inspectorCefrText, { color: theme.accentStrong }]}>{activePoint.cefr}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.inspectorWeekTitle, { color: theme.textPrimary }]}>
                    {activePoint.weekLabel} • {t('fluencyScoreLabel')} {activePoint.score}/100
                  </Text>
                </View>
                <TouchableOpacity onPress={() => setLevelAuditModal(true)}>
                  <Ionicons name="information-circle-outline" size={18} color={theme.infoStrong} />
                </TouchableOpacity>
              </View>
            )}
          </LinearGradient>

          {isPro ? (
            <>
              {/* ── 3A. PRO DAILY AI EVALUATION (NEXT-LEVEL GROWTH PLAN) ── */}
              <LinearGradient
                colors={
                  isLightTheme
                    ? [theme.surfaceTint1, theme.surfaceTint1]
                    : ['rgba(22, 18, 62, 0.96)', 'rgba(9, 15, 36, 0.99)']
                }
                style={[styles.aiCoachingSection, { borderColor: theme.border }]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                    <Ionicons name="sparkles" size={14} color={theme.successStrong} />
                    <Text style={[styles.proLabEyebrow, { color: theme.successStrong }]} numberOfLines={1}>
                      {t('dailyCoachEyebrow')}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => handleRefreshAiCoaching(true)}
                    disabled={loadingDynamicAi}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 4,
                      backgroundColor: theme.accentSoft,
                      borderColor: theme.accent,
                      borderWidth: 1,
                      paddingHorizontal: 9,
                      paddingVertical: 4,
                      borderRadius: 9,
                    }}
                  >
                    <Ionicons name="refresh" size={12} color={theme.accentStrong} />
                    <Text style={{ fontSize: 11, fontWeight: '800', color: theme.accentStrong }}>
                      {loadingDynamicAi ? t('dailyUpdating') : t('dailyNewSet')}
                    </Text>
                  </TouchableOpacity>
                </View>

                <View style={{ gap: 2 }}>
                  <Text style={[styles.sectionHeading, { color: theme.textPrimary }]}>{t('dailyCoachTitle')}</Text>
                  <Text style={[styles.sectionSubHeading, { color: theme.textSecondary }]}>{t('dailyCoachSub')}</Text>
                </View>

                <TouchableOpacity
                  activeOpacity={0.86}
                  onPress={() => setDailyEvalDetailModal(true)}
                  style={{
                    backgroundColor: theme.surfaceVariant,
                    borderRadius: 14,
                    padding: 12,
                    borderWidth: 1,
                    borderColor: theme.border,
                    gap: 8,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <Text style={{ fontSize: 12, fontWeight: '800', color: theme.textPrimary, flex: 1 }}>
                      {t('viewDetailsAndNextLevel')}
                    </Text>
                    <Ionicons name="chevron-forward" size={15} color={theme.accentStrong} />
                  </View>
                  <Text style={{ fontSize: 11.5, color: theme.textSecondary, lineHeight: 16.5 }}>
                    {telemetry.scenarioMistakes.length + telemetry.quizMistakes.length + telemetry.gapFillMistakes.length > 0
                      ? isTr
                        ? `Son etkinliklerinde ${telemetry.scenarioMistakes.length} cümle düzeltmesi ve ${telemetry.quizMistakes.length + telemetry.gapFillMistakes.length} kelime hatası analiz edildi.`
                        : `Analyzed ${telemetry.scenarioMistakes.length} sentence corrections and ${telemetry.quizMistakes.length + telemetry.gapFillMistakes.length} vocabulary gaps from recent sessions.`
                      : `${t('dailyFocusSummaryFallback')} ${profile.nextCefr}.`}
                  </Text>
                </TouchableOpacity>

                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TouchableOpacity
                    activeOpacity={0.86}
                    onPress={() => {
                      setDrillIdx(0);
                      setDrillPicked(null);
                      setDrillCorrectCount(0);
                      setActiveLabModal('remedy');
                    }}
                    style={{
                      flex: 1,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 5,
                      backgroundColor: theme.successSoft,
                      borderWidth: 1,
                      borderColor: theme.success,
                      paddingVertical: 10,
                      paddingHorizontal: 8,
                      borderRadius: 12,
                    }}
                  >
                    <Ionicons name="fitness-outline" size={15} color={theme.successStrong} />
                    <Text style={{ fontSize: 11.5, fontWeight: '800', color: theme.successStrong }} numberOfLines={1}>
                      {t('dailyDrillsBtn')}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    activeOpacity={0.86}
                    onPress={handleLaunchWeaknessRoleplay}
                    style={{
                      flex: 1,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 5,
                      backgroundColor: theme.accentSoft,
                      borderWidth: 1,
                      borderColor: theme.accent,
                      paddingVertical: 10,
                      paddingHorizontal: 8,
                      borderRadius: 12,
                    }}
                  >
                    <Ionicons name="mic-outline" size={15} color={theme.accentStrong} />
                    <Text style={{ fontSize: 11.5, fontWeight: '800', color: theme.accentStrong }} numberOfLines={1}>
                      {t('dailyVoiceBtn')}
                    </Text>
                  </TouchableOpacity>
                </View>

                <TouchableOpacity
                  activeOpacity={0.86}
                  onPress={() => setActiveLabModal('rephrase')}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    backgroundColor: theme.infoSoft,
                    borderWidth: 1,
                    borderColor: theme.info,
                    paddingVertical: 9,
                    borderRadius: 12,
                  }}
                >
                  <Ionicons name="sparkles-outline" size={14} color={theme.infoStrong} />
                  <Text style={{ fontSize: 12, fontWeight: '800', color: theme.infoStrong }}>
                    {t('sentenceUpgraderBtn')} ({profile.cefr} → {profile.nextCefr})
                  </Text>
                </TouchableOpacity>
              </LinearGradient>

              {/* ── 3B. PRO DAILY LEVEL-UP POWER PACK (ALL CEFR LEVELS: A1->A2, A2->B1, B1->B2, B2->C1, C1->C2) ── */}
              {(() => {
                return (
                  <LinearGradient
                    colors={
                      isLightTheme
                        ? [theme.surfaceTint1, theme.surfaceTint1]
                        : ['rgba(30, 18, 68, 0.96)', 'rgba(11, 16, 40, 0.99)']
                    }
                    style={[styles.aiCoachingSection, { borderColor: theme.border }]}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Ionicons name="diamond-outline" size={14} color={theme.accentStrong} />
                        <Text style={[styles.proLabEyebrow, { color: theme.accentStrong }]}>
                          {profile.cefr} → {profile.nextCefr} {isTr ? 'GÜÇ PAKETİ' : 'POWER PACK'}
                        </Text>
                      </View>
                      <TouchableOpacity
                        onPress={handleNextPowerPack}
                        disabled={powerPackBusy}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 4,
                          paddingHorizontal: 9,
                          paddingVertical: 4,
                          borderRadius: 9,
                          backgroundColor: theme.accentSoft,
                          borderWidth: 1,
                          borderColor: theme.accent,
                        }}
                      >
                        <Ionicons name="shuffle" size={12} color={theme.accentStrong} />
                        <Text style={{ fontSize: 11, fontWeight: '800', color: theme.accentStrong }}>
                          {powerPackBusy ? t('dailyUpdating') : (isTr ? 'Yeni Paket' : 'New Pack')}
                        </Text>
                      </TouchableOpacity>
                    </View>

                    {/* 1. Daily Idiom */}
                    <View
                      style={{
                        backgroundColor: theme.surfaceVariant,
                        borderRadius: 12,
                        padding: 11,
                        borderWidth: 1,
                        borderColor: theme.border,
                        gap: 4,
                      }}
                    >
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <Text style={{ flex: 1, flexShrink: 1, fontSize: 10.5, fontWeight: '700', color: theme.accentStrong }}>
                          {isTr ? 'Günün Doğal Kalıbı' : 'Daily Expression'}
                        </Text>
                        <TouchableOpacity
                          onPress={() => speakWord(pack.idiomEx, 'en')}
                          style={{ flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 7, paddingVertical: 2.5, borderRadius: 6, backgroundColor: theme.accentSoft }}
                        >
                          <Ionicons name="volume-medium-outline" size={12} color={theme.accentStrong} />
                          <Text style={{ fontSize: 10.5, fontWeight: '600', color: theme.accentStrong }}>{isTr ? 'Dinle' : 'Listen'}</Text>
                        </TouchableOpacity>
                      </View>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 }}>
                        <TappableText
                          text={pack.idiom}
                          baseStyle={{ fontSize: 14, fontWeight: '800', color: theme.textPrimary }}
                          neonColor={theme.accentStrong || '#38bdf8'}
                          onWordPress={(word, ctx) => setLookupState({ visible: true, word, context: pack.idiomEx || ctx })}
                        />
                        <Text style={{ fontSize: 12, fontWeight: '500', color: theme.textSecondary }}>— {pack.idiomTr}</Text>
                      </View>
                      <TappableText
                        text={pack.idiomEx}
                        baseStyle={{ fontSize: 12, color: theme.textSecondary, lineHeight: 17 }}
                        neonColor={theme.accentStrong || '#38bdf8'}
                        onWordPress={(word, ctx) => setLookupState({ visible: true, word, context: ctx })}
                      />
                    </View>

                    {/* 2. Power Word Upgrade */}
                    <View
                      style={{
                        backgroundColor: theme.surfaceVariant,
                        borderRadius: 12,
                        padding: 11,
                        borderWidth: 1,
                        borderColor: theme.border,
                        gap: 4,
                      }}
                    >
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <Text style={{ flex: 1, flexShrink: 1, fontSize: 10.5, fontWeight: '700', color: theme.successStrong }}>
                          {isTr ? 'Üst Seviye Kelime' : 'Power Word Upgrade'}
                        </Text>
                        <TouchableOpacity
                          onPress={() => speakWord(pack.powerWordEx, 'en')}
                          style={{ flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 7, paddingVertical: 2.5, borderRadius: 6, backgroundColor: theme.successSoft }}
                        >
                          <Ionicons name="volume-medium-outline" size={12} color={theme.successStrong} />
                          <Text style={{ fontSize: 10.5, fontWeight: '600', color: theme.successStrong }}>{isTr ? 'Dinle' : 'Listen'}</Text>
                        </TouchableOpacity>
                      </View>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 }}>
                        <Text style={{ fontSize: 13, textDecorationLine: 'line-through', color: theme.textMuted, fontWeight: '500' }}>{pack.basicWord}</Text>
                        <Text style={{ fontSize: 13, fontWeight: '800', color: theme.textPrimary }}>→</Text>
                        <TappableText
                          text={pack.powerWord}
                          baseStyle={{ fontSize: 13.5, fontWeight: '800', color: theme.successStrong }}
                          neonColor={theme.successStrong || '#34d399'}
                          onWordPress={(word, ctx) => setLookupState({ visible: true, word, context: pack.powerWordEx || ctx })}
                        />
                        <Text style={{ fontSize: 12, fontWeight: '500', color: theme.textSecondary }}>({pack.powerWordTr})</Text>
                      </View>
                      <TappableText
                        text={pack.powerWordEx}
                        baseStyle={{ fontSize: 12, color: theme.textSecondary, lineHeight: 17 }}
                        neonColor={theme.successStrong || '#34d399'}
                        onWordPress={(word, ctx) => setLookupState({ visible: true, word, context: ctx })}
                      />
                    </View>

                    {/* 3. Grammar Tip */}
                    <View
                      style={{
                        backgroundColor: theme.surfaceVariant,
                        borderRadius: 12,
                        padding: 11,
                        borderWidth: 1,
                        borderColor: theme.border,
                        gap: 4,
                      }}
                    >
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                        <Text style={{ flex: 1, flexShrink: 1, fontSize: 10.5, fontWeight: '700', color: theme.infoStrong, lineHeight: 15 }}>
                          {pack.grammarTitle}
                        </Text>
                        <TouchableOpacity
                          onPress={() => speakWord(pack.grammarEx, 'en')}
                          style={{ flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 7, paddingVertical: 2.5, borderRadius: 6, backgroundColor: theme.infoSoft }}
                        >
                          <Ionicons name="volume-medium-outline" size={12} color={theme.infoStrong} />
                          <Text style={{ fontSize: 10.5, fontWeight: '600', color: theme.infoStrong }}>{isTr ? 'Dinle' : 'Listen'}</Text>
                        </TouchableOpacity>
                      </View>
                      <Text style={{ fontSize: 12, color: theme.textSecondary, lineHeight: 16.5 }}>
                        {pack.grammarTip}
                      </Text>
                      <TappableText
                        text={pack.grammarEx}
                        baseStyle={{ fontSize: 12, fontWeight: '600', color: theme.textPrimary, lineHeight: 17 }}
                        neonColor={theme.infoStrong || '#38bdf8'}
                        onWordPress={(word, ctx) => setLookupState({ visible: true, word, context: ctx })}
                      />
                    </View>

                    {/* 4. Try It Yourself */}
                    <View style={{ gap: 6, marginTop: 2 }}>
                      <Text style={{ fontSize: 11.5, fontWeight: '700', color: theme.textPrimary }}>
                        {isTr ? `Şimdi "${pack.powerWord}" veya "${pack.idiom}" ile kendi cümleni yaz:` : `Try using "${pack.powerWord}" or "${pack.idiom}" in a sentence:`}
                      </Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <TextInput
                          value={powerTryInput}
                          onChangeText={setPowerTryInput}
                          placeholder={isTr ? 'İngilizce cümleni yaz...' : 'Type your sentence...'}
                          placeholderTextColor={theme.textMuted}
                          style={{
                            flex: 1,
                            backgroundColor: theme.inputBg,
                            borderWidth: 1,
                            borderColor: theme.borderTint || theme.borderStrong,
                            borderRadius: 10,
                            paddingHorizontal: 10,
                            paddingVertical: 8,
                            color: theme.textPrimary,
                            fontSize: 12.5,
                          }}
                        />
                        <TouchableOpacity
                          disabled={powerTryBusy || !powerTryInput.trim()}
                          onPress={handlePowerTry}
                          style={{
                            backgroundColor: theme.accent,
                            paddingHorizontal: 12,
                            paddingVertical: 9,
                            borderRadius: 10,
                            opacity: !powerTryInput.trim() ? 0.55 : 1,
                          }}
                        >
                          <Text style={{ fontSize: 12, fontWeight: '800', color: theme.onAccent }}>
                            {powerTryBusy ? '...' : (isTr ? 'Kontrol Et' : 'Check')}
                          </Text>
                        </TouchableOpacity>
                      </View>
                      {powerTryFeedback && (
                        <View
                          style={{
                            backgroundColor: powerTryFeedback.ok ? theme.successSoft : theme.warningSoft,
                            borderWidth: 1,
                            borderColor: powerTryFeedback.ok ? theme.success : theme.warning,
                            borderRadius: 10,
                            padding: 10,
                            gap: 4,
                          }}
                        >
                          <Text style={{ fontSize: 12, fontWeight: '800', color: powerTryFeedback.ok ? theme.successStrong : theme.warningStrong }}>
                            {powerTryFeedback.ok ? '✓ ' + (isTr ? 'Doğal Kullanım' : 'Natural Usage') : `→ ${powerTryFeedback.corrected}`}
                          </Text>
                          {!!powerTryFeedback.explanation && (
                            <Text style={{ fontSize: 11.5, color: theme.textPrimary, lineHeight: 16 }}>
                              {powerTryFeedback.explanation}
                            </Text>
                          )}
                        </View>
                      )}
                    </View>
                  </LinearGradient>
                );
              })()}

              {/* ── 4. ACCUMULATED AI DEEP REPORT CARD ARCHIVE ── */}
              <LinearGradient
                colors={
                  isLightTheme
                    ? [theme.surfaceTint1, theme.surfaceTint1]
                    : ['rgba(19, 25, 56, 0.96)', 'rgba(9, 14, 31, 0.98)']
                }
                style={[styles.aiCoachingSection, { borderColor: theme.border }]}
              >
                <View style={{ gap: 3 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Ionicons name="folder-open-outline" size={15} color={theme.warningStrong} />
                    <Text style={[styles.proLabEyebrow, { color: theme.warningStrong }]}>
                      {t('reportArchiveEyebrow')}
                    </Text>
                  </View>
                  <Text style={[styles.sectionHeading, { color: theme.textPrimary }]}>{t('coachingReportsTitle')}</Text>
                  <Text style={[styles.sectionSubHeading, { color: theme.textSecondary }]}>
                    {t('coachingReportsSub')} ({profile.cefr} → {profile.nextCefr})
                  </Text>
                </View>

                <View style={[styles.archiveFilterRow, { backgroundColor: theme.surfaceVariant, borderColor: theme.border }]}>
                  {[
                    { key: 'recent', label: t('thisWeekTab') },
                    { key: '1m', label: t('oneMonthAgoTab') },
                    { key: '2m', label: t('twoMonthsAgoTab') },
                  ].map((tab) => {
                    const active = archivePeriod === tab.key;
                    return (
                      <TouchableOpacity
                        key={tab.key}
                        style={[styles.archiveFilterBtn, active && { backgroundColor: theme.accent }]}
                        onPress={() => {
                          setArchivePeriod(tab.key);
                          setArchiveVisibleCount(5);
                        }}
                        activeOpacity={0.8}
                      >
                        <Text
                          style={[
                            styles.archiveFilterText,
                            { color: theme.textSecondary },
                            active && { color: theme.onAccent },
                          ]}
                        >
                          {tab.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginBottom: 4 }}>
                  {[
                    { key: 'all', label: t('filterAll') },
                    { key: 'scenario', label: t('filterScenarios') },
                    { key: 'freetalk', label: t('filterFreeTalk') },
                    { key: 'quiz', label: t('filterQuiz') },
                    { key: 'mentor', label: t('filterMentor') },
                  ].map((ft) => {
                    const active = archiveTypeFilter === ft.key;
                    return (
                      <TouchableOpacity
                        key={ft.key}
                        onPress={() => {
                          setArchiveTypeFilter(ft.key);
                          setArchiveVisibleCount(5);
                        }}
                        activeOpacity={0.8}
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 5,
                          borderRadius: 999,
                          backgroundColor: active ? theme.accentSoft : theme.surfaceVariant,
                          borderWidth: 1,
                          borderColor: active ? theme.accent : theme.border,
                        }}
                      >
                        <Text style={{ fontSize: 11, fontWeight: '800', color: active ? theme.accentStrong : theme.textSecondary }}>
                          {ft.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                {(() => {
                  const rawLiveReports = Array.isArray(telemetry.reportArchive) ? telemetry.reportArchive : [];
                  const liveReports =
                    archiveTypeFilter === 'all'
                      ? rawLiveReports
                      : rawLiveReports.filter((r) => {
                          if (archiveTypeFilter === 'quiz') {
                            return r?.activityType === 'quiz' || r?.activityType === 'gapfill';
                          }
                          return r?.activityType === archiveTypeFilter;
                        });
                  const archiveByPeriod = {
                    recent:
                      liveReports.length > 0
                        ? liveReports
                        : [
                            {
                              id: 'arch_recent_1',
                              scenarioTitle: isTr ? 'Havalimanı & Otel Girişi Roleplay' : 'Airport & Hotel Check-In Roleplay',
                              role: 'Receptionist & Desk Agent',
                              level: `${profile.cefr} → ${profile.nextCefr}`,
                              dateLabel: isTr ? 'Bu Hafta • Örnek Oturum' : 'This Week • Live Session',
                              tasksDone: '4/4 goals',
                              fluencyScore: profile.fluencyScore,
                              grammarScore: profile.grammarScore,
                              mistakes:
                                telemetry.scenarioMistakes.length > 0
                                  ? telemetry.scenarioMistakes.slice(0, 3)
                                  : [
                                      {
                                        original: 'I want a room with good view and breakfast.',
                                        corrected: "I'd like a room overlooking the city with breakfast included, please.",
                                        explanation: isTr ? `Doğal ${profile.nextCefr} seyahat kalıbı.` : `Natural ${profile.nextCefr} travel phrasing.`,
                                      },
                                    ],
                              aiCoachNote: isTr
                                ? `${profile.cefr} seviyesinden ${profile.nextCefr} seviyesine geçmek için fikirlerini bağlaçlarla akıcı şekilde birleştir.`
                                : `Focus on connecting your ideas smoothly to progress from ${profile.cefr} to ${profile.nextCefr}.`,
                            },
                          ],
                    '1m': [
                      {
                        id: 'arch_1m_1',
                        scenarioTitle: isTr ? '1 Ay Önce • Kafe & Günlük Sohbet' : '1 Month Ago • Café & Daily Free Talk',
                        role: 'Alex & Barista Roleplay',
                        level: profile.prevWeekCefr,
                        dateLabel: isTr ? '1 Ay Önce • Arşiv Raporu' : '1 Month Ago • Archived Report',
                        tasksDone: '4/4 goals',
                        fluencyScore: Math.max(42, profile.fluencyScore - 11),
                        grammarScore: Math.max(44, profile.grammarScore - 9),
                        mistakes: [
                          {
                            original: 'Can you give me coffee without sugar please?',
                            corrected: 'Could I have an iced coffee without sugar, please?',
                            explanation: isTr ? 'Kibar günlük rica yapısı.' : 'Polite everyday request structure.',
                          },
                        ],
                        aiCoachNote: isTr
                          ? '1 ay önce birebir çeviri kalıplarına dayanıyordun; şimdi daha akıcı günlük ricalar kurabiliyorsun.'
                          : '1 month ago you relied on direct translations. You have since progressed to smoother conversational requests.',
                      },
                    ],
                    '2m': [
                      {
                        id: 'arch_2m_1',
                        scenarioTitle: isTr ? '2 Ay Önce • Temel Seviye & Eczane' : '2 Months Ago • Foundation Assessment & Pharmacy',
                        role: 'Pharmacist & AI Mentor',
                        level: 'A1 → A2',
                        dateLabel: isTr ? '2 Ay Önce • Arşiv Raporu' : '2 Months Ago • Archived Report',
                        tasksDone: '4/4 goals',
                        fluencyScore: Math.max(34, profile.fluencyScore - 21),
                        grammarScore: Math.max(36, profile.grammarScore - 18),
                        mistakes: [
                          {
                            original: 'My head is very pain today.',
                            corrected: "I've had a bad headache since this morning.",
                            explanation: isTr ? '"head is pain" yerine "have a headache" kalıbını kullan.' : 'Use "have a headache" rather than "head is pain".',
                          },
                        ],
                        aiCoachNote: isTr
                          ? '2 ay önce kısa 3–4 kelimelik cümlelerle başladın. Kelime ve gramer doğruluğun düzenli olarak gelişti.'
                          : '2 months ago you started with short 3–4 word sentences. Your vocabulary & grammar accuracy have grown steadily since then.',
                      },
                    ],
                  };

                  const activeReports = archiveByPeriod[archivePeriod] || archiveByPeriod.recent;
                  const visibleReports = activeReports.slice(0, archiveVisibleCount);

                  return (
                    <View style={{ gap: 10 }}>
                      {visibleReports.map((rep, idx) => (
                        <TouchableOpacity
                          key={`pro_rep_${rep.id || idx}_${idx}`}
                          style={[
                            styles.archiveReportCard,
                            { backgroundColor: theme.surface, borderColor: theme.border },
                          ]}
                          onPress={() => setSelectedReportDetail(rep)}
                          activeOpacity={0.86}
                        >
                          <View style={styles.archiveReportTopRow}>
                            <View style={{ flex: 1 }}>
                              <Text style={[styles.archiveDateTag, { color: theme.warningStrong }]}>
                                {rep.dateLabel || (rep.createdAt ? new Date(rep.createdAt).toLocaleDateString() : t('archivedSessionTag'))}
                              </Text>
                              <Text style={[styles.archiveReportTitle, { color: theme.textPrimary }]} numberOfLines={1}>
                                {rep.scenarioTitle}
                              </Text>
                            </View>
                            <View style={[styles.archiveCefrChip, { backgroundColor: theme.successSoft, borderColor: theme.success }]}>
                              <Text style={[styles.archiveCefrText, { color: theme.successStrong }]}>
                                {rep.level || profile.cefr}
                              </Text>
                            </View>
                          </View>

                          <View style={styles.archiveMetricsRow}>
                            <View style={[styles.archiveMetricPill, { backgroundColor: theme.surfaceVariant, borderColor: theme.border }]}>
                              <Ionicons name="mic-outline" size={12} color={theme.successStrong} />
                              <Text style={[styles.archiveMetricText, { color: theme.textPrimary }]}>
                                {t('fluencyShort')}: {rep.fluencyScore}%
                              </Text>
                            </View>
                            <View style={[styles.archiveMetricPill, { backgroundColor: theme.surfaceVariant, borderColor: theme.border }]}>
                              <Ionicons name="checkmark-done-outline" size={12} color={theme.infoStrong} />
                              <Text style={[styles.archiveMetricText, { color: theme.textPrimary }]}>
                                {t('grammarShort')}: {rep.grammarScore}%
                              </Text>
                            </View>
                            <View style={[styles.archiveMetricPill, { backgroundColor: theme.surfaceVariant, borderColor: theme.border }]}>
                              <Ionicons name="sparkles-outline" size={12} color={theme.warningStrong} />
                              <Text style={[styles.archiveMetricText, { color: theme.textPrimary }]}>
                                {(rep.mistakes || []).length} {t('correctionsShort')}
                              </Text>
                            </View>
                          </View>

                          {!!rep.aiCoachNote && (
                            <Text style={[styles.archivePreviewNote, { color: theme.textSecondary }]} numberOfLines={2}>
                              {t('aiCoachPrefix')}: {rep.aiCoachNote}
                            </Text>
                          )}

                          <View style={[styles.archiveOpenRow, { borderTopColor: theme.border }]}>
                            <Text style={[styles.archiveOpenText, { color: theme.successStrong }]}>
                              {t('viewSessionCorrections')}
                            </Text>
                            <Ionicons name="chevron-forward" size={14} color={theme.successStrong} />
                          </View>
                        </TouchableOpacity>
                      ))}

                      {activeReports.length > archiveVisibleCount && (
                        <TouchableOpacity
                          onPress={() => setArchiveVisibleCount((prev) => prev + 5)}
                          activeOpacity={0.85}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 6,
                            paddingVertical: 10,
                            borderRadius: 12,
                            backgroundColor: theme.infoSoft,
                            borderWidth: 1,
                            borderColor: theme.info,
                          }}
                        >
                          <Ionicons name="chevron-down" size={15} color={theme.infoStrong} />
                          <Text style={{ fontSize: 12, fontWeight: '800', color: theme.infoStrong }}>
                            {t('loadMoreReports')} ({activeReports.length - archiveVisibleCount})
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  );
                })()}
              </LinearGradient>
            </>
          ) : (
            /* ── 3. FREE USER CURIOSITY VIEW (MATCHES PRO HEADERS + BLURRED DETAILS) ── */
            <View style={{ gap: 14 }}>
              {/* 3A. Daily AI Evaluation Curiosity Preview */}
              <TouchableOpacity activeOpacity={0.9} onPress={() => navigate('Pro')}>
                <LinearGradient
                  colors={
                    isLightTheme
                      ? [theme.surfaceTint1, theme.surfaceTint1]
                      : ['rgba(22, 18, 62, 0.96)', 'rgba(9, 15, 36, 0.99)']
                  }
                  style={[styles.aiCoachingSection, { borderColor: theme.border }]}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                      <Ionicons name="sparkles" size={14} color={theme.successStrong} />
                      <Text style={[styles.proLabEyebrow, { color: theme.successStrong }]} numberOfLines={1}>
                        {t('dailyCoachEyebrow')}
                      </Text>
                    </View>
                    <ProBadge small label="PRO" />
                  </View>

                  <Text style={[styles.sectionHeading, { color: theme.textPrimary }]}>{t('dailyCoachTitle')}</Text>
                  <Text style={[styles.sectionSubHeading, { color: theme.textSecondary }]}>{t('dailyCoachSub')}</Text>

                  <View
                    style={{
                      backgroundColor: theme.surfaceVariant,
                      borderRadius: 14,
                      padding: 13,
                      borderWidth: 1,
                      borderColor: theme.border,
                      gap: 10,
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '800', color: theme.textPrimary }}>
                      {t('freeCoachPreviewTitle')}
                    </Text>
                    <GaussianBlurredText lines={2} width={255} lineHeight={14} accentColor={theme.accent} />
                  </View>

                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <View
                      style={{
                        flex: 1,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                        backgroundColor: theme.successSoft,
                        borderWidth: 1,
                        borderColor: theme.success,
                        paddingVertical: 10,
                        borderRadius: 12,
                      }}
                    >
                      <Ionicons name="lock-closed-outline" size={14} color={theme.successStrong} />
                      <Text style={{ fontSize: 12, fontWeight: '900', color: theme.successStrong }}>
                        {t('dailyDrillsBtn')}
                      </Text>
                    </View>
                    <View
                      style={{
                        flex: 1,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                        backgroundColor: theme.accentSoft,
                        borderWidth: 1,
                        borderColor: theme.accent,
                        paddingVertical: 10,
                        borderRadius: 12,
                      }}
                    >
                      <Ionicons name="lock-closed-outline" size={14} color={theme.accentStrong} />
                      <Text style={{ fontSize: 12, fontWeight: '900', color: theme.accentStrong }}>
                        {t('dailyVoiceBtn')}
                      </Text>
                    </View>
                  </View>
                </LinearGradient>
              </TouchableOpacity>

              {/* 3B. Coaching Reports Preview (Visible Recent Session Titles, Blurred Details Below) */}
              <LinearGradient
                colors={
                  isLightTheme
                    ? [theme.surfaceTint1, theme.surfaceTint1]
                    : ['rgba(19, 25, 56, 0.96)', 'rgba(9, 14, 31, 0.98)']
                }
                style={[styles.aiCoachingSection, { borderColor: theme.border }]}
              >
                <View style={{ gap: 3 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                      <Ionicons name="folder-open-outline" size={15} color={theme.warningStrong} />
                      <Text style={[styles.proLabEyebrow, { color: theme.warningStrong }]} numberOfLines={1}>
                        {t('reportArchiveEyebrow')}
                      </Text>
                    </View>
                    <ProBadge small label="PRO" onPress={() => navigate('Pro')} />
                  </View>
                  <Text style={[styles.sectionHeading, { color: theme.textPrimary }]}>{t('coachingReportsTitle')}</Text>
                  <Text style={[styles.sectionSubHeading, { color: theme.textSecondary }]}>{t('coachingReportsSub')}</Text>
                </View>

                {(() => {
                  const recentUserReports =
                    Array.isArray(telemetry.reportArchive) && telemetry.reportArchive.length > 0
                      ? telemetry.reportArchive.slice(0, 3)
                      : [
                          { id: 'free_prev_1', scenarioTitle: isTr ? 'Serbest Konuşma (İngilizce)' : 'Free Talk (English)', dateLabel: t('thisWeekTab') },
                          { id: 'free_prev_2', scenarioTitle: isTr ? 'Havalimanı & Otel Girişi' : 'Airport & Hotel Check-In', dateLabel: t('archivedSessionTag') },
                        ];
                  return (
                    <View style={{ gap: 10 }}>
                      {recentUserReports.map((rep, idx) => (
                        <TouchableOpacity
                          key={`free_rep_${rep.id || idx}_${idx}`}
                          style={[
                            styles.archiveReportCard,
                            { backgroundColor: theme.surface, borderColor: theme.border },
                          ]}
                          onPress={() => navigate('Pro')}
                          activeOpacity={0.88}
                        >
                          <View style={styles.archiveReportTopRow}>
                            <View style={{ flex: 1 }}>
                              <Text style={[styles.archiveDateTag, { color: theme.warningStrong }]}>
                                {rep.dateLabel || (rep.createdAt ? new Date(rep.createdAt).toLocaleDateString() : t('archivedSessionTag'))}
                              </Text>
                              <Text style={[styles.archiveReportTitle, { color: theme.textPrimary }]} numberOfLines={1}>
                                {rep.scenarioTitle}
                              </Text>
                            </View>
                            <Ionicons name="lock-closed" size={15} color={theme.warningStrong} />
                          </View>

                          <View style={{ marginTop: 4, gap: 6 }}>
                            <GaussianBlurredText lines={2} width={240} lineHeight={12} accentColor={theme.accent} />
                          </View>
                        </TouchableOpacity>
                      ))}
                    </View>
                  );
                })()}

                <TouchableOpacity
                  style={styles.shieldUnlockBtn}
                  onPress={() => navigate('Pro')}
                  activeOpacity={0.88}
                >
                  <View style={[styles.shieldUnlockGradient, { backgroundColor: theme.accent }]}>
                    <Ionicons name="sparkles" size={16} color={theme.onAccent} />
                    <Text style={[styles.shieldUnlockText, { color: theme.onAccent }]}>
                      {t('freeUnlockCoachCta')}
                    </Text>
                  </View>
                </TouchableOpacity>
              </LinearGradient>
            </View>
          )}
        </ScrollView>
      </View>

      {/* ── MODAL 1: DAILY AI QUESTIONS (GRAMMAR & VOCAB DRILLS) ── */}
      <Modal
        visible={activeLabModal === 'remedy'}
        transparent
        animationType="slide"
        onRequestClose={() => setActiveLabModal(null)}
      >
        <View style={[styles.modalBackdrop, isLightTheme && { backgroundColor: 'rgba(15, 23, 42, 0.45)' }]}>
          <View style={[styles.modalSheet, { backgroundColor: theme.surfaceSolid, borderColor: theme.borderStrong, maxHeight: '88%' }]}>
            <View style={styles.modalHeaderRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                <Ionicons name="fitness-outline" size={20} color={theme.successStrong} />
                <Text style={[styles.modalTitle, { color: theme.textPrimary }]} numberOfLines={1}>
                  {t('dailyDrillsBtn')} ({profile.cefr} → {profile.nextCefr})
                </Text>
              </View>
              <TouchableOpacity onPress={() => setActiveLabModal(null)}>
                <Ionicons name="close" size={22} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
              {[
                { key: 'all', label: isTr ? 'Tüm Beceriler' : 'All Skills' },
                { key: 'grammar', label: isTr ? 'Gramer & Yapı' : 'Grammar & Structure' },
                { key: 'vocab', label: isTr ? 'Kelime & Kalıplar' : 'Vocabulary & Collocations' },
                { key: 'speaking', label: isTr ? 'Konuşma İfadesi' : 'Spoken Register' },
              ].map((cat) => {
                const active = drillCategory === cat.key;
                return (
                  <TouchableOpacity
                    key={cat.key}
                    onPress={() => {
                      setDrillCategory(cat.key);
                      setDrillIdx(0);
                      setDrillPicked(null);
                    }}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                      borderRadius: 9,
                      backgroundColor: active ? theme.successSoft : theme.surfaceVariant,
                      borderWidth: 1,
                      borderColor: active ? theme.success : theme.border,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: '800',
                        color: active ? theme.successStrong : theme.textSecondary,
                      }}
                    >
                      {cat.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <ScrollView style={{ maxHeight: 460 }} showsVerticalScrollIndicator={false}>
              {(() => {
                const currentDrill = personalRemedyQuestions[drillIdx] || personalRemedyQuestions[0];
                if (!currentDrill) return null;
                return (
                  <View style={{ gap: 12, paddingBottom: 10 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <View style={[styles.drillSourceBadge, { backgroundColor: theme.successSoft, borderColor: theme.success }]}>
                        <Text style={[styles.drillSourceText, { color: theme.successStrong }]}>{currentDrill.sourceTag}</Text>
                      </View>
                      <Text style={{ fontSize: 11, fontWeight: '800', color: theme.textSecondary }}>
                        {drillIdx + 1}/{personalRemedyQuestions.length} • {isTr ? 'Doğru' : 'Score'}: {drillCorrectCount}
                      </Text>
                    </View>

                    <TappableText
                      text={currentDrill.prompt}
                      baseStyle={[styles.drillPromptText, { color: theme.textPrimary }]}
                      neonColor={theme.accentStrong || '#38bdf8'}
                      onWordPress={(word, ctx) => setLookupState({ visible: true, word, context: ctx })}
                    />

                    <View style={{ gap: 8 }}>
                      {(currentDrill.options || []).map((opt, oIdx) => {
                        const isPicked = drillPicked === opt;
                        const isRight = opt === currentDrill.correct;
                        const showState = Boolean(drillPicked);
                        return (
                          <TouchableOpacity
                            key={`opt_${oIdx}`}
                            disabled={showState}
                            onPress={() => {
                              setDrillPicked(opt);
                              if (isRight) setDrillCorrectCount((c) => c + 1);
                            }}
                            style={[
                              styles.drillOptionBtn,
                              { backgroundColor: theme.surfaceVariant, borderColor: theme.border },
                              showState && isRight && { borderColor: theme.success, backgroundColor: theme.successSoft },
                              showState && isPicked && !isRight && { borderColor: theme.danger, backgroundColor: theme.dangerSoft },
                            ]}
                          >
                            <Text style={[styles.drillOptionText, { color: theme.textPrimary }]}>{opt}</Text>
                            {showState && isRight && <Ionicons name="checkmark-circle" size={18} color={theme.successStrong} />}
                            {showState && isPicked && !isRight && <Ionicons name="close-circle" size={18} color={theme.dangerStrong} />}
                          </TouchableOpacity>
                        );
                      })}
                    </View>

                    {drillPicked && (
                      <View style={[styles.drillExplainBox, { backgroundColor: theme.surfaceVariant, borderColor: theme.warning }]}>
                        <Text style={[styles.drillExplainText, { color: theme.textPrimary }]}>
                          {currentDrill.explanation}
                        </Text>
                        <TouchableOpacity
                          style={[styles.drillNextBtn, { backgroundColor: theme.accent }]}
                          onPress={() => {
                            if (drillIdx + 1 < personalRemedyQuestions.length) {
                              setDrillIdx((i) => i + 1);
                              setDrillPicked(null);
                            } else {
                              setActiveLabModal(null);
                            }
                          }}
                        >
                          <Text style={[styles.drillNextBtnText, { color: theme.onAccent }]}>
                            {drillIdx + 1 < personalRemedyQuestions.length
                              ? (isTr ? 'Sonraki Soru' : 'Next Question')
                              : (isTr ? 'Alıştırmayı Bitir' : 'Finish Practice')}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                );
              })()}
            </ScrollView>
          </View>
        </View>

        <WordLookupModal
          visible={lookupState.visible}
          word={lookupState.word}
          contextSentence={lookupState.context}
          saveOnlyMode={!drillPicked}
          useInline={true}
          onClose={() => setLookupState({ visible: false, word: '', context: '' })}
        />
      </Modal>

      {/* ── MODAL 2: SENTENCE UPGRADER ── */}
      <Modal
        visible={activeLabModal === 'rephrase'}
        transparent
        animationType="slide"
        onRequestClose={() => setActiveLabModal(null)}
      >
        <View style={[styles.modalBackdrop, isLightTheme && { backgroundColor: 'rgba(15, 23, 42, 0.45)' }]}>
          <View style={[styles.modalSheet, { backgroundColor: theme.surfaceSolid, borderColor: theme.borderStrong, maxHeight: '88%' }]}>
            <View style={styles.modalHeaderRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                <Ionicons name="sparkles" size={20} color={theme.infoStrong} />
                <Text style={[styles.modalTitle, { color: theme.textPrimary }]} numberOfLines={1}>
                  {t('sentenceUpgraderBtn')} ({profile.cefr} → {profile.nextCefr})
                </Text>
              </View>
              <TouchableOpacity onPress={() => setActiveLabModal(null)}>
                <Ionicons name="close" size={22} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>

            <View style={[styles.rephraseInputRow, { backgroundColor: theme.surfaceVariant, borderColor: theme.borderStrong }]}>
              <TextInput
                value={customPhraseInput}
                onChangeText={setCustomPhraseInput}
                placeholder={isTr ? 'Yükseltmek istediğin İngilizce cümleyi yaz...' : 'Type a sentence to upgrade...'}
                placeholderTextColor={theme.textMuted}
                style={[styles.rephraseInput, { color: theme.textPrimary }]}
              />
              <TouchableOpacity
                onPress={handleAnalyzeCustomSentence}
                disabled={loadingCustomAi || !customPhraseInput.trim()}
                style={{
                  backgroundColor: theme.accent,
                  paddingHorizontal: 11,
                  paddingVertical: 7,
                  borderRadius: 9,
                  opacity: !customPhraseInput.trim() ? 0.55 : 1,
                }}
              >
                <Text style={{ fontSize: 11.5, fontWeight: '800', color: theme.onAccent }}>
                  {loadingCustomAi ? '...' : (isTr ? 'Yükselt' : 'Upgrade')}
                </Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 440 }} showsVerticalScrollIndicator={false}>
              <View style={{ gap: 12, paddingBottom: 14 }}>
                {rephraseItems.map((item, idx) => (
                  <View key={`rep_${idx}`} style={[styles.rephraseCard, { backgroundColor: theme.surfaceVariant, borderColor: theme.border }]}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <Text style={[styles.rephraseSourceTag, { color: theme.infoStrong }]} numberOfLines={1}>
                        {String(item.source || '').toUpperCase()}
                      </Text>
                      <TouchableOpacity
                        onPress={() => speakWord(item.nativeUpgrade, 'en')}
                        style={[styles.speakMiniBtn, { backgroundColor: theme.successSoft }]}
                      >
                        <Ionicons name="volume-medium-outline" size={13} color={theme.successStrong} />
                        <Text style={[styles.speakMiniText, { color: theme.successStrong }]}>{isTr ? 'Dinle' : 'Listen'}</Text>
                      </TouchableOpacity>
                    </View>
                    <TappableText
                      text={item.userSaid}
                      baseStyle={[styles.rephraseOriginalText, { color: theme.dangerStrong }]}
                      neonColor={theme.dangerStrong || '#f43f5e'}
                      onWordPress={(word, ctx) => setLookupState({ visible: true, word, context: ctx })}
                    />
                    <TappableText
                      text={`${profile.nextCefr}: "${item.nativeUpgrade}"`}
                      baseStyle={[styles.rephraseNativeText, { color: theme.successStrong }]}
                      neonColor={theme.successStrong || '#34d399'}
                      onWordPress={(word, ctx) => setLookupState({ visible: true, word, context: ctx })}
                    />
                    {!!item.keyPoint && (
                      <View style={styles.idiomHighlightRow}>
                        <Ionicons name="bulb-outline" size={13} color={theme.warningStrong} />
                        <Text style={[styles.idiomHighlightText, { color: theme.warningStrong }]}>{item.keyPoint}</Text>
                      </View>
                    )}
                    {!!item.why && <Text style={[styles.rephraseWhyText, { color: theme.textSecondary }]}>{item.why}</Text>}
                  </View>
                ))}
              </View>
            </ScrollView>
          </View>
        </View>

        <WordLookupModal
          visible={lookupState.visible}
          word={lookupState.word}
          contextSentence={lookupState.context}
          useInline={true}
          onClose={() => setLookupState({ visible: false, word: '', context: '' })}
        />
      </Modal>

      {/* ── MODAL 2B: DAILY EVALUATION DETAILS (RECENT MISTAKES & GAPS) ── */}
      <Modal
        visible={dailyEvalDetailModal}
        transparent
        animationType="slide"
        onRequestClose={() => setDailyEvalDetailModal(false)}
      >
        <View style={[styles.modalBackdrop, isLightTheme && { backgroundColor: 'rgba(15, 23, 42, 0.45)' }]}>
          <View style={[styles.modalSheet, { backgroundColor: theme.surfaceSolid, borderColor: theme.borderStrong, maxHeight: '88%' }]}>
            <View style={styles.modalHeaderRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                <Ionicons name="analytics-outline" size={20} color={theme.accentStrong} />
                <Text style={[styles.modalTitle, { color: theme.textPrimary }]} numberOfLines={1}>
                  {t('recentActivityMistakes')}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setDailyEvalDetailModal(false)}>
                <Ionicons name="close" size={22} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 450 }} showsVerticalScrollIndicator={false}>
              {(() => {
                const visibleScenarioMistakes = (telemetry.scenarioMistakes || []).filter(
                  (m) => m?.skill !== 'reading' && m?.skill !== 'listening'
                );
                const visibleQuizMistakes = telemetry.quizMistakes || [];
                const visibleGapMistakes = telemetry.gapFillMistakes || [];
                const hasAny =
                  visibleScenarioMistakes.length > 0 ||
                  visibleQuizMistakes.length > 0 ||
                  visibleGapMistakes.length > 0;

                const grammarFocusCounts = {};
                visibleScenarioMistakes.forEach((m) => {
                  const cat = m.category ? getCategoryLabelTr(m.category) : (isTr ? 'Gramer & Cümle Yapısı' : 'Grammar & Structure');
                  grammarFocusCounts[cat] = (grammarFocusCounts[cat] || 0) + 1;
                });
                const topGrammarTopics = Object.entries(grammarFocusCounts)
                  .sort((a, b) => b[1] - a[1])
                  .slice(0, 2)
                  .map(([k]) => k);
                const vocabCount = visibleQuizMistakes.length + visibleGapMistakes.length;

                const getRuleExamples = (catKey, correctedText) => {
                  const k = String(catKey || '').toLowerCase();
                  if (k.includes('modal') || k.includes('deduction')) {
                    return [
                      'She must have left early because her desk is empty.',
                      'You should have told me before making that decision.',
                    ];
                  }
                  if (k.includes('present_perfect') || k.includes('tense')) {
                    return [
                      'I have worked on this project since Monday.',
                      'By the time we arrived, the meeting had already started.',
                    ];
                  }
                  if (k.includes('conditional')) {
                    return [
                      'If I had known earlier, I would have helped you.',
                      'If you practice daily, your fluency will improve quickly.',
                    ];
                  }
                  if (k.includes('passive')) {
                    return [
                      'The report was submitted before the deadline.',
                      'New features are being tested by the team.',
                    ];
                  }
                  if (k.includes('vocab') || k.includes('collocation')) {
                    return [
                      'Thanks for your advice; it helped me solve the issue.',
                      'We need to make a clear decision before Friday.',
                    ];
                  }
                  if (correctedText && correctedText.split(/\s+/).length >= 4) {
                    return [`Örnek kullanım: "${correctedText}"`];
                  }
                  return [
                    'Could you clarify what you mean by that?',
                    'I would appreciate your feedback on this draft.',
                  ];
                };

                return (
                  <View style={{ gap: 10, paddingBottom: 12 }}>
                    {!hasAny ? (
                      <View style={[styles.drillExplainBox, { backgroundColor: theme.surfaceVariant, borderColor: theme.border }]}>
                        <Text style={{ fontSize: 12.5, color: theme.textSecondary, lineHeight: 18 }}>
                          {t('dailyNoMistakesYet')}
                        </Text>
                      </View>
                    ) : (
                      <View style={[styles.drillExplainBox, { backgroundColor: theme.accentSoft, borderColor: theme.accent }]}>
                        <Text style={{ fontSize: 11.5, fontWeight: '800', color: theme.accentStrong, marginBottom: 4 }}>
                          {isTr ? 'Eksik & Odak Analizi' : 'Focus Diagnosis'}
                        </Text>
                        {topGrammarTopics.length > 0 && (
                          <Text style={{ fontSize: 12, color: theme.textPrimary, lineHeight: 17 }}>
                            {isTr
                              ? `• Gramer Odağı: ${topGrammarTopics.join(', ')} konularında tekrar yapmalısın.`
                              : `• Grammar Focus: Review ${topGrammarTopics.join(', ')}.`}
                          </Text>
                        )}
                        {vocabCount > 0 && (
                          <Text style={{ fontSize: 12, color: theme.textPrimary, lineHeight: 17, marginTop: 2 }}>
                            {isTr
                              ? `• Kelime Odağı: ${profile.cefr} → ${profile.nextCefr} seviye aktif kelime dağarcığını güçlendirmelisin (${vocabCount} kelime hatası).`
                              : `• Vocabulary Focus: Strengthen your ${profile.cefr} → ${profile.nextCefr} active vocabulary (${vocabCount} missed words).`}
                          </Text>
                        )}
                      </View>
                    )}

                    {visibleScenarioMistakes.slice(0, 6).map((m, idx) => {
                      const topicLabel = m.category
                        ? getCategoryLabelTr(m.category)
                        : (m.scenarioTitle || m.source || (isTr ? 'Gramer & İfade' : 'Grammar & Phrasing'));
                      const examples = getRuleExamples(m.category, m.corrected);
                      return (
                        <View
                          key={`det_sm_${idx}`}
                          style={[styles.rephraseCard, { gap: 5, backgroundColor: theme.surfaceVariant, borderColor: theme.border }]}
                        >
                          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                            <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, backgroundColor: theme.dangerSoft, flexShrink: 1 }}>
                              <Text style={{ fontSize: 10, fontWeight: '700', color: theme.dangerStrong }} numberOfLines={1}>
                                {topicLabel}{m.level ? ` • ${m.level}` : ''}
                              </Text>
                            </View>
                            {!!m.corrected && (
                              <TouchableOpacity
                                onPress={() => speakWord(m.corrected, 'en')}
                                style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 7, backgroundColor: theme.successSoft }}
                              >
                                <Ionicons name="volume-medium-outline" size={12} color={theme.successStrong} />
                                <Text style={{ fontSize: 10.5, fontWeight: '600', color: theme.successStrong }}>{isTr ? 'Dinle' : 'Listen'}</Text>
                              </TouchableOpacity>
                            )}
                          </View>
                          <TappableText
                            text={m.original}
                            baseStyle={[styles.rephraseOriginalText, { color: theme.dangerStrong }]}
                            neonColor={theme.dangerStrong || '#f43f5e'}
                            onWordPress={(word, ctx) => setLookupState({ visible: true, word, context: ctx })}
                          />
                          {!!m.userAnswer && m.userAnswer !== m.original && (
                            <Text style={{ fontSize: 11.5, color: theme.textSecondary }}>
                              {t('quizYourAnswerLabel')}: {m.userAnswer}
                            </Text>
                          )}
                          <TappableText
                            text={m.corrected}
                            baseStyle={[styles.rephraseNativeText, { color: theme.successStrong }]}
                            neonColor={theme.successStrong || '#34d399'}
                            onWordPress={(word, ctx) => setLookupState({ visible: true, word, context: ctx })}
                          />
                          {!!m.explanation && (
                            <Text style={[styles.rephraseWhyText, { color: theme.textSecondary }]}>
                              {m.explanation}
                            </Text>
                          )}
                          {examples.length > 0 && (
                            <View style={{ marginTop: 3, paddingTop: 5, borderTopWidth: 1, borderTopColor: theme.border, gap: 2 }}>
                              <Text style={{ fontSize: 10.5, fontWeight: '700', color: theme.accentStrong }}>
                                {isTr ? 'Örnek Kullanımlar:' : 'Examples:'}
                              </Text>
                              {examples.map((ex, exIdx) => (
                                <TappableText
                                  key={`ex_${idx}_${exIdx}`}
                                  text={`• ${ex}`}
                                  baseStyle={{ fontSize: 11.5, color: theme.textPrimary, lineHeight: 16 }}
                                  neonColor={theme.accentStrong || '#38bdf8'}
                                  onWordPress={(word, ctx) => setLookupState({ visible: true, word, context: ctx })}
                                />
                              ))}
                            </View>
                          )}
                        </View>
                      );
                    })}

                    {visibleQuizMistakes.slice(0, 4).map((q, idx) => (
                      <View
                        key={`det_qm_${idx}`}
                        style={[styles.rephraseCard, { gap: 4, backgroundColor: theme.surfaceVariant, borderColor: theme.border }]}
                      >
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                          <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, backgroundColor: theme.warningSoft }}>
                            <Text style={{ fontSize: 10, fontWeight: '700', color: theme.warningStrong }}>
                              {isTr ? `Kelime Eksiği • ${profile.nextCefr}` : `Vocabulary Gap • ${profile.nextCefr}`}
                            </Text>
                          </View>
                          <TouchableOpacity
                            onPress={() => speakWord(q.word, 'en')}
                            style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 7, backgroundColor: theme.infoSoft }}
                          >
                            <Ionicons name="volume-medium-outline" size={12} color={theme.infoStrong} />
                            <Text style={{ fontSize: 10.5, fontWeight: '600', color: theme.infoStrong }}>{isTr ? 'Dinle' : 'Listen'}</Text>
                          </TouchableOpacity>
                        </View>
                        <Text style={[styles.rephraseNativeText, { color: theme.textPrimary }]}>
                          {q.word} — {q.correctAnswer || q.meaning}
                        </Text>
                        {!!q.userAnswer && (
                          <Text style={[styles.rephraseWhyText, { color: theme.textSecondary }]}>
                            {t('quizYourAnswerLabel')}: {q.userAnswer}
                          </Text>
                        )}
                      </View>
                    ))}

                    {visibleGapMistakes.slice(0, 4).map((q, idx) => (
                      <View
                        key={`det_gf_${idx}`}
                        style={[styles.rephraseCard, { gap: 4, backgroundColor: theme.surfaceVariant, borderColor: theme.border }]}
                      >
                        <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, backgroundColor: theme.accentSoft, alignSelf: 'flex-start' }}>
                          <Text style={{ fontSize: 10, fontWeight: '700', color: theme.accentStrong }}>
                            {isTr ? `Bağlam & Kelime • ${profile.nextCefr}` : `Context & Vocab • ${profile.nextCefr}`}
                          </Text>
                        </View>
                        <Text style={[styles.rephraseNativeText, { color: theme.textPrimary }]}>
                          {q.word} — {q.correctAnswer || q.meaning}
                        </Text>
                        {!!q.userAnswer && (
                          <Text style={[styles.rephraseWhyText, { color: theme.textSecondary }]}>
                            {t('quizYourAnswerLabel')}: {q.userAnswer}
                          </Text>
                        )}
                      </View>
                    ))}
                  </View>
                );
              })()}
            </ScrollView>

            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
              <TouchableOpacity
                style={{
                  flex: 1,
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 4,
                  backgroundColor: theme.successSoft,
                  borderWidth: 1,
                  borderColor: theme.success,
                  paddingVertical: 10,
                  paddingHorizontal: 6,
                  borderRadius: 12,
                }}
                onPress={() => {
                  setDailyEvalDetailModal(false);
                  setDrillIdx(0);
                  setDrillPicked(null);
                  setDrillCorrectCount(0);
                  setActiveLabModal('remedy');
                }}
              >
                <Ionicons name="fitness-outline" size={17} color={theme.successStrong} />
                <Text style={{ fontSize: 11, fontWeight: '700', color: theme.successStrong, textAlign: 'center' }} numberOfLines={1}>
                  {t('dailyDrillsBtn')}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={{
                  flex: 1,
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 4,
                  backgroundColor: theme.accentSoft,
                  borderWidth: 1,
                  borderColor: theme.accent,
                  paddingVertical: 10,
                  paddingHorizontal: 6,
                  borderRadius: 12,
                }}
                onPress={() => {
                  setDailyEvalDetailModal(false);
                  handleLaunchWeaknessRoleplay();
                }}
              >
                <Ionicons name="mic-outline" size={17} color={theme.accentStrong} />
                <Text style={{ fontSize: 11, fontWeight: '700', color: theme.accentStrong, textAlign: 'center' }} numberOfLines={1}>
                  {t('dailyVoiceBtn')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        <WordLookupModal
          visible={lookupState.visible}
          word={lookupState.word}
          contextSentence={lookupState.context}
          useInline={true}
          onClose={() => setLookupState({ visible: false, word: '', context: '' })}
        />
      </Modal>

      {/* ── MODAL 3: ARCHIVED SESSION REPORT CARD INSPECTOR ── */}
      <Modal
        visible={Boolean(selectedReportDetail)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedReportDetail(null)}
      >
        <View style={[styles.modalBackdrop, isLightTheme && { backgroundColor: 'rgba(15, 23, 42, 0.45)' }]}>
          <View style={[styles.modalSheet, { backgroundColor: theme.surfaceSolid, borderColor: theme.borderStrong, maxHeight: '92%' }]}>
            <View style={styles.modalHeaderRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, marginRight: 10 }}>
                <Ionicons name="ribbon" size={20} color={theme.warningStrong} />
                <Text style={[styles.modalTitle, { color: theme.textPrimary }]} numberOfLines={1}>
                  {selectedReportDetail?.scenarioTitle || (isTr ? 'Oturum Raporu' : 'Session Report')}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setSelectedReportDetail(null)} style={{ padding: 2, flexShrink: 0 }}>
                <Ionicons name="close" size={22} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 510 }} showsVerticalScrollIndicator={false}>
              {selectedReportDetail && (() => {
                const fl = Number(selectedReportDetail.fluencyScore || 64);
                const gr = Number(selectedReportDetail.grammarScore || 66);
                const lex = Math.min(96, Math.max(22, Math.round((fl + gr) * 0.48 + 6)));
                const pron = Math.min(95, Math.max(28, Math.round(fl * 0.92 + 5)));
                const nat = Math.min(96, Math.max(24, Math.round((fl + gr + lex) / 3)));

                const reportMistakes =
                  Array.isArray(selectedReportDetail.mistakes) && selectedReportDetail.mistakes.length > 0
                    ? selectedReportDetail.mistakes
                    : [];

                return (
                  <View style={{ gap: 14, paddingBottom: 14 }}>
                    {/* 1. Skill Breakdown */}
                    <View
                      style={{
                        backgroundColor: theme.surfaceVariant,
                        borderRadius: 16,
                        padding: 13,
                        borderWidth: 1,
                        borderColor: theme.border,
                        gap: 8,
                      }}
                    >
                      <Text style={{ fontSize: 10.5, fontWeight: '900', color: theme.infoStrong, letterSpacing: 0.7 }}>
                        {isTr ? 'OTURUM PERFORMANS ANALİZİ' : 'SESSION PERFORMANCE BREAKDOWN'} ({selectedReportDetail.level || `${profile.cefr} → ${profile.nextCefr}`})
                      </Text>
                      {[
                        { label: isTr ? 'Konuşma Akıcılığı & Ritim' : 'Speaking Fluency & Rhythm', val: fl, color: theme.successStrong },
                        { label: isTr ? 'Gramer & Cümle Doğruluğu' : 'Grammar & Syntax Accuracy', val: gr, color: theme.infoStrong },
                        { label: isTr ? `${profile.nextCefr} Kelime Çeşitliliği` : `${profile.nextCefr} Vocabulary Precision`, val: lex, color: theme.warningStrong },
                        { label: isTr ? 'Telaffuz & Netlik' : 'Pronunciation & Clarity', val: pron, color: theme.accentStrong },
                        { label: isTr ? 'Doğal İfade Skoru' : 'Natural Phrasing Score', val: nat, color: theme.accent },
                      ].map((dim) => (
                        <View key={dim.label} style={{ gap: 3 }}>
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                            <Text style={{ fontSize: 11.5, fontWeight: '700', color: theme.textPrimary }}>{dim.label}</Text>
                            <Text style={{ fontSize: 11.5, fontWeight: '900', color: dim.color }}>{dim.val}%</Text>
                          </View>
                          <View style={{ height: 5, borderRadius: 3, backgroundColor: theme.surface, overflow: 'hidden' }}>
                            <View style={{ width: `${dim.val}%`, height: '100%', backgroundColor: dim.color, borderRadius: 3 }} />
                          </View>
                        </View>
                      ))}
                    </View>

                    {/* 0. Session Overview Metrics Strip */}
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <View style={[styles.drillExplainBox, { flex: 1, paddingVertical: 8, alignItems: 'center', backgroundColor: theme.surfaceVariant, borderColor: theme.border }]}>
                        <Text style={{ fontSize: 15, fontWeight: '900', color: theme.infoStrong }}>
                          {selectedReportDetail.turnsCount || (selectedReportDetail.transcript || []).length || 1}
                        </Text>
                        <Text style={{ fontSize: 10, fontWeight: '700', color: theme.textSecondary }}>
                          {isTr ? 'TUR' : 'TURNS'}
                        </Text>
                      </View>
                      <View style={[styles.drillExplainBox, { flex: 1, paddingVertical: 8, alignItems: 'center', backgroundColor: theme.surfaceVariant, borderColor: theme.border }]}>
                        <Text style={{ fontSize: 15, fontWeight: '900', color: theme.successStrong }}>
                          {selectedReportDetail.totalWords || selectedReportDetail.tasksDone || (isTr ? 'Tamam' : 'Done')}
                        </Text>
                        <Text style={{ fontSize: 10, fontWeight: '700', color: theme.textSecondary }}>
                          {selectedReportDetail.totalWords ? (isTr ? 'KELİME' : 'WORDS') : (isTr ? 'SONUÇ' : 'RESULT')}
                        </Text>
                      </View>
                      <View style={[styles.drillExplainBox, { flex: 1, paddingVertical: 8, alignItems: 'center', backgroundColor: theme.surfaceVariant, borderColor: theme.border }]}>
                        <Text style={{ fontSize: 12, fontWeight: '900', color: theme.warningStrong }}>
                          {selectedReportDetail.createdAt
                            ? new Date(selectedReportDetail.createdAt).toLocaleDateString(isTr ? 'tr-TR' : 'en-US', { month: 'short', day: 'numeric' })
                            : (isTr ? 'Yakın' : 'Recent')}
                        </Text>
                        <Text style={{ fontSize: 10, fontWeight: '700', color: theme.textSecondary }}>
                          {isTr ? 'TARİH' : 'DATE'}
                        </Text>
                      </View>
                    </View>

                    {!!selectedReportDetail.aiCoachNote && (
                      <View style={[styles.drillExplainBox, { backgroundColor: theme.surfaceVariant, borderColor: theme.border }]}>
                        <Text style={{ fontSize: 11, fontWeight: '900', color: theme.successStrong, marginBottom: 4 }}>
                          {isTr ? 'AI KOÇ OTURUM ÖZETİ' : 'AI COACH SESSION SUMMARY'}
                        </Text>
                        <Text style={[styles.drillExplainText, { color: theme.textPrimary, marginBottom: 0 }]}>
                          {selectedReportDetail.aiCoachNote}
                        </Text>
                      </View>
                    )}

                    {Array.isArray(selectedReportDetail.strengths) && selectedReportDetail.strengths.length > 0 && (
                      <View style={[styles.drillExplainBox, { backgroundColor: theme.surfaceVariant, borderColor: theme.success }]}>
                        <Text style={{ fontSize: 11, fontWeight: '900', color: theme.successStrong, marginBottom: 4 }}>
                          {isTr ? 'ÖNE ÇIKAN GÜÇLÜ YÖNLER' : 'KEY STRENGTHS OBSERVED'}
                        </Text>
                        {selectedReportDetail.strengths.map((st, sIdx) => (
                          <Text key={`st_${sIdx}`} style={[styles.drillExplainText, { color: theme.textPrimary, marginBottom: 2 }]}>
                            • {st}
                          </Text>
                        ))}
                      </View>
                    )}

                    {Array.isArray(selectedReportDetail.transcript) && selectedReportDetail.transcript.length > 0 && (
                      <View style={[styles.drillExplainBox, { backgroundColor: theme.surfaceVariant, borderColor: theme.border, gap: 6 }]}>
                        <Text style={{ fontSize: 11, fontWeight: '900', color: theme.infoStrong }}>
                          {isTr ? 'KONUŞMA DÖKÜMÜ' : 'CONVERSATION TRANSCRIPT'} ({selectedReportDetail.transcript.length})
                        </Text>
                        {selectedReportDetail.transcript.map((line, lIdx) => (
                          <View key={`tr_${lIdx}`} style={{ gap: 2 }}>
                            <Text style={{ fontSize: 11, fontWeight: '800', color: line.sender === 'You' || line.sender === 'Sen' ? theme.successStrong : theme.infoStrong }}>
                              {line.sender === 'Sen' || line.sender === 'You' ? (isTr ? 'Sen' : 'You') : line.sender}:
                            </Text>
                            <TappableText
                              text={line.text}
                              baseStyle={{
                                fontSize: 12,
                                color: line.sender === 'You' || line.sender === 'Sen' ? theme.textPrimary : theme.textSecondary,
                                lineHeight: 17,
                              }}
                              neonColor={theme.accentStrong || '#38bdf8'}
                              onWordPress={(word, ctx) => setLookupState({ visible: true, word, context: ctx })}
                            />
                          </View>
                        ))}
                      </View>
                    )}

                    {Array.isArray(selectedReportDetail.sampleUserSentences) &&
                      selectedReportDetail.sampleUserSentences.length > 0 &&
                      !(Array.isArray(selectedReportDetail.transcript) && selectedReportDetail.transcript.length > 0) && (
                        <View style={[styles.drillExplainBox, { backgroundColor: theme.surfaceVariant, borderColor: theme.border, gap: 5 }]}>
                          <Text style={{ fontSize: 11, fontWeight: '900', color: theme.infoStrong }}>
                            {isTr ? 'BU OTURUMDA KURDUĞUN CÜMLELER' : 'YOUR SPOKEN SENTENCES IN THIS SESSION'}
                          </Text>
                          {selectedReportDetail.sampleUserSentences.map((s, sIdx) => (
                            <TappableText
                              key={`su_${sIdx}`}
                              text={`• ${s}`}
                              baseStyle={{ fontSize: 12, color: theme.textPrimary, lineHeight: 17 }}
                              neonColor={theme.accentStrong || '#38bdf8'}
                              onWordPress={(word, ctx) => setLookupState({ visible: true, word, context: ctx })}
                            />
                          ))}
                        </View>
                      )}

                    {/* 2. Sentence Corrections / Wrong Words */}
                    <Text style={{ fontSize: 13.5, fontWeight: '900', color: theme.textPrimary }}>
                      {selectedReportDetail.activityType === 'quiz' || selectedReportDetail.activityType === 'gapfill'
                        ? `${isTr ? 'Yanlış Yapılan Kelimeler ve Anlamları' : 'Missed Words & Meanings'} (${reportMistakes.length})`
                        : `${isTr ? 'Bu Oturumdaki Cümle Düzeltmeleri' : 'Sentence Corrections in This Session'} (${reportMistakes.length})`}
                    </Text>

                    {reportMistakes.length === 0 ? (
                      <View style={[styles.drillExplainBox, { backgroundColor: theme.successSoft, borderColor: theme.success }]}>
                        <Text style={{ fontSize: 12.5, fontWeight: '700', color: theme.successStrong }}>
                          ✓ {isTr ? 'Bu oturumda kayda değer bir hata tespit edilmedi.' : 'No mistakes were flagged in this specific session.'}
                        </Text>
                      </View>
                    ) : null}

                    {reportMistakes.map((m, idx) => {
                      const isQuizRep =
                        selectedReportDetail.activityType === 'quiz' ||
                        selectedReportDetail.activityType === 'gapfill';
                      if (isQuizRep) {
                        const targetWord = m.word || m.corrected || m.correctAnswer || '';
                        const wordMeaning = m.meaning || m.corrected || m.correctAnswer || '';
                        return (
                          <View
                            key={`arch_q_${idx}`}
                            style={[styles.rephraseCard, { gap: 6, backgroundColor: theme.surfaceVariant, borderColor: theme.border }]}
                          >
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                              <Text style={{ fontSize: 15, fontWeight: '900', color: theme.infoStrong }}>{targetWord}</Text>
                              <TouchableOpacity
                                onPress={() => speakWord(targetWord, 'en')}
                                style={[styles.speakMiniBtn, { backgroundColor: theme.successSoft }]}
                                activeOpacity={0.8}
                              >
                                <Ionicons name="volume-high-outline" size={14} color={theme.successStrong} />
                                <Text style={[styles.speakMiniText, { color: theme.successStrong }]}>{isTr ? 'Dinle' : 'Listen'}</Text>
                              </TouchableOpacity>
                            </View>
                            <Text style={{ fontSize: 13, fontWeight: '700', color: theme.successStrong }}>
                              {isTr ? 'Anlamı:' : 'Meaning:'} {wordMeaning}
                            </Text>
                            {!!(m.userAnswer || m.original) && (
                              <Text style={{ fontSize: 11.5, color: theme.dangerStrong }}>
                                {isTr ? 'Seçimin:' : 'Your choice:'} {m.userAnswer || m.original}
                              </Text>
                            )}
                          </View>
                        );
                      }

                      const shadowKey = `${selectedReportDetail.id}_${idx}`;
                      const isPracticing = shadowingIdx === shadowKey;
                      const isBusy = shadowingBusyKey === shadowKey;
                      const shadowResult = shadowingScoredMap[shadowKey];
                      const shadowErr = shadowingErrorMap[shadowKey];

                      return (
                        <View
                          key={`arch_m_${idx}`}
                          style={[styles.rephraseCard, { gap: 8, backgroundColor: theme.surfaceVariant, borderColor: theme.border }]}
                        >
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                            <Text style={{ fontSize: 9.5, fontWeight: '900', color: theme.warningStrong, letterSpacing: 0.6 }}>
                              {isTr ? 'DÜZELTME' : 'CORRECTION'} #{idx + 1} • {profile.cefr} → {profile.nextCefr}
                            </Text>
                            {shadowResult && (
                              <View
                                style={{
                                  backgroundColor: theme.successSoft,
                                  paddingHorizontal: 8,
                                  paddingVertical: 2,
                                  borderRadius: 6,
                                  borderWidth: 1,
                                  borderColor: theme.success,
                                }}
                              >
                                <Text style={{ fontSize: 10, fontWeight: '900', color: theme.successStrong }}>
                                  ✓ {shadowResult.score}% {isTr ? 'Telaffuz Uyumu' : 'Accent Match'}
                                </Text>
                              </View>
                            )}
                          </View>

                          <TappableText
                            text={m.original}
                            baseStyle={[styles.rephraseOriginalText, { color: theme.dangerStrong }]}
                            neonColor={theme.dangerStrong || '#f43f5e'}
                            onWordPress={(word, ctx) => setLookupState({ visible: true, word, context: ctx })}
                          />
                          <TappableText
                            text={m.corrected}
                            baseStyle={[styles.rephraseNativeText, { color: theme.successStrong }]}
                            neonColor={theme.successStrong || '#34d399'}
                            onWordPress={(word, ctx) => setLookupState({ visible: true, word, context: ctx })}
                          />

                          {!!m.explanation && (
                            <Text style={[styles.rephraseWhyText, { color: theme.textSecondary }]}>
                              {isTr ? 'Neden:' : 'Why:'} {m.explanation}
                            </Text>
                          )}

                          {!!shadowErr && (
                            <Text style={{ fontSize: 11.5, fontWeight: '800', color: theme.dangerStrong }}>
                              ⚠️ {shadowErr}
                            </Text>
                          )}

                          {!!shadowResult && (
                            <View
                              style={{
                                backgroundColor: theme.surface,
                                padding: 9,
                                borderRadius: 10,
                                borderWidth: 1,
                                borderColor: theme.success,
                              }}
                            >
                              <Text style={{ fontSize: 11, fontWeight: '800', color: theme.successStrong }}>
                                {isTr ? 'Duyulan:' : 'Heard:'} "{shadowResult.transcript}"
                              </Text>
                              <Text style={{ fontSize: 11, color: theme.textSecondary, marginTop: 2 }}>
                                {shadowResult.feedback}
                              </Text>
                            </View>
                          )}

                          <View style={{ flexDirection: 'row', gap: 8 }}>
                            <TouchableOpacity
                              style={[styles.speakMiniBtn, { backgroundColor: theme.infoSoft, paddingVertical: 6, paddingHorizontal: 10 }]}
                              onPress={() => speakWord(m.corrected, 'en')}
                            >
                              <Ionicons name="volume-medium-outline" size={14} color={theme.infoStrong} />
                              <Text style={[styles.speakMiniText, { color: theme.infoStrong }]}>
                                {isTr ? 'Dinle' : 'Listen'}
                              </Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                              style={[
                                styles.speakMiniBtn,
                                {
                                  flex: 1,
                                  justifyContent: 'center',
                                  paddingVertical: 6,
                                  backgroundColor: isPracticing ? theme.dangerSoft : theme.accentSoft,
                                  borderWidth: 1,
                                  borderColor: isPracticing ? theme.danger : theme.accent,
                                },
                              ]}
                              onPress={() => handleToggleShadowPractice(shadowKey, m.corrected)}
                            >
                              <Ionicons
                                name={isPracticing ? 'stop-circle' : 'mic'}
                                size={14}
                                color={isPracticing ? theme.dangerStrong : theme.accentStrong}
                              />
                              <Text
                                style={[
                                  styles.speakMiniText,
                                  { color: isPracticing ? theme.dangerStrong : theme.accentStrong },
                                ]}
                              >
                                {isBusy
                                  ? (isTr ? 'Ses Analiz Ediliyor...' : 'Analyzing Voice...')
                                  : isPracticing
                                    ? (isTr ? 'Bitince Dokun' : 'Tap When Finished')
                                    : shadowResult
                                      ? (isTr ? 'Tekrar Sesli Söyle' : 'Practice Voice Again')
                                      : (isTr ? 'Sesli Tekrar Et' : 'Speak Out Loud')}
                              </Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      );
                    })}
                  </View>
                );
              })()}
            </ScrollView>
          </View>
        </View>

        <WordLookupModal
          visible={lookupState.visible}
          word={lookupState.word}
          contextSentence={lookupState.context}
          useInline={true}
          onClose={() => setLookupState({ visible: false, word: '', context: '' })}
        />
      </Modal>

      {/* ── MODAL 4B: 1-TIME FREE PLACEMENT TEST INFORMATIVE PROMPT ── */}
      <Modal
        visible={freePlacementInviteModal}
        transparent
        animationType="fade"
        onRequestClose={() => setFreePlacementInviteModal(false)}
      >
        <View style={[styles.modalBackdrop, isLightTheme && { backgroundColor: 'rgba(15, 23, 42, 0.45)' }]}>
          <View style={[styles.modalSheet, { backgroundColor: theme.surfaceSolid, borderColor: theme.borderStrong, padding: 20, gap: 14 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  backgroundColor: theme.successSoft,
                  borderWidth: 1,
                  borderColor: theme.success,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons name="compass" size={20} color={theme.successStrong} />
              </View>
              <Text style={[styles.modalTitle, { color: theme.textPrimary, flex: 1 }]}>{t('freePlacementModalTitle')}</Text>
            </View>

            <Text style={{ fontSize: 13.5, color: theme.textSecondary, lineHeight: 20 }}>
              {t('freePlacementModalDesc')}
            </Text>

            <TouchableOpacity
              activeOpacity={0.88}
              onPress={() => {
                setFreePlacementInviteModal(false);
                setPlacementModalVisible(true);
              }}
              style={{ borderRadius: 12, overflow: 'hidden', marginTop: 4 }}
            >
              <View
                style={{
                  backgroundColor: theme.accent,
                  paddingVertical: 13,
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexDirection: 'row',
                  gap: 8,
                  borderRadius: 12,
                }}
              >
                <Ionicons name="sparkles" size={16} color={theme.onAccent} />
                <Text style={{ fontSize: 14, fontWeight: '900', color: theme.onAccent }}>
                  {t('freePlacementStartBtn')}
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => setFreePlacementInviteModal(false)}
              style={{ paddingVertical: 10, alignItems: 'center' }}
            >
              <Text style={{ fontSize: 13, fontWeight: '700', color: theme.textSecondary }}>
                {t('freePlacementLaterBtn')}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ── MODAL 4: 4-SKILL PLACEMENT ASSESSMENT MODAL ── */}
      {placementTest}

      <LearnedWordsModal
        visible={learnedModalVisible}
        onClose={() => setLearnedModalVisible(false)}
      />

      {/* Wrong Words Review Modal */}
      <Modal
        visible={wrongWordsModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setWrongWordsModalVisible(false)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(2, 6, 23, 0.78)',
            justifyContent: 'flex-end',
          }}
        >
          <View
            style={{
              backgroundColor: theme.surface,
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              borderTopWidth: 1,
              borderColor: theme.border,
              padding: 18,
              maxHeight: '78%',
              gap: 12,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View>
                <Text style={{ fontSize: 17, fontWeight: '900', color: theme.textPrimary }}>
                  {isTr ? 'Yanlış Yapılan Kelimeler' : 'Missed Words'} ({wrongWords.length})
                </Text>
                <Text style={{ fontSize: 12, color: theme.textSecondary, marginTop: 2 }}>
                  {isTr
                    ? 'Test ve eşleştirmelerde hatalı yaptığın kelimeler'
                    : 'Words you missed in quizzes and matching'}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setWrongWordsModalVisible(false)} style={{ padding: 4 }}>
                <Ionicons name="close-circle" size={26} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>

            {wrongWords.length === 0 ? (
              <View style={{ paddingVertical: 32, alignItems: 'center', gap: 8 }}>
                <Ionicons name="checkmark-circle-outline" size={38} color={theme.successStrong} />
                <Text style={{ fontSize: 14, fontWeight: '700', color: theme.textPrimary }}>
                  {isTr ? 'Henüz yanlış kelime yok' : 'No missed words yet'}
                </Text>
              </View>
            ) : (
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
                {wrongWords.map((item) => (
                  <View
                    key={`wrong_${item.key || item.word}`}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      backgroundColor: theme.surfaceVariant,
                      borderRadius: 14,
                      padding: 12,
                      borderWidth: 1,
                      borderColor: theme.border,
                      gap: 10,
                    }}
                  >
                    <View style={{ flex: 1, gap: 3 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <Text style={{ fontSize: 15, fontWeight: '800', color: theme.textPrimary }}>
                          {item.word}
                        </Text>
                        {Boolean(item.cefr) && (
                          <View
                            style={{
                              paddingHorizontal: 6,
                              paddingVertical: 1,
                              borderRadius: 6,
                              backgroundColor: theme.accentSoft,
                            }}
                          >
                            <Text style={{ fontSize: 10, fontWeight: '800', color: theme.accentStrong }}>
                              {item.cefr}
                            </Text>
                          </View>
                        )}
                        {Number(item.count) > 1 && (
                          <Text style={{ fontSize: 10.5, fontWeight: '800', color: theme.warningStrong }}>
                            ×{item.count}
                          </Text>
                        )}
                      </View>
                      {Boolean(item.meaning) && (
                        <Text style={{ fontSize: 13, color: theme.textSecondary }}>
                          {item.meaning}
                        </Text>
                      )}
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <TouchableOpacity
                        onPress={() => speakWord(item.enWord || item.word, 'en')}
                        style={{
                          padding: 8,
                          borderRadius: 10,
                          backgroundColor: theme.accentSoft,
                        }}
                      >
                        <Ionicons name="volume-medium-outline" size={17} color={theme.accentStrong} />
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => removeWrongWord?.(item.key || item.word)}
                        style={{
                          padding: 8,
                          borderRadius: 10,
                          backgroundColor: theme.successSoft,
                        }}
                      >
                        <Ionicons name="checkmark" size={17} color={theme.successStrong} />
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      <WordLookupModal
        visible={lookupState.visible}
        word={lookupState.word}
        contextSentence={lookupState.context}
        onClose={() => setLookupState({ visible: false, word: '', context: '' })}
      />

      <ProgressAuditModals
        selectedSkillDetail={selectedSkillDetail}
        onCloseSkillDetail={() => setSelectedSkillDetail(null)}
        levelAuditModal={levelAuditModal}
        onCloseLevelAudit={() => setLevelAuditModal(false)}
        telemetry={telemetry}
        knownWords={knownWords}
        profile={profile}
        placementState={placementState}
        isTr={isTr}
        t={t}
        navigate={navigate}
      />
    </LinearGradient>
  );
}
const styles = StyleSheet.create({
      container: {
        flex: 1,
      },
      scrollContent: {
        padding: 16,
        paddingBottom: 42,
        gap: 16,
      },
      heroChartCard: {
        borderRadius: 24,
        padding: 16,
        borderWidth: 1,
        borderColor: 'rgba(52, 211, 153, 0.35)',
        gap: 12,
      },
      heroTopRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
      },
      liveTagPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: 'rgba(16, 185, 129, 0.14)',
        borderWidth: 1,
        borderColor: 'rgba(52, 211, 153, 0.35)',
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 999,
      },
      livePulseDot: {
        width: 7,
        height: 7,
        borderRadius: 3.5,
        backgroundColor: '#34d399',
      },
      liveTagText: {
        fontSize: 9.5,
        fontWeight: '900',
        color: '#34d399',
        letterSpacing: 0.7,
      },
      wordCountBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        backgroundColor: 'rgba(56, 189, 248, 0.14)',
        borderWidth: 1,
        borderColor: 'rgba(56, 189, 248, 0.32)',
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 999,
      },
      wordCountBadgeText: {
        fontSize: 11,
        fontWeight: '800',
        color: '#7dd3fc',
      },
      levelSummaryRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
      },
      weekTransitionRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
      },
      pastWeekPill: {
        backgroundColor: 'rgba(30, 41, 59, 0.85)',
        borderRadius: 10,
        paddingHorizontal: 9,
        paddingVertical: 4,
        borderWidth: 1,
        borderColor: 'rgba(148, 163, 184, 0.25)',
        alignItems: 'center',
      },
      pastWeekLabel: {
        fontSize: 8.5,
        fontWeight: '800',
        color: '#94a3b8',
      },
      pastWeekCefr: {
        fontSize: 16,
        fontWeight: '900',
        color: '#cbd5e1',
      },
      thisWeekPill: {
        backgroundColor: 'rgba(16, 185, 129, 0.18)',
        borderRadius: 10,
        paddingHorizontal: 11,
        paddingVertical: 4,
        borderWidth: 1,
        borderColor: '#34d399',
        alignItems: 'center',
      },
      thisWeekLabel: {
        fontSize: 8.5,
        fontWeight: '900',
        color: '#34d399',
      },
      thisWeekCefr: {
        fontSize: 18,
        fontWeight: '900',
        color: '#ffffff',
      },
      currentLevelTitle: {
        fontSize: 13,
        fontWeight: '800',
        color: '#e2e8f0',
        marginTop: 6,
      },
      freeBlurredHeaderBox: {
        width: 170,
        minHeight: 44,
        borderRadius: 12,
        overflow: 'hidden',
        backgroundColor: 'rgba(13, 20, 40, 0.92)',
        justifyContent: 'center',
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderWidth: 1,
        borderColor: 'rgba(148, 163, 184, 0.22)',
      },
      freeBlurredBadgeBox: {
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 9,
        backgroundColor: 'rgba(16, 185, 129, 0.14)',
        borderWidth: 1,
        borderColor: 'rgba(52, 211, 153, 0.28)',
      },
      freeLowerVaultWrap: {
        position: 'relative',
        marginTop: -6,
        borderRadius: 24,
        overflow: 'hidden',
      },
      freeGhostCardsRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginBottom: -38,
        paddingHorizontal: 4,
      },
      freeGhostCard: {
        width: '48.5%',
        height: 76,
        borderRadius: 18,
        backgroundColor: 'rgba(16, 23, 47, 0.7)',
        padding: 12,
        justifyContent: 'center',
      },
      freeVaultGradientBox: {
        paddingTop: 18,
        paddingBottom: 14,
        paddingHorizontal: 4,
        borderRadius: 24,
      },
      growthRightBox: {
        alignItems: 'flex-end',
      },
      growthGreenBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: '#34d399',
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 9,
      },
      growthGreenText: {
        fontSize: 11.5,
        fontWeight: '900',
        color: '#042f1a',
      },
      growthSubText: {
        fontSize: 10.5,
        color: '#94a3b8',
        marginTop: 4,
        fontWeight: '600',
      },
      chartStage: {
        height: 186,
        width: '100%',
        position: 'relative',
        alignItems: 'center',
        justifyContent: 'center',
      },
      chartTouchOverlay: {
        ...StyleSheet.absoluteFillObject,
        flexDirection: 'row',
        paddingLeft: 30,
      },
      chartTouchCol: {
        flex: 1,
        height: '100%',
      },
      pointInspectorBar: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        backgroundColor: 'rgba(15, 23, 42, 0.82)',
        borderRadius: 14,
        padding: 10,
        borderWidth: 1,
        borderColor: 'rgba(52, 211, 153, 0.28)',
      },
      inspectorCefrBadge: {
        width: 36,
        height: 36,
        borderRadius: 10,
        backgroundColor: 'rgba(52, 211, 153, 0.18)',
        borderWidth: 1,
        borderColor: '#34d399',
        alignItems: 'center',
        justifyContent: 'center',
      },
      inspectorCefrText: {
        fontSize: 14,
        fontWeight: '900',
        color: '#34d399',
      },
      inspectorWeekTitle: {
        fontSize: 12.5,
        fontWeight: '800',
        color: '#ffffff',
      },
      inspectorSummary: {
        fontSize: 11,
        color: '#94a3b8',
        marginTop: 1,
      },
      milestoneWrap: {
        gap: 5,
      },
      milestoneHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
      },
      milestoneLabel: {
        fontSize: 11.5,
        fontWeight: '700',
        color: '#cbd5e1',
      },
      milestonePct: {
        fontSize: 12,
        fontWeight: '900',
        color: '#34d399',
      },
      milestoneTrack: {
        height: 7,
        borderRadius: 4,
        backgroundColor: 'rgba(255, 255, 255, 0.08)',
        overflow: 'hidden',
      },
      milestoneFill: {
        height: '100%',
        borderRadius: 4,
      },
      sectionTitleWrap: {
        paddingHorizontal: 2,
      },
      sectionHeading: {
        fontSize: 16.5,
        fontWeight: '900',
        color: '#ffffff',
        letterSpacing: -0.2,
      },
      sectionSubHeading: {
        fontSize: 11.5,
        color: '#94a3b8',
        marginTop: 2,
        lineHeight: 16,
      },
      skillsGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        rowGap: 10,
      },
      skillCard: {
        width: '48.5%',
        backgroundColor: 'rgba(16, 23, 47, 0.92)',
        borderRadius: 18,
        padding: 13,
        borderWidth: 1,
        borderColor: 'rgba(148, 163, 184, 0.2)',
        gap: 4,
      },
      skillCardTop: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 3,
      },
      skillIconBadge: {
        width: 30,
        height: 30,
        borderRadius: 9,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
      },
      skillGrowthPill: {
        paddingHorizontal: 7,
        paddingVertical: 2.5,
        borderRadius: 6,
      },
      skillGrowthText: {
        fontSize: 9.5,
        fontWeight: '900',
      },
      skillTitle: {
        fontSize: 13,
        fontWeight: '800',
        color: '#ffffff',
      },
      skillSubtitle: {
        fontSize: 10.5,
        color: '#94a3b8',
      },
      skillBottomRow: {
        flexDirection: 'row',
        alignItems: 'flex-end',
        justifyContent: 'space-between',
        marginTop: 6,
      },
      skillScoreNum: {
        fontSize: 21,
        fontWeight: '900',
        color: '#ffffff',
      },
      skillScoreMax: {
        fontSize: 12,
        fontWeight: '700',
        color: '#64748b',
      },
      aiCoachingSection: {
        borderRadius: 24,
        padding: 16,
        borderWidth: 1,
        borderColor: 'rgba(168, 85, 247, 0.42)',
        gap: 12,
      },
      aiCoachingHeader: {
        flexDirection: 'row',
        alignItems: 'flex-start',
      },
      proLabEyebrow: {
        fontSize: 10,
        fontWeight: '900',
        color: '#34d399',
        letterSpacing: 0.8,
      },
      labActionCard: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        padding: 13,
        borderRadius: 18,
        backgroundColor: 'rgba(15, 23, 42, 0.84)',
        borderWidth: 1,
        borderColor: 'rgba(148, 163, 184, 0.2)',
      },
      labIconBox: {
        width: 44,
        height: 44,
        borderRadius: 14,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
      },
      labTagRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 2,
      },
      labTagText: {
        fontSize: 9.5,
        fontWeight: '900',
        letterSpacing: 0.6,
      },
      labCardTitle: {
        fontSize: 13.5,
        fontWeight: '800',
        color: '#ffffff',
      },
      labCardDesc: {
        fontSize: 11.5,
        color: '#94a3b8',
        lineHeight: 16,
        marginTop: 2,
      },
      labStartPill: {
        paddingHorizontal: 11,
        paddingVertical: 7,
        borderRadius: 10,
      },
      labStartPillText: {
        fontSize: 11.5,
        fontWeight: '900',
        color: '#04131a',
      },

      // Free User Progressive Blur Shield (Top slight hint -> Middle & Bottom 100% opaque blurred glass)
      freeProgressiveBlurShield: {
        ...StyleSheet.absoluteFillObject,
        justifyContent: 'flex-end',
      },
      shieldBlurZone: {
        position: 'absolute',
        top: 125,
        left: 0,
        right: 0,
        bottom: 0,
        overflow: 'hidden',
        justifyContent: 'center',
        paddingHorizontal: 18,
      },
      shieldBlurredBackdrop: {
        ...StyleSheet.absoluteFillObject,
        width: '100%',
        height: '100%',
        opacity: 0.45,
      },
      shieldCenterWrap: {
        width: '100%',
        alignItems: 'center',
      },
      shieldLockCard: {
        width: '100%',
        borderRadius: 24,
        padding: 20,
        borderWidth: 1.5,
        borderColor: 'rgba(168, 85, 247, 0.55)',
        alignItems: 'center',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 14 },
        shadowOpacity: 0.65,
        shadowRadius: 24,
        elevation: 14,
      },
      shieldLockIconCircle: {
        width: 54,
        height: 54,
        borderRadius: 27,
        backgroundColor: 'rgba(251, 191, 36, 0.16)',
        borderWidth: 1.5,
        borderColor: 'rgba(251, 191, 36, 0.45)',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 10,
      },
      shieldTitle: {
        fontSize: 18,
        fontWeight: '900',
        color: '#ffffff',
        textAlign: 'center',
        letterSpacing: -0.3,
        marginTop: 4,
      },
      shieldDesc: {
        fontSize: 12.5,
        color: '#cbd5e1',
        textAlign: 'center',
        lineHeight: 18,
        marginTop: 8,
        marginBottom: 14,
      },
      shieldPerksList: {
        width: '100%',
        gap: 8,
        marginBottom: 16,
        backgroundColor: 'rgba(15, 23, 42, 0.72)',
        padding: 12,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: 'rgba(148, 163, 184, 0.18)',
      },
      shieldPerkRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
      },
      shieldPerkText: {
        flex: 1,
        fontSize: 12,
        fontWeight: '700',
        color: '#e2e8f0',
      },
      shieldUnlockBtn: {
        width: '100%',
        borderRadius: 14,
        overflow: 'hidden',
      },
      shieldUnlockGradient: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        paddingVertical: 14,
        borderRadius: 14,
      },
      shieldUnlockText: {
        fontSize: 14,
        fontWeight: '900',
        color: '#04131a',
      },

      // Modals for Pro Coaching Labs
      modalBackdrop: {
        flex: 1,
        backgroundColor: 'rgba(2, 6, 23, 0.82)',
        justifyContent: 'center',
        padding: 18,
      },
      modalSheet: {
        backgroundColor: '#0f172a',
        borderRadius: 24,
        padding: 18,
        borderWidth: 1,
        borderColor: 'rgba(52, 211, 153, 0.38)',
      },
      modalHeaderRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 12,
      },
      modalTitle: {
        flex: 1,
        fontSize: 15,
        fontWeight: '900',
        color: '#ffffff',
      },
      drillSourceBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        alignSelf: 'flex-start',
        backgroundColor: 'rgba(16, 185, 129, 0.14)',
        borderWidth: 1,
        borderColor: 'rgba(52, 211, 153, 0.35)',
        paddingHorizontal: 9,
        paddingVertical: 4,
        borderRadius: 8,
      },
      drillSourceText: {
        fontSize: 10,
        fontWeight: '900',
        color: '#34d399',
      },
      drillPromptText: {
        fontSize: 14,
        fontWeight: '800',
        color: '#ffffff',
        lineHeight: 20,
      },
      drillOptionBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        padding: 13,
        borderRadius: 14,
        backgroundColor: 'rgba(30, 41, 59, 0.85)',
        borderWidth: 1,
        borderColor: 'rgba(148, 163, 184, 0.22)',
      },
      drillOptionCorrect: {
        borderColor: '#34d399',
        backgroundColor: 'rgba(16, 185, 129, 0.18)',
      },
      drillOptionWrong: {
        borderColor: '#f43f5e',
        backgroundColor: 'rgba(244, 63, 94, 0.18)',
      },
      drillOptionText: {
        flex: 1,
        fontSize: 13,
        fontWeight: '700',
        color: '#f1f5f9',
      },
      drillExplainBox: {
        backgroundColor: 'rgba(15, 23, 42, 0.9)',
        borderRadius: 14,
        padding: 12,
        borderWidth: 1,
        borderColor: 'rgba(251, 191, 36, 0.35)',
      },
      drillExplainText: {
        fontSize: 12,
        color: '#e2e8f0',
        lineHeight: 17,
        marginBottom: 10,
      },
      drillNextBtn: {
        backgroundColor: '#34d399',
        paddingVertical: 11,
        borderRadius: 11,
        alignItems: 'center',
      },
      drillNextBtnText: {
        fontSize: 13,
        fontWeight: '900',
        color: '#042f1a',
      },
      rephraseInputRow: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(30, 41, 59, 0.9)',
        borderRadius: 12,
        borderWidth: 1,
        borderColor: 'rgba(56, 189, 248, 0.35)',
        paddingHorizontal: 12,
        marginBottom: 12,
      },
      rephraseInput: {
        flex: 1,
        paddingVertical: 10,
        color: '#ffffff',
        fontSize: 13,
      },
      rephraseCard: {
        backgroundColor: 'rgba(30, 41, 59, 0.78)',
        borderRadius: 16,
        padding: 12,
        borderWidth: 1,
        borderColor: 'rgba(56, 189, 248, 0.25)',
        gap: 5,
      },
      rephraseSourceTag: {
        flex: 1,
        fontSize: 9.5,
        fontWeight: '900',
        color: '#38bdf8',
        letterSpacing: 0.6,
      },
      speakMiniBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: 'rgba(16, 185, 129, 0.16)',
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 8,
      },
      speakMiniText: {
        fontSize: 10.5,
        fontWeight: '800',
        color: '#34d399',
      },
      rephraseOriginalText: {
        fontSize: 12,
        color: '#94a3b8',
        fontStyle: 'italic',
      },
      rephraseNativeText: {
        fontSize: 13,
        fontWeight: '800',
        color: '#ffffff',
        lineHeight: 18,
      },
      idiomHighlightRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        marginTop: 2,
      },
      idiomHighlightText: {
        fontSize: 11.5,
        fontWeight: '800',
        color: '#fde68a',
      },
      rephraseWhyText: {
        fontSize: 11,
        color: '#cbd5e1',
        lineHeight: 15.5,
      },
      archiveFilterRow: {
        flexDirection: 'row',
        backgroundColor: 'rgba(15, 23, 42, 0.85)',
        borderRadius: 12,
        padding: 3,
        borderWidth: 1,
        borderColor: 'rgba(148, 163, 184, 0.2)',
      },
      archiveFilterBtn: {
        flex: 1,
        paddingVertical: 7,
        borderRadius: 9,
        alignItems: 'center',
      },
      archiveFilterBtnActive: {
        backgroundColor: '#34d399',
      },
      archiveFilterText: {
        fontSize: 11.5,
        fontWeight: '800',
        color: '#94a3b8',
      },
      archiveFilterTextActive: {
        color: '#042f1a',
      },
      archiveReportCard: {
        backgroundColor: 'rgba(15, 23, 42, 0.85)',
        borderRadius: 18,
        padding: 14,
        borderWidth: 1,
        borderColor: 'rgba(148, 163, 184, 0.22)',
        gap: 8,
      },
      archiveReportTopRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
      },
      archiveDateTag: {
        fontSize: 10,
        fontWeight: '800',
        color: '#fbbf24',
        letterSpacing: 0.4,
      },
      archiveReportTitle: {
        fontSize: 14,
        fontWeight: '800',
        color: '#ffffff',
        marginTop: 2,
      },
      archiveCefrChip: {
        backgroundColor: 'rgba(52, 211, 153, 0.16)',
        borderWidth: 1,
        borderColor: '#34d399',
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 10,
      },
      archiveCefrText: {
        fontSize: 12,
        fontWeight: '900',
        color: '#34d399',
      },
      archiveMetricsRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 6,
      },
      archiveMetricPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: 'rgba(30, 41, 59, 0.9)',
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: 'rgba(148, 163, 184, 0.16)',
      },
      archiveMetricText: {
        fontSize: 11,
        fontWeight: '700',
        color: '#e2e8f0',
      },
      archivePreviewNote: {
        fontSize: 11.5,
        color: '#cbd5e1',
        lineHeight: 16,
      },
      archiveOpenRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingTop: 6,
        borderTopWidth: 1,
        borderTopColor: 'rgba(255, 255, 255, 0.07)',
      },
      archiveOpenText: {
        fontSize: 11.5,
        fontWeight: '800',
        color: '#34d399',
      },
    });
