// src/screens/VideoCallScreen.js - Görev Tabanlı Sesli/Görüntülü Roleplay (Firebase AI / Gemini 2.5 Flash)
import React, { useState, useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  View,
  Text,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  Image,
  ScrollView,
  ActivityIndicator,
  Modal,
  Platform,
  AppState,
  Alert,
  Dimensions
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useAuth } from '../context/AuthContext';
import { useNav } from '../context/NavigationContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Header from '../components/Header';
import PracticeTrialBanner from '../components/PracticeTrialBanner';
import PracticeAccessModal from '../components/PracticeAccessModal';
import { SpotlightOverlay, measureRectInWindow } from '../components/SpotlightTour';
import ProBadge from '../components/ProBadge';
import ProAuraBackground from '../components/ProAuraBackground';
import TappableText from '../components/TappableText';
import WordLookupModal from '../components/WordLookupModal';
import MascotTipBanner from '../components/MascotTipBanner';
import LinguaMascot from '../components/LinguaMascot';
import AdInterstitialModal from '../components/AdInterstitialModal';
import { speakWord, stopSpeech, isSpeechPlayingAsync, resetSpeechSessionLock } from '../services/speech';
import AIService from '../services/aiService';
import { useNetworkQuality } from '../services/networkQuality';
import TelemetryService from '../services/telemetryService';
import { SCENARIOS } from '../data/scenarios';
import Storage from '../services/storage';
import { getUserAvatar } from '../utils/avatar';
import {
  useAudioRecorder,
  useAudioRecorderState,
  setAudioModeAsync,
  RecordingPresets,
  requestRecordingPermissionsAsync
} from 'expo-audio';
import * as FileSystem from 'expo-file-system/legacy';
import * as Speech from 'expo-speech';
import {
  CEFR_LEVELS,
  CEFR_SPEECH_RATES,
  FREE_TALK_GREETINGS,
  FREE_TALK_HELPERS,
  UNIVERSAL_HELPER_PHRASES,
} from '../features/videocall/utils/voiceConstants';
import { computeRealisticSessionScores as computeRealisticSessionScoresPure } from '../features/videocall/utils/sessionScoring';
import HintModal from '../features/videocall/components/HintModal';
import { useIsDesktop } from '../hooks/useWebLayout';
import ScenariosPage, { ScenarioForm } from '../web/pages/ScenariosPage';
import ScenarioTalk from '../web/pages/ScenarioTalk';
import { AiRetry, QuietNote, SupportNote } from '../components/AiRetry';
import { aiFailedText, retryLabel, farewellMore, farewellText, supportLink, supportText } from '../services/aiNotes';
import GentleEnd from '../components/GentleEnd';
import { languageOf } from '../services/ai/safety.js';
import useSupport from '../hooks/useSupport';

export default function VideoCallScreen() {
  const {
    user,
    isPro,
    userCefr = 'B1',
    nextCefr = 'B2',
    freeTalkRemaining,
    FREE_LIMITS,
    recordStreakActivity,
    practiceTrialRemaining = 4,
    practiceTrialLimit = 4,
    consumePracticeTrial,
    syncPracticeTrialFromPayload,
    refreshPracticeTrialStatus,
  } = useAuth();
  const { goBack, navigate, replaceParams, screenParams } = useNav();
  const { t, nativeLang, effectiveUiLang, languages } = useLanguage();
  const isTr = effectiveUiLang === 'tr';
  const { getPageTheme } = useTheme();
  const theme = getPageTheme('VideoCall');
  const insets = useSafeAreaInsets();

  // Aktif Senaryo: Kullanıcı seçmeden otomatik başlamaz (screenParams.scenarioIdx gelirse o seçilir)
  const isDesktop = useIsDesktop(); // [web]
  const wantedId = screenParams?.scenarioId || ''; // [web] /senaryolar/<id>
  const wantedIdx = wantedId ? SCENARIOS.findIndex((s) => s.id === wantedId) : -1;
  const initialIdx = typeof screenParams?.scenarioIdx === 'number' ? screenParams.scenarioIdx : wantedIdx >= 0 ? wantedIdx : null;
  const [selectedScenarioIdx, setSelectedScenarioIdx] = useState(initialIdx);
  const [customScenario, setCustomScenario] = useState(null);
  const resetToList = () => (replaceParams ? replaceParams({}) : navigate('VideoCall'));
  const [savedCustomScenarios, setSavedCustomScenarios] = useState([]);
  const [customBuilderModal, setCustomBuilderModal] = useState(wantedId === 'yeni' && isPro);
  const [builderError, setBuilderError] = useState(''); // [web]
  const [creatingCustomScenario, setCreatingCustomScenario] = useState(false);
  const [customRoleInput, setCustomRoleInput] = useState('');
  const [customSettingInput, setCustomSettingInput] = useState('');
  const [customGoalInput, setCustomGoalInput] = useState('');

  // Practice lobby Spotlight & scroll-down arrow state
  const lobbyScrollRef = useRef(null);
  const apiKeyBtnRef = useRef(null);
  const mentorCardRef = useRef(null);
  const freeTalkCardRef = useRef(null);
  const scenariosBlockRef = useRef(null);
  const [practiceSpotSteps, setPracticeSpotSteps] = useState([]);
  const [practiceSpotVisible, setPracticeSpotVisible] = useState(false);
  const [hasScrolledLobby, setHasScrolledLobby] = useState(false);
  const lobbyArrowAnim = useRef(new Animated.Value(0)).current;
  const scenario =
    selectedScenarioIdx === 'custom' && customScenario
      ? customScenario
      : selectedScenarioIdx !== null && typeof selectedScenarioIdx === 'number'
        ? SCENARIOS[selectedScenarioIdx]
        : SCENARIOS[0];

  useEffect(() => {
    Storage.getUserCustomScenarios(user?.username)
      .then((list) => {
        setSavedCustomScenarios(Array.isArray(list) ? list : []);
        if (!wantedId || wantedId === 'yeni' || wantedIdx >= 0) return;
        const own = (list || []).find((s) => s.id === wantedId);
        if (own) {
          setCustomScenario(own);
          setSelectedScenarioIdx('custom');
        } else {
          resetToList();
        }
      })
      .catch(() => { });
  }, [user?.username]);

  useEffect(() => {
    if (isDesktop || selectedScenarioIdx !== null || hasScrolledLobby) {
      lobbyArrowAnim.setValue(0);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(lobbyArrowAnim, {
          toValue: 8,
          duration: 580,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(lobbyArrowAnim, {
          toValue: 0,
          duration: 580,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [selectedScenarioIdx, hasScrolledLobby]);

  useEffect(() => {
    if (typeof screenParams?.scenarioIdx === 'number') {
      setSelectedScenarioIdx(screenParams.scenarioIdx);
    } else if (screenParams?.customScenarioObj) {
      setCustomScenario(screenParams.customScenarioObj);
      setSelectedScenarioIdx('custom');
    }
  }, [screenParams?.scenarioIdx, screenParams?.customScenarioObj]);

  const [callActive, setCallActive] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [conversation, setConversation] = useState([]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [isMuted, setIsMuted] = useState(false);

  // Görev Takibi (Mission Objectives - varsayılan kapalı ki ekran sade olsun)
  const [completedTaskIds, setCompletedTaskIds] = useState([]);
  const [sessionTasks, setSessionTasks] = useState(scenario.tasks || []);
  const [isTasksExpanded, setIsTasksExpanded] = useState(false);
  const [allUserMistakes, setAllUserMistakes] = useState([]);
  const [gentleEnd, setGentleEnd] = useState(false); // [web] the end of a hard talk, instead of the report
  const [allTasksCompleted, setAllTasksCompleted] = useState(false);
  const [continuedAfterDone, setContinuedAfterDone] = useState(false);
  const targetPracticeLang = nativeLang === 'en' ? 'tr' : 'en';
  const [freeTalkLevel, setFreeTalkLevel] = useState(userCefr || 'B1');
  const [freeTalkLang, setFreeTalkLang] = useState(targetPracticeLang);
  const [ftLangModal, setFtLangModal] = useState(false);

  useEffect(() => {
    setFreeTalkLang(targetPracticeLang);
    freeTalkLangRef.current = targetPracticeLang;
  }, [targetPracticeLang]);

  useEffect(() => {
    if (userCefr && CEFR_LEVELS.includes(userCefr)) {
      setFreeTalkLevel(userCefr);
      freeTalkLevelRef.current = userCefr;
    }
  }, [userCefr]);

  // Modallar
  const [hintModalTask, setHintModalTask] = useState(null);
  const [scenarioModal, setScenarioModal] = useState(false);
  const [reportModal, setReportModal] = useState(false);

  // Tek ve ana mikrofon durumu & Gerçek Ses Tanıma (Speech-to-Text)
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [micStatusMsg, setMicStatusMsg] = useState(null);
  const [unanswered, setUnanswered] = useState(null); // [web] { id, text } or { recording } that the AI did not answer
  const support = useSupport(); // [web]

  // Groq API Key Zorunluluk & Ayar Modalı
  const [groqChecked, setGroqChecked] = useState(false);
  const [apiKeyModal, setApiKeyModal] = useState(false);
  const [accessDirectKey, setAccessDirectKey] = useState(false);
  const [keyHintSpotSteps, setKeyHintSpotSteps] = useState([]);
  const [keyHintSpotVisible, setKeyHintSpotVisible] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [savedApiKey, setSavedApiKey] = useState('');
  const [savingKey, setSavingKey] = useState(false);
  const [testingKey, setTestingKey] = useState(false);
  const [keyTestStatus, setKeyTestStatus] = useState(null);
  const hasValidGroqKey = Boolean(savedApiKey && savedApiKey.startsWith('gsk_'));
  const showTrialUi = !isPro && !hasValidGroqKey;
  const hasTrialOrAccess = isPro || hasValidGroqKey || practiceTrialRemaining > 0;

  useEffect(() => {
    if (groqChecked && showTrialUi && refreshPracticeTrialStatus) {
      refreshPracticeTrialStatus().catch(() => { });
    }
  }, [groqChecked, showTrialUi]);

  useEffect(() => {
    if (isDesktop || !groqChecked || selectedScenarioIdx !== null || customBuilderModal) {
      return undefined;
    }
    let active = true;
    Storage.get('@lingua_practice_spotlight_done_v1', false)
      .then((done) => {
        if (!active || done) return;
        lobbyScrollRef.current?.scrollTo?.({ y: 0, animated: false });
        setTimeout(async () => {
          if (!active) return;
          const [mentorRect, freeRect, scenRect] = await Promise.all([
            measureRectInWindow(mentorCardRef.current),
            measureRectInWindow(freeTalkCardRef.current),
            measureRectInWindow(scenariosBlockRef.current),
          ]);
          if (!active) return;
          const winH = Dimensions.get('window').height;
          const clipTabTop = winH - Math.max(insets.bottom, Platform.OS === 'ios' ? 24 : 28) - 66;
          const built = [];
          if (mentorRect) {
            built.push({
              key: 'prac_mentor',
              icon: 'school-outline',
              label: t('spotMentorLabel'),
              tip: t('spotMentorTip'),
              accent: theme.accentStrong || '#f472b6',
              rect: mentorRect,
              placement: 'below',
            });
          }
          if (freeRect) {
            built.push({
              key: 'prac_freetalk',
              icon: 'mic-outline',
              label: t('spotFreeTalkLabel'),
              tip: t('spotFreeTalkTip'),
              accent: '#38bdf8',
              rect: freeRect,
              placement: 'auto',
            });
          }
          if (scenRect) {
            built.push({
              key: 'prac_scenarios',
              icon: 'layers-outline',
              label: t('spotScenariosLabel'),
              tip: t('spotScenariosTip'),
              accent: '#34d399',
              rect: scenRect,
              clipBottom: clipTabTop,
              placement: 'above',
              showScrollArrow: true,
            });
          }
          if (built.length > 0) {
            setPracticeSpotSteps(built);
            setPracticeSpotVisible(true);
          }
        }, 420);
      })
      .catch(() => { });
    return () => {
      active = false;
    };
  }, [groqChecked, hasValidGroqKey, isPro, selectedScenarioIdx, customBuilderModal]);

  const showPostExhaustionKeySpotlight = async () => {
    if (isDesktop) return;
    const alreadyDone = await Storage.get('@lingua_key_after_exhausted_done_v1', false).catch(() => false);
    if (alreadyDone || isPro || hasValidGroqKey) {
      await Storage.remove('@lingua_key_after_exhausted_pending_v1').catch(() => { });
      return;
    }
    setTimeout(async () => {
      if (!isMountedRef.current) return;
      const keyRect = await measureRectInWindow(apiKeyBtnRef.current);
      if (!keyRect || !isMountedRef.current) return;
      await Storage.remove('@lingua_key_after_exhausted_pending_v1').catch(() => { });
      await Storage.set('@lingua_key_after_exhausted_done_v1', true).catch(() => { });
      setKeyHintSpotSteps([
        {
          key: 'prac_api_key_after_trial',
          icon: 'key-outline',
          label: t('spotApiKeyLabel'),
          tip: t('spotApiKeyTip'),
          accent: '#fbbf24',
          rect: keyRect,
          placement: 'below',
        },
      ]);
      setKeyHintSpotVisible(true);
    }, 320);
  };

  useEffect(() => {
    if (selectedScenarioIdx !== null || !showTrialUi || practiceTrialRemaining > 0 || apiKeyModal) {
      return;
    }
    Storage.get('@lingua_key_after_exhausted_pending_v1', false)
      .then((pending) => {
        if (pending) showPostExhaustionKeySpotlight();
      })
      .catch(() => { });
  }, [selectedScenarioIdx, showTrialUi, practiceTrialRemaining, apiKeyModal]);

  const handlePracticeSpotStepChange = (_idx, stepItem) => {
    if (!stepItem) return;
    const winH = Dimensions.get('window').height;
    const clipTabTop = winH - Math.max(insets.bottom, Platform.OS === 'ios' ? 24 : 28) - 66;
    if (stepItem.key === 'prac_freetalk') {
      if (stepItem.rect && stepItem.rect.y + stepItem.rect.height > clipTabTop - 16) {
        lobbyScrollRef.current?.scrollTo?.({ y: Math.max(0, stepItem.rect.y - 220), animated: true });
        setTimeout(async () => {
          const fresh = await measureRectInWindow(freeTalkCardRef.current);
          if (fresh) {
            setPracticeSpotSteps((prev) =>
              prev.map((s) => (s.key === 'prac_freetalk' ? { ...s, rect: fresh } : s))
            );
          }
        }, 320);
      }
    } else if (stepItem.key === 'prac_scenarios') {
      if (stepItem.rect && stepItem.rect.y > winH * 0.56) {
        lobbyScrollRef.current?.scrollTo?.({ y: Math.max(0, stepItem.rect.y - Math.round(winH * 0.42)), animated: true });
        setTimeout(async () => {
          const fresh = await measureRectInWindow(scenariosBlockRef.current);
          if (fresh) {
            setPracticeSpotSteps((prev) =>
              prev.map((s) => (s.key === 'prac_scenarios' ? { ...s, rect: fresh } : s))
            );
          }
        }, 320);
      }
    }
  };

  // İsteğe Bağlı Anında Transkript Çevirisi (sessiz, sadece metin)
  const [openTranslationIds, setOpenTranslationIds] = useState({});
  const [translatingMsgIds, setTranslatingMsgIds] = useState({});
  const [translationErrors, setTranslationErrors] = useState({});
  const [lookupTarget, setLookupTarget] = useState(null);

  const handleWordTap = (word, contextSentence) => {
    if (word) {
      setLookupTarget({ word, contextSentence });
    }
  };

  const scrollViewRef = useRef();
  const transcriptNearBottomRef = useRef(true);
  const prevConvCountRef = useRef(0);
  const forceTranscriptScrollRef = useRef(false);
  const textInputRef = useRef(null);
  const completedTaskIdsRef = useRef([]);
  const sessionVoiceKeyRef = useRef('');
  const sessionTasksRef = useRef(scenario.tasks || []);
  const allTasksCompletedRef = useRef(false);
  const freeTalkLevelRef = useRef('B1');
  const freeTalkLangRef = useRef(targetPracticeLang);
  const sessionReportIdRef = useRef(`rep_vc_${Date.now()}`);
  const sessionDeltaAppliedRef = useRef(false);
  const archiveSessionRef = useRef(null);

  useEffect(() => {
    const count = conversation.length;
    if (count === 0) {
      prevConvCountRef.current = 0;
      transcriptNearBottomRef.current = true;
      return;
    }
    if (count > prevConvCountRef.current || forceTranscriptScrollRef.current) {
      if (forceTranscriptScrollRef.current || transcriptNearBottomRef.current || prevConvCountRef.current === 0) {
        forceTranscriptScrollRef.current = false;
        const shouldAnimate = prevConvCountRef.current > 0;
        setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: shouldAnimate }), 60);
      }
    }
    prevConvCountRef.current = count;
  }, [conversation.length]);

  useEffect(() => {
    freeTalkLevelRef.current = freeTalkLevel;
  }, [freeTalkLevel]);

  useEffect(() => {
    freeTalkLangRef.current = freeTalkLang;
  }, [freeTalkLang]);

  const buildSessionSpeechOpts = (sc, ftLang = freeTalkLangRef.current, extraOpts = {}) => {
    const activeSc = sc || scenario;
    const activeFtLang = ftLang || targetPracticeLang || 'en';
    const isFt = Boolean(activeSc?.isFreeTalk || activeSc?.id === 'free_talk');
    const langCode = isFt ? activeFtLang : targetPracticeLang;
    const targetLocale = isFt
      ? (activeFtLang === 'en' ? 'en-US' : activeFtLang)
      : (targetPracticeLang === 'tr' ? 'tr-TR' : (activeSc?.voiceConfig?.language || 'en-US'));

    return {
      langCode,
      speechOpts: {
        ...(activeSc?.voiceConfig || {}),
        language: targetLocale,
        lockLanguage: true,
        sessionKey: sessionVoiceKeyRef.current || `${activeSc?.id || 'roleplay'}_${langCode}`,
        useNeuralVoice: isFt ? activeFtLang === 'en' : targetPracticeLang === 'en',
        apiKey: savedApiKey,
        ...extraOpts,
      },
    };
  };

  // Expo SDK 58 Resmi Audio Recorder (Hızlı internette 16kHz/24kbps tam performans, yalnızca yavaş internette 12kHz/12kbps veri tasarrufu)
  const { isSlow } = useNetworkQuality();
  const recorder = useAudioRecorder({
    ...RecordingPresets.HIGH_QUALITY,
    sampleRate: isSlow ? 12000 : 16000,
    numberOfChannels: 1,
    bitRate: isSlow ? 12000 : 24000,
    isMeteringEnabled: true
  });
  const recorderState = useAudioRecorderState(recorder, 200);
  const [micEnabled, setMicEnabled] = useState(true);
  const [showAdModal, setShowAdModal] = useState(false);

  useEffect(() => {
    if (reportModal && !isPro) {
      setShowAdModal(true);
    }
  }, [reportModal, isPro]);

  const activeTask = sessionTasks.find(t => !completedTaskIds.includes(t.id)) || sessionTasks[0];

  // Kayıt süresi sayacı
  useEffect(() => {
    let timer = null;
    if (isRecording) {
      setRecordingSeconds(0);
      timer = setInterval(() => {
        setRecordingSeconds(s => s + 1);
      }, 1000);
    } else {
      if (timer) clearInterval(timer);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [isRecording]);

  // Kullanıcı hesabına özel kayıtlı Groq API Key'i yükle
  useEffect(() => {
    setGroqChecked(false);
    setSavedApiKey('');
    setApiKeyInput('');
    setKeyTestStatus(null);
    Storage.getUserGroqApiKey(user?.username).then(k => {
      const trimmed = (k || '').trim();
      if (trimmed.startsWith('gsk_')) {
        setApiKeyInput(trimmed);
        setSavedApiKey(trimmed);
        setKeyTestStatus({
          type: 'success',
          text: `${t('groqActiveBadge')} (${trimmed.slice(0, 8)}...${trimmed.slice(-4)})`
        });
      } else {
        setSavedApiKey('');
      }
      setGroqChecked(true);
    });
  }, [user?.username]);

  const handleTestApiKey = async () => {
    setTestingKey(true);
    setKeyTestStatus({ type: 'info', text: 'Testing connection with Groq server...' });
    try {
      const res = await AIService.testGroqApiKey(apiKeyInput);
      setKeyTestStatus({
        type: res.ok ? 'success' : 'error',
        text: res.message
      });
    } catch (e) {
      setKeyTestStatus({
        type: 'error',
        text: 'Connection test failed: ' + (e?.message || e)
      });
    } finally {
      setTestingKey(false);
    }
  };

  const handleSaveApiKey = async () => {
    const trimmed = apiKeyInput.trim();
    if (!trimmed) {
      setSavingKey(true);
      try {
        stopSpeech();
        try { Speech.stop(); } catch (_) { }
        await stopListening();
        await Storage.setUserGroqApiKey(user?.username, '');
        setSavedApiKey('');
        setApiKeyModal(false);
        setKeyTestStatus({ type: 'info', text: '' });
        setMicStatusMsg(null);
      } finally {
        setSavingKey(false);
      }
      return;
    }

    setSavingKey(true);
    setKeyTestStatus({ type: 'info', text: t('groqVerifying') });
    try {
      const testRes = await AIService.testGroqApiKey(trimmed);
      if (!testRes.ok) {
        setKeyTestStatus({ type: 'error', text: testRes.message });
        return;
      }

      await Storage.setUserGroqApiKey(user?.username, trimmed);
      const verifySaved = ((await Storage.getUserGroqApiKey(user?.username)) || '').trim();
      setSavedApiKey(verifySaved);
      setKeyTestStatus({
        type: 'success',
        text: `${t('groqActiveBadge')} (${verifySaved.slice(0, 8)}...${verifySaved.slice(-4)})`
      });
      setMicEnabled(true);
      setMicStatusMsg(t('groqVerifiedOpening'));
      setTimeout(() => {
        if (isMountedRef.current) setApiKeyModal(false);
      }, 700);
      setTimeout(() => {
        if (isMountedRef.current) setMicStatusMsg(null);
      }, 3000);
    } catch (e) {
      console.warn('API key save error:', e);
      setKeyTestStatus({
        type: 'error',
        text: 'Save error: ' + (e?.message || e)
      });
    } finally {
      setSavingKey(false);
    }
  };

  const formatTimer = (sec) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
  };

  // ── MİKROFON KAYIT REFERANSLARI ──
  const SPEECH_DB = -26;
  const SILENCE_MS = 10000;
  const MAX_UTTERANCE_MS = 25000;

  const speechDetectedRef = useRef(false);
  const lastLoudRef = useRef(0);
  const recordStartRef = useRef(0);
  const busyRef = useRef(false);
  const isMountedRef = useRef(true);
  const initialSpeakTimerRef = useRef(null);
  const speechCheckTimerRef = useRef(null);
  const reportTimerRef = useRef(null);

  const cleanupCallEverything = () => {
    isMountedRef.current = false;
    setMicEnabled(false);
    setIsSpeaking(false);
    setIsRecording(false);
    if (initialSpeakTimerRef.current) clearTimeout(initialSpeakTimerRef.current);
    if (speechCheckTimerRef.current) clearTimeout(speechCheckTimerRef.current);
    if (reportTimerRef.current) clearTimeout(reportTimerRef.current);
    stopSpeech();
    try { Speech.stop(); } catch (_) { }
    try { recorder.stop(); } catch (_) { }
  };

  // Ekrandan çıkıldığında veya uygulama arka plana atıldığında tüm sesleri ve mikrofonu anında kes
  useEffect(() => {
    isMountedRef.current = true;
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') {
        stopSpeech();
        try { Speech.stop(); } catch (_) { }
        setIsSpeaking(false);
        try { recorder.stop(); } catch (_) { }
        setIsRecording(false);
      }
    });
    return () => {
      sub.remove();
      cleanupCallEverything();
    };
  }, []);

  const startListening = async () => {
    if (busyRef.current || recorderState.isRecording || (allTasksCompleted && !continuedAfterDone && !support.careful())) return;
    busyRef.current = true;
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setMicEnabled(false);
        setMicStatusMsg(t('micPermissionDenied'));
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      speechDetectedRef.current = false;
      lastLoudRef.current = 0;
      recordStartRef.current = Date.now();
      setIsRecording(true);
    } catch (err) {
      console.warn('Mic start error:', err);
      setMicStatusMsg('Could not start microphone: ' + (err?.message || err));
    } finally {
      busyRef.current = false;
    }
  };

  const stopListening = async () => {
    try {
      if (recorderState.isRecording) await recorder.stop();
    } catch (_) { }
    setIsRecording(false);
  };

  const transcribeAndSend = async () => {
    if (busyRef.current || !isMountedRef.current) return;
    busyRef.current = true;
    setIsRecording(false);
    setIsTranscribing(true);
    try {
      await recorder.stop();
      await new Promise((r) => setTimeout(r, 150));
    } catch (_) { }
    busyRef.current = false;
    if (!isMountedRef.current) return;
    if (!recorder.uri) { setIsTranscribing(false); return; }
    await sendRecording({ audioUri: recorder.uri, spokenDurationMs: Math.max(0, (lastLoudRef.current || Date.now()) - recordStartRef.current) });
  };

  // [web] What an answer changes, for typed and spoken messages alike.
  const acceptAnswer = (res, text, priorUserCount, gentle) => {
    setMicStatusMsg(null);
    setUnanswered(null);
    receiveAiResponse(res.reply, res.tone);
    if (res.needsSupport) return; // [web] no turn, goal, streak, correction or statistics from such a message
    if (showTrialUi && consumePracticeTrial) (res.practiceTrial || res.farewell === undefined) && consumePracticeTrial(res.practiceTrial).catch(() => { });
    if (gentle) { setAllUserMistakes((prev) => [...prev, ...(res.userMistakes || [])]); return; } // kept for the end; no goals, scores or statistics
    if (scenario.isFreeTalk) {
      if (priorUserCount + 1 >= 3 && recordStreakActivity) recordStreakActivity('free_talk');
    } else {
      applyTaskProgress(res);
    }
    if (res.userMistakes?.length > 0) {
      setAllUserMistakes((prev) => [...prev, ...res.userMistakes]);
      res.userMistakes.forEach((m) => {
        Storage.recordAiTelemetry(user?.username, { scenarioMistake: { ...m, scenarioTitle: scenario.title } }).catch(() => { });
      });
    }
    Storage.recordAiTelemetry(user?.username, { userSentence: text, source: scenario.title, completedScenarioTitle: scenario.title }).catch(() => { });
  };

  // [web] Limits and refused keys. Returns true when the screen has already told the user what to do.
  const explainRefusal = (res) => {
    if (support.careful()) return false; // the help box and "try again", never an offer
    if ((res?.trialExhausted || res?.quotaExceeded) && support.quiet) { support.endFarewell(); return true; } // no offer in the middle of a hard talk
    if (res?.error === 'BAD_API_KEY') {
      setMicStatusMsg(isTr ? 'Groq anahtarın kabul edilmedi. Yeni bir anahtar girebilirsin.' : 'Your Groq key was refused. You can enter a new one.');
      setAccessDirectKey(true);
      setApiKeyModal(true);
      return true;
    }
    if (res?.trialExhausted) {
      syncPracticeTrialFromPayload?.(res.practiceTrial || { used: practiceTrialLimit }).catch(() => { });
      setMicStatusMsg(t('trialExhaustedSub'));
      setAccessDirectKey(false);
      setApiKeyModal(true);
      return true;
    }
    if (res?.quotaExceeded) {
      setMicStatusMsg(res.detail || t('trialExhaustedSub'));
      return true;
    }
    return false;
  };

  const farewellOver = !hasTrialOrAccess && support.farewell === 0 && !support.serious;
  const quietNote = farewellOver && { text: farewellText(effectiveUiLang), label: farewellMore(effectiveUiLang), onPress: () => { setAccessDirectKey(false); setApiKeyModal(true); } };
  const openReport = () => (support.wasGentle ? setGentleEnd(true) : setReportModal(true));

  const isMine = (m) => m.sender === 'You' || m.sender === user?.username;
  const talkContext = (past) => ({
    history: past.map((m) => ({ role: isMine(m) ? 'user' : 'assistant', content: String(m.content || '').replace(/^"([\s\S]*)"$/, '$1').trim() })),
    scenario: { ...scenario, tasks: sessionTasksRef.current },
    completedTaskIds: completedTaskIdsRef.current,
    freeTalkLevel: freeTalkLevelRef.current,
    freeTalkLang: freeTalkLangRef.current,
    learningLang: targetPracticeLang,
    nativeLang,
    apiKey: savedApiKey,
    isPro,
    mood: support.mood(),
  });

  const sendRecording = async (recording) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setIsTranscribing(true);
    setUnanswered(null);
    try {
      const ext = recording.audioUri.split('?')[0].split('.').pop()?.toLowerCase();
      const mimeType = { wav: 'audio/wav', '3gp': 'audio/3gpp', webm: 'audio/webm', caf: 'audio/x-caf' }[ext] || 'audio/mp4';
      const res = await AIService.evaluateRoleplayAudio({ ...talkContext(conversation), ...recording, mimeType, care: support.careful() }).catch(() => ({ error: 'AI_UNAVAILABLE' }));
      if (!isMountedRef.current) return;
      support.before(res?.userTranscript);
      const gentle = support.after(res);
      if (explainRefusal(res)) return;
      const text = (res?.userTranscript || '').trim();
      if (res?.silent) {
        setMicStatusMsg(isTr ? 'Seni duyamadım. Biraz daha yakından konuşup yeniden dene.' : 'I could not hear you. Move a little closer and try again.');
        return;
      }
      if (!text) { setUnanswered({ recording }); return; }
      const id = Date.now();
      const priorUserCount = conversation.filter(isMine).length;
      setConversation((prev) => [...prev, { id, sender: user?.username || 'You', content: `"${text}"`, mistakes: gentle ? [] : res.userMistakes || [] }]);
      if (res.reply) acceptAnswer(res, text, priorUserCount, gentle);
      else setUnanswered({ id, text });
    } finally {
      if (isMountedRef.current) setIsTranscribing(false);
      busyRef.current = false;
    }
  };

  // Kullanıcı butona basarak kaydı başlatır, istediği kadar konuşur
  const handleStartRecording = async () => {
    if ((allTasksCompleted && !continuedAfterDone && !support.quiet) || isSpeaking || loading || isTranscribing || busyRef.current) return;
    if (farewellOver) return;
    if (!hasTrialOrAccess && !support.careful() && !support.farewell) {
      setMicStatusMsg(t('trialExhaustedSub'));
      setAccessDirectKey(false);
      setApiKeyModal(true);
      return;
    }
    setMicStatusMsg(null);
    await startListening();
  };

  // Konuşma bittiğinde kullanıcı 'Gönder' butonuna basınca yapay zekaya iletilir
  const handleSendAudio = async () => {
    if (busyRef.current) return;
    await transcribeAndSend();
  };

  // Kaydı göndermekten vazgeçerse iptal eder
  const handleCancelRecording = async () => {
    await stopListening();
    setMicStatusMsg(t('recordingCancelled'));
  };

  // Senaryo seçildiğinde veya değiştirildiğinde oturumu başlat
  useEffect(() => {
    if (selectedScenarioIdx === null) {
      stopSpeech();
      try { Speech.stop(); } catch (_) { }
      stopListening();
      return;
    }
    const activeSc =
      selectedScenarioIdx === 'custom' && customScenario
        ? customScenario
        : SCENARIOS[selectedScenarioIdx] || SCENARIOS[0];
    resetScenarioSession(activeSc);
    return () => {
      if (initialSpeakTimerRef.current) clearTimeout(initialSpeakTimerRef.current);
      if (speechCheckTimerRef.current) clearTimeout(speechCheckTimerRef.current);
      stopSpeech();
      try { Speech.stop(); } catch (_) { }
    };
  }, [selectedScenarioIdx, customScenario]);

  const handleToggleTranslation = async (msg, index) => {
    if (!isPro) {
      navigate('Pro');
      return;
    }
    const msgKey = `${msg.id}_${index}`;
    const isCurrentlyOpen = Boolean(openTranslationIds[msgKey]);
    if (isCurrentlyOpen) {
      setOpenTranslationIds((prev) => ({ ...prev, [msgKey]: false }));
      return;
    }

    setOpenTranslationIds((prev) => ({ ...prev, [msgKey]: true }));
    if (msg.translation || translatingMsgIds[msgKey]) return;

    setTranslationErrors((prev) => ({ ...prev, [msgKey]: null }));
    setTranslatingMsgIds((prev) => ({ ...prev, [msgKey]: true }));
    try {
      const res = await AIService.translateText({
        text: msg.content,
        targetLang: nativeLang,
        apiKey: savedApiKey,
      });
      if (res?.ok && res.translation) {
        setConversation((prev) =>
          prev.map((m, i) => (`${m.id}_${i}` === msgKey ? { ...m, translation: res.translation } : m))
        );
      } else {
        setTranslationErrors((prev) => ({
          ...prev,
          [msgKey]: res?.error || t('translateFailedText'),
        }));
      }
    } catch (_) {
      setTranslationErrors((prev) => ({
        ...prev,
        [msgKey]: t('translateFailedText'),
      }));
    } finally {
      setTranslatingMsgIds((prev) => ({ ...prev, [msgKey]: false }));
    }
  };

  const resetScenarioSession = (sc, overrideLang = null) => {
    isMountedRef.current = true; // [web] returning to the list had switched it off, so a second scenario never answered
    stopSpeech();
    try { Speech.stop(); } catch (_) { }
    resetSpeechSessionLock();
    if (initialSpeakTimerRef.current) clearTimeout(initialSpeakTimerRef.current);
    if (speechCheckTimerRef.current) clearTimeout(speechCheckTimerRef.current);
    if (reportTimerRef.current) clearTimeout(reportTimerRef.current);
    const activeFtLang = overrideLang || freeTalkLangRef.current || 'en';
    sessionVoiceKeyRef.current = `${sc?.id || 'roleplay'}_${activeFtLang}_${Date.now()}`;
    sessionReportIdRef.current = `rep_vc_${Date.now()}`;
    sessionDeltaAppliedRef.current = false;

    const initialTasks = Array.isArray(sc.tasks) ? sc.tasks : [];
    sessionTasksRef.current = initialTasks;
    setSessionTasks(initialTasks);
    completedTaskIdsRef.current = [];
    allTasksCompletedRef.current = false;
    setCompletedTaskIds([]);
    setAllUserMistakes([]);
    setAllTasksCompleted(false);
    setContinuedAfterDone(false);
    setOpenTranslationIds({});
    setTranslatingMsgIds({});
    setTranslationErrors({});
    setMicEnabled(true);
    setMicStatusMsg(null);
    setUnanswered(null);
    support.reset();

    const initialMsg = sc.isFreeTalk
      ? FREE_TALK_GREETINGS[activeFtLang] || FREE_TALK_GREETINGS.en
      : targetPracticeLang === 'tr'
      ? `Merhaba! Hoş geldiniz. Bugün size nasıl yardımcı olabilirim?`
      : sc.initialReply || `Hello! Welcome. How can I assist you today?`;
    setConversation([
      {
        id: Date.now(),
        sender: sc.role.split('(')[0].trim(),
        content: initialMsg
      }
    ]);

    initialSpeakTimerRef.current = setTimeout(() => {
      if (!isMountedRef.current) return;
      setIsSpeaking(true);
      const { langCode, speechOpts } = buildSessionSpeechOpts(sc, activeFtLang, {
        rate: sc.isFreeTalk
          ? CEFR_SPEECH_RATES[freeTalkLevelRef.current] || 0.95
          : sc.voiceConfig?.rate || 0.95,
      });
      speakWord(initialMsg, langCode, speechOpts);
      waitForSpeechEnd(initialMsg);
    }, 500);
  };

  // TTS/Neural ses bitene kadar isSpeaking=true kalsın (mikrofon görevlinin sesini kaydetmesin)
  // [web] Some browsers never report the end, which kept the microphone locked. No text takes longer than this.
  const waitForSpeechEnd = (text) => {
    const started = Date.now();
    const longest = Math.min(35000, 4000 + String(text || '').length * 100);
    const check = async () => {
      if (!isMountedRef.current) return;
      let speaking = false;
      try { speaking = await isSpeechPlayingAsync(); } catch (_) { speaking = false; }
      if ((speaking || Date.now() - started < 1800) && Date.now() - started < longest) {
        speechCheckTimerRef.current = setTimeout(check, 300);
      } else {
        speechCheckTimerRef.current = setTimeout(() => {
          if (isMountedRef.current) setIsSpeaking(false);
        }, 350);
      }
    };
    speechCheckTimerRef.current = setTimeout(check, 300);
  };

  const receiveAiResponse = (replyText, tone = '') => {
    if (!isMountedRef.current) return;
    setConversation(prev => [
      ...prev,
      {
        id: Date.now(),
        sender: scenario.role.split('(')[0].trim(),
        content: replyText
      }
    ]);

    if (!isMuted && isMountedRef.current) {
      setIsSpeaking(true);
      const activeFtLang = freeTalkLangRef.current || 'en';
      const { langCode, speechOpts } = buildSessionSpeechOpts(scenario, activeFtLang, {
        rate: scenario.isFreeTalk
          ? CEFR_SPEECH_RATES[freeTalkLevelRef.current] || 0.95
          : scenario.voiceConfig?.rate || 0.95,
      });
      // [web] An answer in the user's own language is read by a voice of that language.
      const own = languageOf(replyText);
      if (['tr', 'en'].includes(langCode) && own !== langCode) speakWord(replyText, own, { rate: speechOpts.rate });
      else speakWord(replyText, langCode, { ...speechOpts, tone });
      waitForSpeechEnd(replyText);
    }
  };

  const applyTaskProgress = (res) => {
    const curTasks = sessionTasksRef.current || [];
    if (scenario.isFreeTalk || curTasks.length === 0 || !res) return;
    const validIds = new Set(curTasks.map((t) => Number(t.id)));
    const prev = completedTaskIdsRef.current;
    const prevSet = new Set(prev);
    const incoming = Array.isArray(res.completedTaskIds)
      ? res.completedTaskIds.map(Number).filter((id) => validIds.has(id))
      : [];
    // [web] Exactly the goals that the answer proves done, in any order.
    const merged = [...prev, ...incoming.filter((id) => !prevSet.has(id))];

    completedTaskIdsRef.current = merged;
    setCompletedTaskIds(merged);

    if (!allTasksCompletedRef.current && merged.length >= curTasks.length) {
      allTasksCompletedRef.current = true;
      setAllTasksCompleted(true);
      setMicEnabled(false);
      stopListening();
      if (recordStreakActivity) {
        recordStreakActivity('scenario');
      }
      TelemetryService.trackOnce(TelemetryService.EVENTS.FIRST_SCENARIO_COMPLETE, {
        scenarioId: scenario?.id || 'custom',
      }).catch(() => { });
      archiveCurrentSessionReport();
      reportTimerRef.current = setTimeout(() => {
        if (isMountedRef.current && !support.careful()) openReport();
      }, 2600);
    }
  };

  const handleContinueChatting = () => {
    if (reportTimerRef.current) clearTimeout(reportTimerRef.current);
    setReportModal(false);
    setContinuedAfterDone(true);
    setMicEnabled(true);
  };

  const handleSendMessage = async (textToSend, retryId = null) => {
    const text = (textToSend || inputText).trim();
    if (!text || loading) return;
    const care = support.before(text);
    if (farewellOver && !care) return;
    if (!hasTrialOrAccess && !care && !support.farewell) {
      setMicStatusMsg(t('trialExhaustedSub'));
      setAccessDirectKey(false);
      setApiKeyModal(true);
      return;
    }
    // A repeated message replaces the one that got no answer.
    const past = conversation.filter((m) => m.id !== retryId);
    const id = Date.now();
    if (!retryId) setInputText('');
    setUnanswered(null);
    setConversation([...past, { id, sender: user?.username || 'You', content: text }]);
    setLoading(true);
    try {
      const res = await AIService.sendMessage({ ...talkContext(past), mode: 'roleplay', message: text, care }).catch(() => ({ error: 'AI_UNAVAILABLE' }));
      if (!isMountedRef.current) return;
      const gentle = support.after(res);
      if (explainRefusal(res)) {
        setConversation(past);
        setInputText(text);
        return;
      }
      if (!res?.reply) { setUnanswered({ id, text }); return; }
      if (res.userMistakes?.length > 0 && !gentle) setConversation((prev) => prev.map((m) => (m.id === id ? { ...m, mistakes: res.userMistakes } : m)));
      acceptAnswer(res, text, past.filter(isMine).length, gentle);
    } finally {
      setLoading(false);
    }
  };

  const retryUnanswered = () => {
    if (!unanswered || loading || isTranscribing) return;
    if (unanswered.recording) sendRecording(unanswered.recording);
    else handleSendMessage(unanswered.text, unanswered.id);
  };

  // Gerçekçi Oturum Değerlendirme Motoru (src/features/videocall/utils/sessionScoring.js)
  const computeRealisticSessionScores = () =>
    computeRealisticSessionScoresPure({
      conversation,
      username: user?.username || '',
      scenario,
      completedTaskCount: completedTaskIdsRef.current.length,
      allUserMistakes,
    });

  const archiveCurrentSessionReport = (applyDelta = true, overrideMistakes = null) => {
    if (support.shown || support.wasGentle) return; // [web] such a conversation is neither scored nor kept in the reports
    const activeMistakes = Array.isArray(overrideMistakes) ? overrideMistakes : allUserMistakes;
    const userTurns = conversation.filter(
      (m) => m.sender === 'You' || m.sender === user?.username
    );
    if (userTurns.length === 0 && allUserMistakes.length === 0 && completedTaskIdsRef.current.length === 0) {
      return;
    }
    const evalStats = computeRealisticSessionScores();
    const strengths = [];
    if (evalStats.turnsCount >= 3) strengths.push(`Sustained ${evalStats.turnsCount} conversational turns naturally`);
    if (evalStats.totalWords >= 20) strengths.push(`Produced ${evalStats.totalWords} active spoken words`);
    if (allUserMistakes.length === 0) strengths.push('Clean grammar & sentence construction with zero errors');
    if (completedTaskIdsRef.current.length > 0) strengths.push(`Completed ${completedTaskIdsRef.current.length} scenario objective(s)`);
    if (strengths.length === 0) strengths.push('Initiated live English speaking practice');

    const transcript = conversation.slice(-12).map((m) => ({
      sender: m.sender === 'You' || m.sender === user?.username ? 'You' : (m.sender || 'AI'),
      text: String(m.content || '').replace(/^"|"$/g, ''),
    }));

    const entry = {
      id: sessionReportIdRef.current,
      activityType: scenario.isFreeTalk ? 'freetalk' : 'scenario',
      scenarioTitle: scenario.isFreeTalk ? 'Free Talk (English)' : scenario.title,
      role: scenario.role.split('(')[0].trim(),
      level: `${userCefr} → ${nextCefr}`,
      createdAt: new Date().toISOString(),
      turnsCount: evalStats.turnsCount,
      totalWords: evalStats.totalWords,
      tasksDone: scenario.isFreeTalk
        ? `${evalStats.turnsCount} turns (${evalStats.totalWords} words)`
        : `${completedTaskIdsRef.current.length}/${(scenario.tasks || []).length || 4} goals`,
      fluencyScore: evalStats.fluencyScore,
      grammarScore: evalStats.grammarScore,
      idiomScore: evalStats.idiomScore,
      toneScore: evalStats.toneScore,
      aiCoachNote: evalStats.verdictNote,
      strengths,
      transcript,
      mistakes: activeMistakes.slice(0, 8),
      sampleUserSentences: userTurns.map((u) => String(u.content || '').replace(/^"|"$/g, '')).slice(-5),
    };

    const shouldApplyDelta = applyDelta && !sessionDeltaAppliedRef.current;
    if (shouldApplyDelta) {
      sessionDeltaAppliedRef.current = true;
    }

    const scoreReason = shouldApplyDelta
      ? evalStats.performanceDelta >= 0
        ? `${entry.scenarioTitle}: ${evalStats.turnsCount} turns, Fluency ${evalStats.fluencyScore}%, Grammar ${evalStats.grammarScore}%`
        : `${entry.scenarioTitle}: Short/incomplete session (${evalStats.turnsCount} turns, ${allUserMistakes.length} errors)`
      : undefined;

    Storage.recordAiTelemetry(user?.username, {
      reportEntry: entry,
      ...(shouldApplyDelta ? { performanceDelta: evalStats.performanceDelta, scoreReason, source: entry.scenarioTitle } : { performanceDelta: 0 }),
    }).catch(() => { });
  };

  archiveSessionRef.current = archiveCurrentSessionReport;

  useEffect(() => {
    const hasUserTurn = conversation.some(
      (m) => m.sender === 'You' || m.sender === user?.username
    );
    if (hasUserTurn && !isMine(conversation.at(-1))) { // [web] an unanswered message may be the first heavy one
      archiveCurrentSessionReport(false);
    }
  }, [conversation.length, allUserMistakes.length, completedTaskIds.length]);

  useEffect(() => {
    return () => {
      try {
        archiveSessionRef.current?.(true);
      } catch (_) { }
    };
  }, []);

  const handleEndCall = () => {
    stopSpeech();
    try { Speech.stop(); } catch (_) { }
    setIsSpeaking(false);
    stopListening();
    setMicEnabled(false);
    if (support.shown) { // [web]
      if (isDesktop) navigate('VideoCall'); else setSelectedScenarioIdx(null);
      return;
    }
    if (support.wasGentle) { setGentleEnd(true); return; } // [web]
    archiveCurrentSessionReport();
    setReportModal(true);

    const userTurns = conversation.filter(
      (m) => m.sender === 'You' || m.sender === user?.username
    );
    if ((isPro || hasValidGroqKey) && userTurns.length > 0 && allUserMistakes.length === 0) {
      const spokenList = userTurns.map((u) => String(u.content || '').replace(/^"|"$/g, '').trim()).filter(Boolean);
      AIService.auditSpokenSentences({
        sentences: spokenList,
        cefrLevel: userCefr,
        targetLang: nativeLang || 'tr',
        learningLang: targetPracticeLang,
      })
        .then((found) => {
          if (Array.isArray(found) && found.length > 0) {
            setAllUserMistakes(found);
            archiveCurrentSessionReport(false, found);
          }
        })
        .catch(() => { });
    }
  };

  const handleLaunchCustomScenario = async () => {
    if (creatingCustomScenario) return;
    const roleStr = (customRoleInput || 'Girlfriend').trim();
    const settingStr = (customSettingInput || 'Real Life').trim();
    const goalStr = (customGoalInput || 'Have an honest conversation and resolve a disagreement').trim();

    setCreatingCustomScenario(true);
    setBuilderError('');
    try {
      const blueprint = await AIService.buildCustomScenarioBlueprint({
        roleInput: roleStr,
        settingInput: settingStr,
        goalInput: goalStr,
        learningLang: targetPracticeLang,
        level: userCefr,
      });
      if (!blueprint || blueprint.error) {
        setBuilderError(blueprint?.quotaExceeded ? blueprint.detail : isTr ? 'Senaryo hazırlanamadı. Yazdıkların duruyor.' : 'The scenario could not be prepared. What you wrote is still here.');
        return;
      }

      const cleanRoleTitle = blueprint?.englishRoleTitle || roleStr.replace(/^act\s+as\s+/i, '').trim() || 'Partner';
      const cleanSetting = blueprint?.englishSetting || settingStr;
      const cleanPlot = blueprint?.englishPlotSummary || goalStr;

      const built = {
        id: `custom_${Date.now()}`,
        title: `Custom: ${cleanRoleTitle}`,
        role: `${cleanRoleTitle} (Custom AI Partner)`,
        setting: cleanSetting,
        goalSummary: `${goalStr} (${cleanPlot})`,
        level: 'CUSTOM',
        levelCategory: 'custom',
        difficulty: cleanPlot,
        createdAt: new Date().toISOString(),
        avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&auto=format&fit=crop&q=80',
        initialReply: blueprint?.initialReply,
        tasks: blueprint.tasks,
      };

      try {
        const nextList = await Storage.saveUserCustomScenario(user?.username, built);
        setSavedCustomScenarios(nextList);
      } catch (_) { }

      setCustomRoleInput('');
      setCustomSettingInput('');
      setCustomGoalInput('');
      if (isDesktop) {
        navigate('VideoCall', { scenarioId: built.id });
        return;
      }
      setCustomScenario(built);
      setCustomBuilderModal(false);
      setSelectedScenarioIdx('custom');
    } finally {
      setCreatingCustomScenario(false);
    }
  };

  const handleDeleteSavedCustomScenario = async (scId) => {
    try {
      const nextList = await Storage.deleteUserCustomScenario(user?.username, scId);
      setSavedCustomScenarios(nextList);
    } catch (_) { }
  };

  const windows = (
    <>
      <AdInterstitialModal
        visible={showAdModal}
        isPro={isPro}
        onClose={() => setShowAdModal(false)}
        onUpgradePro={() => {
          setShowAdModal(false);
          setReportModal(false);
          navigate('Pro');
        }}
      />
      <WordLookupModal
        visible={Boolean(lookupTarget)}
        word={lookupTarget?.word || ''}
        contextSentence={lookupTarget?.contextSentence || ''}
        apiKey={savedApiKey || ''}
        onClose={() => setLookupTarget(null)}
      />
      <GentleEnd visible={gentleEnd} fixes={allUserMistakes} lang={effectiveUiLang} theme={theme} onClose={() => { setGentleEnd(false); if (isDesktop) navigate('VideoCall'); else setSelectedScenarioIdx(null); }} />
      <PracticeAccessModal
        visible={apiKeyModal}
        exhausted={showTrialUi && practiceTrialRemaining === 0}
        initialShowKey={accessDirectKey}
        title={t('tabScenarios')}
        subtitle={t('groqSetupSubScenarios')}
        theme={theme}
        t={t}
        onClose={(completedAction) => {
          setApiKeyModal(false);
          if (!completedAction && showTrialUi && practiceTrialRemaining === 0) {
            Storage.set('@lingua_key_after_exhausted_pending_v1', true).catch(() => { });
            if (selectedScenarioIdx === null) {
              showPostExhaustionKeySpotlight();
            }
          }
        }}
        onUpgradePro={() => navigate('Pro')}
        onVerified={(validKey) => {
          setSavedApiKey(validKey);
          setApiKeyInput(validKey);
          setKeyTestStatus({
            type: 'success',
            text: `${t('groqActiveBadge')} (${validKey.slice(0, 8)}...${validKey.slice(-4)})`,
          });
          setMicEnabled(true);
          Storage.remove('@lingua_key_after_exhausted_pending_v1').catch(() => { });
        }}
      />
    </>
  );

  if (isDesktop) {
    const opening = wantedId && wantedId !== 'yeni' && selectedScenarioIdx === null;
    if (!groqChecked || opening) return <div className="loading"><span className="spinner" /></div>;
    const openKeys = (direct) => { setAccessDirectKey(direct); setApiKeyModal(true); };
    const trial = showTrialUi && !support.quiet ? { remaining: practiceTrialRemaining, limit: practiceTrialLimit } : null;
    let page;
    if (wantedId === 'yeni') {
      page = (
        <ScenarioForm
          role={customRoleInput} setting={customSettingInput} goal={customGoalInput} onRole={setCustomRoleInput} onSetting={setCustomSettingInput} onGoal={setCustomGoalInput}
          busy={creatingCustomScenario} error={builderError} onCreate={handleLaunchCustomScenario} isPro={isPro}
        />
      );
    } else if (selectedScenarioIdx === null) {
      page = <ScenariosPage saved={savedCustomScenarios} onDelete={handleDeleteSavedCustomScenario} trial={trial} hasKey={hasValidGroqKey} isPro={isPro} onKey={openKeys} />;
    } else {
      page = (
        <ScenarioTalk
          {...{ scenario, isPro, trial }} targetLang={targetPracticeLang} tasks={sessionTasks} doneIds={completedTaskIds} done={allTasksCompleted} continued={continuedAfterDone}
          messages={conversation.map((m, i) => {
            const key = `${m.id}_${i}`;
            return { key, i, raw: m, mine: m.sender === 'You' || m.sender === user?.username, text: String(m.content || '').replace(/^"([\s\S]*)"$/, '$1'), open: openTranslationIds[key], translating: translatingMsgIds[key], translation: m.translation, error: translationErrors[key], mistakes: m.mistakes };
          })}
          thinking={loading} transcribing={isTranscribing} speaking={isSpeaking} recording={isRecording} seconds={recordingSeconds} micNote={micStatusMsg}
          onRecord={handleStartRecording} onRecordCancel={handleCancelRecording} onRecordSend={handleSendAudio}
          failed={unanswered && { text: aiFailedText(effectiveUiLang), label: retryLabel(effectiveUiLang), onRetry: retryUnanswered }} support={support.shown && supportText(effectiveUiLang)} serious={support.quiet} quiet={quietNote}
          muted={isMuted} onMute={() => { if (!isMuted) { stopSpeech(); setIsSpeaking(false); } setIsMuted(!isMuted); }}
          text={inputText} onText={setInputText} onSend={() => { if (!loading) handleSendMessage(); }} onWord={handleWordTap} onTranslate={(m) => handleToggleTranslation(m.raw, m.i)}
          languages={Object.values(languages || {})} lang={freeTalkLang} level={freeTalkLevel}
          onLang={(code) => { freeTalkLangRef.current = code; setFreeTalkLang(code); resetScenarioSession(scenario, code); }}
          onLevel={(level) => { freeTalkLevelRef.current = level; setFreeTalkLevel(level); }}
          onEnd={handleEndCall} onReport={openReport} reportOpen={reportModal && !showAdModal} onReportClose={() => setReportModal(false)}
          scores={reportModal ? computeRealisticSessionScores() : {}} mistakes={allUserMistakes}
          onContinue={handleContinueChatting} onRestart={() => { setReportModal(false); resetScenarioSession(scenario); }} onLeave={() => navigate('VideoCall')}
        />
      );
    }
    return <>{page}{windows}</>;
  }

  if (!groqChecked) {
    return (
      <LinearGradient
        colors={theme.bg}
        style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}
      >
        <ActivityIndicator size="large" color={theme.accent} />
      </LinearGradient>
    );
  }

  return (
    <LinearGradient
      colors={theme.bg}
      locations={[0, 0.38, 1]}
      style={styles.container}
    >
      <ProAuraBackground active={isPro || Boolean(theme?.animated)} theme={theme} />
      {/* Üst Bar */}
      <Header
        title={selectedScenarioIdx !== null ? (scenario.isFreeTalk ? t('freeTalkTitle') : scenario.title) : t('tabScenarios')}
        showBack={selectedScenarioIdx !== null}
        showProBadge={!support.quiet} // [web]
        gradientColors={theme.header}
        accentColor={theme.accent}
        onBack={() => {
          cleanupCallEverything();
          if (selectedScenarioIdx !== null) {
            setSelectedScenarioIdx(null);
          } else if (goBack) {
            goBack();
          }
        }}
        rightElement={
          selectedScenarioIdx === null && !isPro ? (
            <View ref={apiKeyBtnRef} collapsable={false}>
              <TouchableOpacity
                onPress={() => {
                  setAccessDirectKey(true);
                  setApiKeyModal(true);
                }}
                activeOpacity={0.8}
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 15,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: savedApiKey ? 'rgba(16, 185, 129, 0.16)' : 'rgba(245, 158, 11, 0.16)',
                  borderWidth: 1,
                  borderColor: savedApiKey ? 'rgba(52, 211, 153, 0.5)' : 'rgba(251, 191, 36, 0.55)',
                }}
              >
                <Ionicons name="key-outline" size={14} color={savedApiKey ? '#34d399' : '#fbbf24'} />
              </TouchableOpacity>
            </View>
          ) : null
        }
      />

      {selectedScenarioIdx === null ? (
        <View style={{ flex: 1 }}>
          <ScrollView
            ref={lobbyScrollRef}
            contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
            showsVerticalScrollIndicator={false}
            scrollEventThrottle={16}
            onScroll={(e) => {
              if (!hasScrolledLobby && (e?.nativeEvent?.contentOffset?.y || 0) > 22) {
                setHasScrolledLobby(true);
              }
            }}
          >
            {showTrialUi && (
              <PracticeTrialBanner
                variant="card"
                remaining={practiceTrialRemaining}
                limit={practiceTrialLimit}
                onPress={() => {
                  setAccessDirectKey(false);
                  setApiKeyModal(true);
                }}
                theme={theme}
                t={t}
              />
            )}
            <Text style={{ fontSize: 13, fontWeight: '800', color: theme.accentStrong, marginBottom: 8 }}>
              {isTr ? 'Yapay Zeka Dil Mentoru' : 'AI Language Mentor'}
            </Text>
            <View ref={mentorCardRef} collapsable={false} style={{ marginBottom: 14 }}>
              <TouchableOpacity
                style={[
                  styles.scenarioOption,
                  {
                    borderColor: theme.borderTint || theme.border,
                    backgroundColor: theme.surfaceTint1,
                    marginBottom: 0,
                  },
                ]}
                onPress={() => navigate('Mentor')}
                activeOpacity={0.85}
              >
                <View
                  style={[
                    styles.scenarioOptionImg,
                    {
                      backgroundColor: theme.accentSoft,
                      borderWidth: 1,
                      borderColor: theme.accent,
                      alignItems: 'center',
                      justifyContent: 'center',
                    },
                  ]}
                >
                  <Ionicons name="school-outline" size={24} color={theme.accentStrong} />
                </View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2, flexWrap: 'wrap' }}>
                    <View
                      style={{
                        backgroundColor: theme.accentSoft,
                        borderWidth: 1,
                        borderColor: theme.accent,
                        paddingHorizontal: 7,
                        paddingVertical: 1,
                        borderRadius: 6,
                      }}
                    >
                      <Text style={{ fontSize: 10, fontWeight: '800', color: theme.accentStrong }}>AI MENTOR</Text>
                    </View>
                    <Text style={{ fontSize: 10, color: theme.successStrong, fontWeight: '700' }}>
                      {t('mentorCoachMeta')}
                    </Text>
                  </View>
                  <Text style={[styles.scenarioOptionTitle, { color: theme.textPrimary }]}>{t('mentorChatCardTitle')}</Text>
                  <Text style={[styles.scenarioOptionRole, { color: theme.textSecondary }]}>
                    {t('mentorChatCardDesc')}
                  </Text>
                </View>
                <Ionicons name="chatbubble-ellipses" size={25} color={theme.accentStrong} />
              </TouchableOpacity>
            </View>

            {/* ── PRO EXCLUSIVE: CUSTOM AI ROLEPLAY SCENARIO BUILDER ── */}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <Text style={{ fontSize: 13, fontWeight: '800', color: theme.accentStrong }}>
                {t('customBuilderTitle')}
              </Text>
              <ProBadge small label="PRO" onPress={() => navigate('Pro')} />
            </View>
            <TouchableOpacity
              style={[
                styles.scenarioOption,
                {
                  borderColor: theme.borderTint || theme.border,
                  backgroundColor: theme.surfaceTint1,
                  marginBottom: 14,
                },
              ]}
              onPress={() => {
                if (!isPro) {
                  navigate('Pro');
                  return;
                }
                setCustomBuilderModal(true);
              }}
              activeOpacity={0.85}
            >
              <View
                style={[
                  styles.scenarioOptionImg,
                  {
                    backgroundColor: theme.accentSoft,
                    borderWidth: 1,
                    borderColor: theme.accent,
                    alignItems: 'center',
                    justifyContent: 'center',
                  },
                ]}
              >
                <Ionicons name="construct-outline" size={23} color={theme.accentStrong} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                  <View
                    style={{
                      backgroundColor: theme.accentSoft,
                      borderWidth: 1,
                      borderColor: theme.accent,
                      paddingHorizontal: 7,
                      paddingVertical: 1,
                      borderRadius: 6,
                    }}
                  >
                    <Text style={{ fontSize: 10, fontWeight: '800', color: theme.accentStrong }}>
                      {isPro ? t('createYourOwnBadge') : t('proExclusiveBadge')}
                    </Text>
                  </View>
                </View>
                <Text style={[styles.scenarioOptionTitle, { color: theme.textPrimary }]}>{t('buildCustomTitle')}</Text>
                <Text style={[styles.scenarioOptionRole, { color: theme.textSecondary }]}>
                  {t('buildCustomDesc')}
                </Text>
              </View>
              <Ionicons
                name={isPro ? 'add-circle' : 'lock-closed'}
                size={25}
                color={isPro ? theme.accentStrong : theme.warningStrong}
              />
            </TouchableOpacity>

            {/* ── SAVED USER CUSTOM SCENARIOS SECTION ("Custom" Category) ── */}
            {savedCustomScenarios.length > 0 && (
              <View style={{ marginBottom: 14 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <Text style={{ fontSize: 13, fontWeight: '800', color: theme.accentStrong }}>
                    {t('customScenariosTitle')} ({savedCustomScenarios.length})
                  </Text>
                  <Text style={{ fontSize: 10.5, color: theme.textSecondary }}>{t('yourAiCreations')}</Text>
                </View>
                {savedCustomScenarios.map((csc) => (
                  <TouchableOpacity
                    key={csc.id}
                    style={[
                      styles.scenarioOption,
                      {
                        borderColor: theme.border,
                        backgroundColor: theme.surface,
                      },
                    ]}
                    onPress={() => {
                      setCustomScenario(csc);
                      setSelectedScenarioIdx('custom');
                    }}
                    activeOpacity={0.85}
                  >
                    <View
                      style={[
                        styles.scenarioOptionImg,
                        {
                          backgroundColor: theme.accentSoft,
                          borderWidth: 1,
                          borderColor: theme.accent,
                          alignItems: 'center',
                          justifyContent: 'center',
                        },
                      ]}
                    >
                      <Ionicons name="sparkles" size={20} color={theme.accentStrong} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                        <View
                          style={{
                            backgroundColor: theme.accentSoft,
                            borderWidth: 1,
                            borderColor: theme.accent,
                            paddingHorizontal: 7,
                            paddingVertical: 1,
                            borderRadius: 6,
                          }}
                        >
                          <Text style={{ fontSize: 9.5, fontWeight: '800', color: theme.accentStrong }}>{t('customTag')}</Text>
                        </View>
                        <Text style={{ fontSize: 10, color: theme.textSecondary, fontWeight: '600' }} numberOfLines={1}>
                          {csc.setting}
                        </Text>
                      </View>
                      <Text style={[styles.scenarioOptionTitle, { color: theme.textPrimary }]} numberOfLines={1}>
                        {csc.title.replace(/^Custom:\s*/i, '')}
                      </Text>
                      <Text style={[styles.scenarioOptionRole, { color: theme.textSecondary }]} numberOfLines={1}>
                        {csc.goalSummary || csc.tasks?.[0]?.description || csc.setting}
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => handleDeleteSavedCustomScenario(csc.id)}
                      style={{ padding: 6 }}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Ionicons name="trash-outline" size={17} color={theme.dangerStrong} />
                    </TouchableOpacity>
                    <Ionicons name="play-circle" size={25} color={theme.accentStrong} />
                  </TouchableOpacity>
                ))}
              </View>
            )}

            <Text style={{ fontSize: 13, fontWeight: '800', color: theme.accentStrong, marginBottom: 8 }}>
              {t('freeTalkSectionTitle')}
            </Text>
            {SCENARIOS.map((sc, idx) => {
              if (sc.levelCategory !== 'free') return null;
              return (
                <View ref={freeTalkCardRef} collapsable={false} key={sc.id} style={{ marginBottom: 14 }}>
                  <TouchableOpacity
                    style={[styles.scenarioOption, { borderColor: theme.borderTint || theme.border, backgroundColor: theme.surfaceTint1, marginBottom: 0 }]}
                    onPress={() => setSelectedScenarioIdx(idx)}
                    activeOpacity={0.85}
                  >
                    <Image source={{ uri: sc.avatar }} style={styles.scenarioOptionImg} />
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2, flexWrap: 'wrap' }}>
                        <View style={{ backgroundColor: theme.accentSoft, borderWidth: 1, borderColor: theme.accent, paddingHorizontal: 7, paddingVertical: 1, borderRadius: 6 }}>
                          <Text style={{ fontSize: 10, fontWeight: '800', color: theme.accentStrong }}>{t('freeTalkBadge')}</Text>
                        </View>
                        <Text style={{ fontSize: 10, color: theme.infoStrong, fontWeight: '700' }}>
                          {t('freeTalkUnlimited')}
                        </Text>
                      </View>
                      <Text style={[styles.scenarioOptionTitle, { color: theme.textPrimary }]}>{t('freeTalkTitle')}</Text>
                      <Text style={[styles.scenarioOptionRole, { color: theme.textSecondary }]}>{t('freeTalkRole')}</Text>
                    </View>
                    <Ionicons name="play-circle" size={26} color={theme.accentStrong} />
                  </TouchableOpacity>
                </View>
              );
            })}

            <View ref={scenariosBlockRef} collapsable={false}>
              <Text style={{ fontSize: 13, fontWeight: '800', color: theme.successStrong, marginBottom: 8 }}>
                {t('beginnerInterHeader')}
              </Text>
              {SCENARIOS.map((sc, idx) => {
                if (sc.levelCategory !== 'basic') return null;
                return (
                  <TouchableOpacity
                    key={sc.id}
                    style={[styles.scenarioOption, { backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border }]}
                    onPress={() => setSelectedScenarioIdx(idx)}
                    activeOpacity={0.85}
                  >
                    <Image source={{ uri: sc.avatar }} style={styles.scenarioOptionImg} />
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                        <View style={{ backgroundColor: theme.accentSoft, borderWidth: 1, borderColor: theme.accent, paddingHorizontal: 7, paddingVertical: 1, borderRadius: 6 }}>
                          <Text style={{ fontSize: 10, fontWeight: '800', color: theme.accentStrong }}>{sc.level}</Text>
                        </View>
                        <Text style={{ fontSize: 10, color: theme.textSecondary, fontWeight: '600' }}>{sc.tasks.length} {t('tasksCountLabel')}</Text>
                      </View>
                      <Text style={[styles.scenarioOptionTitle, { color: theme.textPrimary }]}>{sc.title}</Text>
                      <Text style={[styles.scenarioOptionRole, { color: theme.textSecondary }]}>{sc.role.split('(')[0]}</Text>
                    </View>
                    <Ionicons name="play-circle" size={26} color={theme.accentStrong} />
                  </TouchableOpacity>
                );
              })}

              <Text style={{ fontSize: 13, fontWeight: '800', color: theme.warningStrong, marginTop: 14, marginBottom: 8 }}>
                {t('advancedLevelHeader')}
              </Text>
              {SCENARIOS.map((sc, idx) => {
                if (sc.levelCategory !== 'advanced') return null;
                return (
                  <TouchableOpacity
                    key={sc.id}
                    style={[styles.scenarioOption, { backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border }]}
                    onPress={() => setSelectedScenarioIdx(idx)}
                    activeOpacity={0.85}
                  >
                    <Image source={{ uri: sc.avatar }} style={styles.scenarioOptionImg} />
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                        <View style={{ backgroundColor: theme.warningSoft, borderWidth: 1, borderColor: theme.warning, paddingHorizontal: 7, paddingVertical: 1, borderRadius: 6 }}>
                          <Text style={{ fontSize: 10, fontWeight: '800', color: theme.warningStrong }}>{sc.level}</Text>
                        </View>
                        <Text style={{ fontSize: 10, color: theme.textSecondary, fontWeight: '600' }}>{sc.tasks.length} {t('tasksCountLabel')}</Text>
                      </View>
                      <Text style={[styles.scenarioOptionTitle, { color: theme.textPrimary }]}>{sc.title}</Text>
                      <Text style={[styles.scenarioOptionRole, { color: theme.textSecondary }]}>{sc.role.split('(')[0]}</Text>
                    </View>
                    <Ionicons name="play-circle" size={24} color={theme.warningStrong} />
                  </TouchableOpacity>
                );
              })}
            </View>
          </ScrollView>
          {!hasScrolledLobby && !practiceSpotVisible && (
            <Animated.View
              pointerEvents="none"
              style={{
                position: 'absolute',
                bottom: 12,
                alignSelf: 'center',
                transform: [{ translateY: lobbyArrowAnim }],
                zIndex: 40,
              }}
            >
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  backgroundColor: 'rgba(15, 23, 42, 0.88)',
                  borderWidth: 1.2,
                  borderColor: `${theme.accent || '#f472b6'}88`,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons name="chevron-down" size={16} color={theme.accentStrong || '#f472b6'} />
                <Ionicons name="chevron-down" size={16} color={theme.accentStrong || '#f472b6'} style={{ marginTop: -10 }} />
              </View>
            </Animated.View>
          )}
        </View>
      ) : (() => {
        const activeCallBody = (
          <>
            {/* Compact Messaging-Style Partner Bar */}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(148, 163, 184, 0.14)' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                <Image
                  source={{ uri: scenario.avatar }}
                  style={{ width: 34, height: 34, borderRadius: 17, borderWidth: 1.5, borderColor: isSpeaking ? '#10b981' : theme.border }}
                />
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <Text style={{ fontSize: 14, fontWeight: '800', color: theme.textPrimary }} numberOfLines={1}>
                      {scenario.role.split('(')[0].trim()}
                    </Text>
                    <Ionicons name="checkmark-circle" size={13} color={theme.accentStrong} />
                  </View>
                  <Text style={{ fontSize: 11, color: isSpeaking ? theme.successStrong : theme.textSecondary }} numberOfLines={1}>
                    {isSpeaking ? t('speakingNow') : scenario.title}
                  </Text>
                </View>
              </View>
            </View>
            {/* ── TAM EKRAN CANLI ALTYAZI & DİYALOG AKIŞI ── */}
            <View
              style={[
                styles.transcriptBox,
                { backgroundColor: theme.surface, borderColor: theme.border, flex: 1 },
              ]}
            >
              <View style={styles.transcriptHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.transcriptTitle, { color: theme.accentStrong }]}>{t('liveTranscript')}</Text>
                  <Text style={{ fontSize: 10, color: theme.textSecondary, marginTop: 1 }}>{t('tapWordHint')}</Text>
                </View>
                {allTasksCompleted && (
                  <View style={[styles.successPill, { backgroundColor: theme.successSoft, borderColor: theme.success }]}>
                    <Text style={[styles.successPillText, { color: theme.successStrong }]}>{t('tasksDoneBadge')}</Text>
                  </View>
                )}
              </View>

              <ScrollView
                ref={scrollViewRef}
                contentContainerStyle={styles.transcriptContent}
                nestedScrollEnabled
                onContentSizeChange={() => scrollViewRef.current?.scrollToEnd({ animated: true })}
              >
                {conversation.map((msg, i) => {
                  const isMe = msg.sender === 'You' || msg.sender === user?.username;
                  const msgKey = `${msg.id}_${i}`;
                  const isTrOpen = Boolean(openTranslationIds[msgKey]);
                  const isTranslating = Boolean(translatingMsgIds[msgKey]);
                  const trError = translationErrors[msgKey];
                  const translateLabel = t('translateBtn');
                  const hideLabel = t('hideTranslateBtn');

                  return (
                    <View
                      key={`msg_${msg.id}_${i}`}
                      style={[
                        styles.msgRow,
                        isMe
                          ? [styles.msgRowUser, { backgroundColor: theme.accentSoft, borderColor: theme.accent }]
                          : [styles.msgRowAi, { backgroundColor: theme.surfaceVariant, borderColor: theme.border }],
                      ]}
                    >
                      <View style={styles.msgHeaderRow}>
                        <Text style={[styles.msgSenderLabel, { color: isMe ? theme.accentStrong : theme.textSecondary }]}>{msg.sender}:</Text>
                        {!isMe && (isPro || !support.quiet) && (
                          <TouchableOpacity
                            style={[
                              styles.translatePillBtn,
                              { borderColor: theme.accent, backgroundColor: theme.surface },
                              isTrOpen && { backgroundColor: theme.accent, borderColor: theme.accent },
                            ]}
                            onPress={() => handleToggleTranslation(msg, i)}
                            activeOpacity={0.75}
                          >
                            <Ionicons
                              name="language-outline"
                              size={12}
                              color={isTrOpen ? theme.onAccent : theme.accentStrong}
                            />
                            <Text style={[styles.translatePillText, { color: isTrOpen ? theme.onAccent : theme.accentStrong }]}>
                              {isTrOpen ? hideLabel : translateLabel}
                            </Text>
                            {!isPro && (
                              <View style={{ backgroundColor: 'rgba(167,139,250,0.22)', borderRadius: 4, paddingHorizontal: 4, paddingVertical: 1, marginLeft: 3 }}>
                                <Text style={{ fontSize: 8.5, fontWeight: '800', color: '#c4b5fd', letterSpacing: 0.3 }}>PRO</Text>
                              </View>
                            )}
                          </TouchableOpacity>
                        )}
                      </View>

                      <TappableText
                        text={msg.content}
                        baseStyle={[styles.msgText, { color: theme.textPrimary }]}
                        onWordPress={handleWordTap}
                      />

                      {!isMe && isTrOpen && (
                        <View style={styles.translationBox}>
                          {isTranslating ? (
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                              <ActivityIndicator size="small" color="#38bdf8" />
                              <Text style={styles.translationErrorText}>{t('translatingText')}</Text>
                            </View>
                          ) : msg.translation ? (
                            <Text style={styles.translationText}>
                              {String(msg.translation).replace(/\*\*/g, '')}
                            </Text>
                          ) : (
                            <Text style={styles.translationErrorText}>{trError || t('translateFailedText')}</Text>
                          )}
                        </View>
                      )}

                      {isMe && Array.isArray(msg.mistakes) && msg.mistakes.length > 0 && (
                        <View style={styles.msgSuggestionBox}>
                          {msg.mistakes.map((m, idx) => (
                            <View key={`mistake_${idx}`} style={idx > 0 ? { marginTop: 5 } : null}>
                              {!!m?.corrected && (
                                <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 5 }}>
                                  <Ionicons name="sparkles-outline" size={13} color="#fde68a" style={{ marginTop: 2 }} />
                                  <Text style={[styles.msgSuggestionText, { flex: 1 }]}>
                                    {t('betterPhrasingPrefix')} "{m.corrected}"
                                  </Text>
                                </View>
                              )}
                              {!!m?.explanation && (
                                <Text style={styles.msgSuggestionExpl}>{m.explanation}</Text>
                              )}
                            </View>
                          ))}
                        </View>
                      )
                      }
                    </View>
                  );
                })}
              </ScrollView>
            </View>

            {/* ── 4. SADE VE RAHAT SESLİ ARAMA PANELİ ── */}
            <View
              style={[
                styles.controlPanel,
                {
                  backgroundColor: theme.surfaceSolid,
                  borderTopWidth: 1,
                  borderTopColor: theme.border,
                  paddingBottom: 10,
                }
              ]}
            >
              {(allTasksCompleted && !continuedAfterDone && !support.quiet) ? (
                <View style={{ alignItems: 'center', gap: 10, paddingVertical: 4 }}>
                  <View style={[styles.micStatusBannerIdle, { borderColor: '#10b981', backgroundColor: 'rgba(16, 185, 129, 0.16)', width: '100%', justifyContent: 'center' }]}>
                    <Ionicons name="checkmark-circle" size={18} color="#10b981" />
                    <Text style={[styles.micStatusTextIdle, { color: '#34d399', fontWeight: '800', flexGrow: 0, flexShrink: 0, flexBasis: 'auto' }]}>
                      {t('allScenarioTasksDone')}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={[styles.finishBtn, { paddingHorizontal: 14, paddingVertical: 11, flexGrow: 0, flexShrink: 0, flexBasis: 'auto' }]}
                    onPress={openReport}
                  >
                    <Ionicons name="ribbon-outline" size={16} color="#ffffff" style={{ marginRight: 5 }} />
                    <Text style={[styles.finishBtnText, { fontSize: 12 }]}>{t('viewReportCardBtn')}</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <>
                  {showTrialUi && !support.quiet && (
                    <PracticeTrialBanner
                      variant="pill"
                      remaining={practiceTrialRemaining}
                      limit={practiceTrialLimit}
                      onPress={() => {
                        setAccessDirectKey(false);
                        setApiKeyModal(true);
                      }}
                      theme={theme}
                      t={t}
                    />
                  )}
                  {unanswered && !loading && !isTranscribing && <AiRetry theme={theme} text={aiFailedText(effectiveUiLang)} label={retryLabel(effectiveUiLang)} onPress={retryUnanswered} />}
                  {support.shown && <SupportNote theme={theme} text={supportText(effectiveUiLang)} link={supportLink(effectiveUiLang)} />}
                  {quietNote && <QuietNote theme={theme} {...quietNote} />}
                  {/* Tek ve Net Mikrofon Durum Bildirimi */}
                  {isTranscribing ? (
                    <View style={styles.micStatusBannerTranscribing}>
                      <ActivityIndicator size="small" color="#f59e0b" style={{ marginRight: 6 }} />
                      <Text style={styles.micStatusTextTranscribing}>
                        {t('aiListeningEvalText')}
                      </Text>
                    </View>
                  ) : isRecording ? (
                    <View style={[styles.micStatusBannerRecording, { backgroundColor: 'rgba(239, 68, 68, 0.15)', borderColor: 'rgba(239, 68, 68, 0.35)' }]}>
                      <View style={[styles.pulseDotRed, { backgroundColor: '#ef4444' }]} />
                      <Text style={[styles.micStatusTextRecording, { color: '#fca5a5', fontWeight: '700' }]}>
                        {formatTimer(recordingSeconds)} • {t('recordingStopHint')}
                      </Text>
                    </View>
                  ) : micStatusMsg ? (
                    <View style={styles.micStatusBannerCustom}>
                      <Ionicons name="information-circle" size={14} color="#38bdf8" />
                      <Text style={styles.micStatusTextCustom} numberOfLines={2}>
                        {micStatusMsg}
                      </Text>
                    </View>
                  ) : isSpeaking ? (
                    <View style={[styles.micStatusBannerIdle, { backgroundColor: theme.surfaceVariant, borderColor: theme.border }]}>
                      <Ionicons name="volume-medium" size={14} color={theme.infoStrong} />
                      <Text style={[styles.micStatusTextIdle, { color: theme.infoStrong }]}>
                        {t('speakingNowAi')}
                      </Text>
                    </View>
                  ) : (
                    <View style={[styles.micStatusBannerIdle, { backgroundColor: theme.surfaceVariant, borderColor: theme.border }]}>
                      <Ionicons name="mic-outline" size={14} color={theme.successStrong} />
                      <Text style={[styles.micStatusTextIdle, { color: theme.textSecondary }]}>
                        {t('tapMicToSpeak')}
                      </Text>
                    </View>
                  )}

                  {/* Çağrı Kontrol Butonları */}
                  <View style={[styles.callButtonsRow, { marginTop: 10, gap: isRecording ? 24 : 36 }]}>
                    {isRecording ? (
                      <>
                        {/* Kayıt İptal Butonu */}
                        <TouchableOpacity
                          style={[styles.callControlBtn, { backgroundColor: 'rgba(239, 68, 68, 0.18)', borderColor: '#ef4444', borderWidth: 1 }]}
                          onPress={handleCancelRecording}
                          activeOpacity={0.7}
                        >
                          <Ionicons name="close" size={22} color="#ef4444" />
                        </TouchableOpacity>

                        {/* Kayıt Butonu (Durdur / Gönder) */}
                        <TouchableOpacity
                          style={[
                            styles.mainMicBtn,
                            { width: 68, height: 68, borderRadius: 34, backgroundColor: '#dc2626', borderWidth: 3, borderColor: '#f87171', shadowColor: '#ef4444', shadowOpacity: 0.8, shadowRadius: 12 }
                          ]}
                          onPress={handleSendAudio}
                          activeOpacity={0.8}
                          disabled={isTranscribing}
                        >
                          <Ionicons name="square" size={22} color="#ffffff" />
                        </TouchableOpacity>

                        {/* Gönder Butonu */}
                        <TouchableOpacity
                          style={[
                            styles.callControlBtn,
                            { backgroundColor: '#0284c7', borderColor: '#38bdf8', borderWidth: 2, shadowColor: '#38bdf8', shadowOpacity: 0.8, shadowRadius: 10 }
                          ]}
                          onPress={handleSendAudio}
                          activeOpacity={0.7}
                          disabled={isTranscribing}
                        >
                          <Ionicons name="send" size={18} color="#ffffff" style={{ marginLeft: 2 }} />
                        </TouchableOpacity>
                      </>
                    ) : (
                      <>
                        {/* Hoparlör Sesi */}
                        <TouchableOpacity
                          style={[
                            styles.callControlBtn,
                            { backgroundColor: theme.surfaceVariant, borderColor: theme.borderStrong, borderWidth: 1 },
                            isMuted && { backgroundColor: theme.dangerSoft, borderColor: theme.danger },
                          ]}
                          onPress={() => setIsMuted(!isMuted)}
                        >
                          <Ionicons
                            name={isMuted ? 'volume-mute' : 'volume-high'}
                            size={22}
                            color={isMuted ? theme.dangerStrong : theme.textPrimary}
                          />
                        </TouchableOpacity>

                        {/* ── ANA MİKROFON BUTONU (Kullanıcı basınca kayıt başlar) ── */}
                        <TouchableOpacity
                          style={[
                            styles.mainMicBtn,
                            { width: 68, height: 68, borderRadius: 34 },
                            isTranscribing
                              ? styles.mainMicBtnTranscribing
                              : (isSpeaking || loading)
                                ? { backgroundColor: theme.surfaceVariant, borderWidth: 2, borderColor: theme.borderStrong }
                                : { backgroundColor: theme.success, borderWidth: 3, borderColor: theme.successStrong, shadowColor: theme.success, shadowOpacity: 0.4, shadowRadius: 10 }
                          ]}
                          onPress={handleStartRecording}
                          activeOpacity={0.8}
                          disabled={isTranscribing || isSpeaking || loading}
                        >
                          {isTranscribing ? (
                            <ActivityIndicator size="small" color={theme.onAccent} />
                          ) : (
                            <Ionicons
                              name="mic"
                              size={30}
                              color={(isSpeaking || loading) ? theme.textSecondary : theme.onSuccess}
                            />
                          )}
                        </TouchableOpacity>

                        {/* Aramayı Sonlandır */}
                        <TouchableOpacity style={styles.endCallBtn} onPress={handleEndCall}>
                          <Ionicons name="call" size={22} color="#ffffff" />
                        </TouchableOpacity>
                      </>
                    )}
                  </View>
                </>
              )}
            </View>
          </>
        );
        if (!isTasksExpanded) {
          return <View style={{ flex: 1 }}>{activeCallBody}</View>;
        }
        return (
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ flexGrow: 1, paddingBottom: 18 }}
            nestedScrollEnabled
            showsVerticalScrollIndicator
            keyboardShouldPersistTaps="handled"
          >
            {activeCallBody}
          </ScrollView>
        );
      })()}

      {/* ── 5. İPUCU (HINT) MODALI ── */}
      <HintModal
        task={hintModalTask}
        onClose={() => setHintModalTask(null)}
        onUseHint={(hint) => handleSendMessage(hint)}
        t={t}
      />

      {/* ── 6. SENARYO SEÇİM MODALI ── */}
      <Modal visible={scenarioModal} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.scenariosSheet}>
            <View style={styles.hintModalHeader}>
              <Text style={styles.hintModalTitle}>{t('selectScenarioTitle')}</Text>
              <TouchableOpacity onPress={() => setScenarioModal(false)}>
                <Ionicons name="close" size={22} color="#94a3b8" />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 420 }}>
              <Text style={{ fontSize: 12, fontWeight: '800', color: '#38bdf8', marginBottom: 6 }}>
                AI Language Mentor
              </Text>
              <TouchableOpacity
                style={[styles.scenarioOption, { borderColor: 'rgba(56, 189, 248, 0.4)', backgroundColor: 'rgba(14, 165, 233, 0.12)', marginBottom: 10 }]}
                onPress={() => {
                  setScenarioModal(false);
                  cleanupCallEverything();
                  navigate('Mentor');
                }}
              >
                <View
                  style={[
                    styles.scenarioOptionImg,
                    {
                      backgroundColor: 'rgba(56, 189, 248, 0.18)',
                      borderWidth: 1,
                      borderColor: 'rgba(56, 189, 248, 0.4)',
                      alignItems: 'center',
                      justifyContent: 'center',
                    },
                  ]}
                >
                  <Ionicons name="school-outline" size={22} color="#38bdf8" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.scenarioOptionTitle, Boolean(theme?.isLight) && { color: '#0f172a' }]}>
                    {nativeLang === 'en' ? 'Turkish Mentor Chat' : 'English Mentor Chat'}
                  </Text>
                  <Text style={[styles.scenarioOptionRole, Boolean(theme?.isLight) && { color: '#475569' }]}>Ask grammar questions & practice writing</Text>
                  <Text style={[styles.scenarioOptionDiff, { color: '#34d399' }]}>
                    AI MENTOR • 24/7 Coach
                  </Text>
                </View>
                <Ionicons name="chatbubble-ellipses-outline" size={20} color="#38bdf8" />
              </TouchableOpacity>

              <Text style={{ fontSize: 12, fontWeight: '800', color: '#a78bfa', marginBottom: 6 }}>
                {t('freeTalkSectionTitle')}
              </Text>
              {SCENARIOS.map((sc, index) => {
                if (sc.levelCategory !== 'free') return null;
                const isActive = index === selectedScenarioIdx;
                return (
                  <TouchableOpacity
                    key={sc.id}
                    style={[styles.scenarioOption, { borderColor: 'rgba(167, 139, 250, 0.4)', backgroundColor: 'rgba(139, 92, 246, 0.12)', marginBottom: 10 }, isActive && styles.scenarioOptionActive]}
                    onPress={() => {
                      setSelectedScenarioIdx(index);
                      setScenarioModal(false);
                    }}
                  >
                    <Image source={{ uri: sc.avatar }} style={styles.scenarioOptionImg} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.scenarioOptionTitle, Boolean(theme?.isLight) && { color: '#0f172a' }]}>{t('freeTalkTitle')}</Text>
                      <Text style={[styles.scenarioOptionRole, Boolean(theme?.isLight) && { color: '#475569' }]}>{t('freeTalkRole')}</Text>
                      <Text style={[styles.scenarioOptionDiff, { color: '#38bdf8' }]}>
                        {t('freeTalkBadge')} • {t('freeTalkUnlimited')}
                      </Text>
                    </View>
                    {isActive && (
                      <Ionicons name="checkmark-circle" size={22} color="#38bdf8" />
                    )}
                  </TouchableOpacity>
                );
              })}

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 6 }}>
                <View style={{ width: 7, height: 7, borderRadius: 3.5, backgroundColor: '#10b981' }} />
                <Text style={{ fontSize: 12, fontWeight: '800', color: '#10b981' }}>
                  {t('beginnerInterHeader')}
                </Text>
              </View>
              {SCENARIOS.map((sc, index) => {
                if (sc.levelCategory !== 'basic') return null;
                const isActive = index === selectedScenarioIdx;
                return (
                  <TouchableOpacity
                    key={sc.id}
                    style={[styles.scenarioOption, isActive && styles.scenarioOptionActive]}
                    onPress={() => {
                      setSelectedScenarioIdx(index);
                      setScenarioModal(false);
                    }}
                  >
                    <Image source={{ uri: sc.avatar }} style={styles.scenarioOptionImg} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.scenarioOptionTitle, Boolean(theme?.isLight) && { color: '#0f172a' }]}>[{sc.level}] {sc.title}</Text>
                      <Text style={[styles.scenarioOptionRole, Boolean(theme?.isLight) && { color: '#475569' }]}>{sc.role.split('(')[0]}</Text>
                      <Text style={styles.scenarioOptionDiff}>{sc.difficulty} • {sc.tasks.length} {t('tasksCountLabel')}</Text>
                    </View>
                    {isActive && (
                      <Ionicons name="checkmark-circle" size={22} color="#38bdf8" />
                    )}
                  </TouchableOpacity>
                );
              })}

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, marginBottom: 6 }}>
                <Ionicons name="flash-outline" size={13} color="#f59e0b" />
                <Text style={{ fontSize: 12, fontWeight: '800', color: '#f59e0b' }}>
                  {t('advancedLevelHeader')}
                </Text>
              </View>
              {SCENARIOS.map((sc, index) => {
                if (sc.levelCategory !== 'advanced') return null;
                const isActive = index === selectedScenarioIdx;
                return (
                  <TouchableOpacity
                    key={sc.id}
                    style={[styles.scenarioOption, isActive && styles.scenarioOptionActive]}
                    onPress={() => {
                      setSelectedScenarioIdx(index);
                      setScenarioModal(false);
                    }}
                  >
                    <Image source={{ uri: sc.avatar }} style={styles.scenarioOptionImg} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.scenarioOptionTitle, Boolean(theme?.isLight) && { color: '#0f172a' }]}>[{sc.level}] {sc.title}</Text>
                      <Text style={[styles.scenarioOptionRole, Boolean(theme?.isLight) && { color: '#475569' }]}>{sc.role.split('(')[0]}</Text>
                      <Text style={styles.scenarioOptionDiff}>{sc.difficulty} • {sc.tasks.length} {t('tasksCountLabel')}</Text>
                    </View>
                    {isActive && (
                      <Ionicons name="checkmark-circle" size={22} color="#38bdf8" />
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ── 7. GELİŞİM KARNESİ (REPORT CARD) MODALI ── */}
      <Modal visible={reportModal && !showAdModal} transparent animationType="slide">
        <View style={[styles.modalBackdrop, theme?.isLight && { backgroundColor: 'rgba(15, 23, 42, 0.45)' }]}>
          <View style={[styles.reportSheet, { backgroundColor: theme.surfaceSolid, borderColor: theme.borderStrong }]}>
            <View style={styles.reportHeader}>
              <View style={{ alignItems: 'center', width: '100%', marginBottom: 6 }}>
                {reportModal && (() => {
                  const evalSnap = computeRealisticSessionScores();
                  const isSadExit = evalSnap.fluencyScore < 20;
                  return (
                    <>
                      <LinguaMascot
                        variant={isSadExit ? 'crying' : 'random'}
                        entrance="dropIn"
                        size={128}
                        proAura={isPro && !isSadExit}
                        style={{ marginBottom: 2 }}
                      />
                      <View style={[styles.amazedBadgePill, { backgroundColor: theme.warningSoft, borderColor: theme.warning }]}>
                        <Ionicons name={isSadExit ? 'sad-outline' : 'sparkles'} size={11} color={isSadExit ? theme.infoStrong : theme.warningStrong} />
                        <Text style={[styles.amazedBadgeText, { color: isSadExit ? theme.infoStrong : theme.warningStrong }]}>
                          {isSadExit ? t('sadExitBadge') : t('amazedGreatJobBadge')}
                        </Text>
                      </View>
                    </>
                  );
                })()}
                <Text style={[styles.reportMainTitle, { color: theme.textPrimary }]}>{t('reportCardTitle')}</Text>
                <Text style={[styles.reportSubTitle, { color: theme.textSecondary }]}>{scenario.title}</Text>
              </View>
              <TouchableOpacity
                style={[styles.reportCloseBtn, { backgroundColor: theme.surfaceVariant }]}
                onPress={() => setReportModal(false)}
              >
                <Ionicons name="close" size={22} color={theme.textPrimary} />
              </TouchableOpacity>
            </View>

            {/* İstatistikler */}
            <View style={styles.reportStatsRow}>
              <View style={[styles.statBox, { backgroundColor: theme.surfaceVariant, borderWidth: 1, borderColor: theme.border }]}>
                <Text style={[styles.statValue, { color: theme.textPrimary }]}>
                  {scenario.isFreeTalk
                    ? conversation.filter(m => m.sender === 'You' || m.sender === user?.username).length
                    : `${completedTaskIds.length}/${scenario.tasks.length}`}
                </Text>
                <Text style={[styles.statLabel, { color: theme.textSecondary }]}>
                  {scenario.isFreeTalk ? t('conversationTurnsStat') : t('completedTasksStat')}
                </Text>
              </View>
              <View style={[styles.statBox, { backgroundColor: theme.surfaceVariant, borderWidth: 1, borderColor: theme.border }]}>
                <Text style={[styles.statValue, { color: theme.accentStrong }]}>
                  {scenario.isFreeTalk
                    ? (conversation.some(m => m.sender === 'You' || m.sender === user?.username) ? '%100' : '%0')
                    : `%${Math.round((completedTaskIds.length / Math.max(1, scenario.tasks.length)) * 100)}`}
                </Text>
                <Text style={[styles.statLabel, { color: theme.textSecondary }]}>{t('successRateStat')}</Text>
              </View>
              <View style={[styles.statBox, { backgroundColor: theme.surfaceVariant, borderWidth: 1, borderColor: theme.border }]}>
                <Text style={[styles.statValue, { color: theme.warningStrong }]}>
                  {allUserMistakes.length}
                </Text>
                <Text style={[styles.statLabel, { color: theme.textSecondary }]}>{t('correctionsStat')}</Text>
              </View>
            </View>

            {/* Tespit Edilen Gramer & Daha Doğal İfade Önerileri + PRO DEEP AI FLUENCY & IDIOM MASTERY REPORT */}
            <ScrollView style={{ maxHeight: 280 }} showsVerticalScrollIndicator={false}>
              {isPro ? (
                <View style={{ gap: 12, paddingBottom: 8 }}>
                  {/* 1. Pro Multi-Axis Subscores */}
                  <LinearGradient
                    colors={theme.isLight ? [theme.surfaceVariantSolid, theme.surfaceSolid] : ['rgba(16, 185, 129, 0.16)', 'rgba(56, 189, 248, 0.14)']}
                    style={{
                      borderRadius: 16,
                      padding: 12,
                      borderWidth: 1,
                      borderColor: theme.borderStrong,
                      gap: 8,
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                        <Ionicons name="analytics" size={16} color={theme.successStrong} />
                        <Text style={{ fontSize: 12, fontWeight: '900', color: theme.textPrimary, flexShrink: 1 }} numberOfLines={1}>
                          {t('proDeepBreakdown')}
                        </Text>
                      </View>
                    </View>
                    {(() => {
                      const turnsCount = conversation.filter((m) => m.sender === 'You' || m.sender === user?.username).length;
                      const liveEval = {
                        turnsCount,
                        fluencyScore: Math.max(45, Math.min(96, 72 + turnsCount * 4 - allUserMistakes.length * 5)),
                        grammarScore: Math.max(40, Math.min(96, 86 - allUserMistakes.length * 8)),
                        idiomScore: Math.max(40, Math.min(95, 68 + turnsCount * 3)),
                        toneScore: Math.max(50, Math.min(96, 76 + turnsCount * 3)),
                        verdictNote: t('cleanSentencesNote'),
                      };
                      return (
                        <>
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 6 }}>
                            {[
                              { lbl: t('fluencyLabel'), val: `${liveEval.fluencyScore}%`, col: theme.successStrong },
                              { lbl: t('grammarLabel'), val: `${liveEval.grammarScore}%`, col: theme.infoStrong },
                              { lbl: t('idiomRichnessLabel'), val: `${liveEval.idiomScore}%`, col: theme.accentStrong },
                              { lbl: t('naturalToneLabel'), val: `${liveEval.toneScore}%`, col: theme.warningStrong },
                            ].map((st) => (
                              <View
                                key={st.lbl}
                                style={{
                                  flex: 1,
                                  backgroundColor: theme.surface,
                                  borderRadius: 10,
                                  paddingVertical: 8,
                                  alignItems: 'center',
                                  borderWidth: 1,
                                  borderColor: theme.borderStrong,
                                }}
                              >
                                <Text style={{ fontSize: 13.5, fontWeight: '900', color: st.col }}>{st.val}</Text>
                                <Text style={{ fontSize: 9.5, color: theme.textSecondary, marginTop: 2, textAlign: 'center' }}>
                                  {st.lbl}
                                </Text>
                              </View>
                            ))}
                          </View>
                          <Text style={{ fontSize: 11, color: theme.textSecondary, lineHeight: 15.5, marginTop: 2 }}>
                            {liveEval.turnsCount === 0 ? t('noSentencesSpokenNote') : liveEval.verdictNote}
                          </Text>
                        </>
                      );
                    })()}
                  </LinearGradient>

                  {/* 2. Sentence-by-Sentence Level Upgrades */}
                  <Text style={[styles.mistakesHeader, { marginTop: 2, color: theme.textPrimary }]}>
                    {userCefr} → {nextCefr} {t('sentenceUpgradesLabel')}
                  </Text>
                  {allUserMistakes.length === 0 ? (
                    <View style={[styles.cleanReportBox, { backgroundColor: theme.surfaceVariant, borderColor: theme.border }]}>
                      <Ionicons
                        name={conversation.some(m => m.sender === 'You' || m.sender === user?.username) ? 'checkmark-circle' : 'information-circle'}
                        size={28}
                        color={conversation.some(m => m.sender === 'You' || m.sender === user?.username) ? theme.successStrong : theme.infoStrong}
                      />
                      <Text style={[styles.cleanReportText, { color: theme.textSecondary }]}>
                        {conversation.some(m => m.sender === 'You' || m.sender === user?.username)
                          ? t('cleanSentencesNote')
                          : t('noSentencesSpokenNote')}
                      </Text>
                    </View>
                  ) : (
                    allUserMistakes.map((mistake, idx) => (
                      <View key={`mistake_${idx}`} style={styles.mistakeCard}>
                        <View style={styles.mistakeOriginalRow}>
                          <Ionicons name="close-circle" size={14} color="#ef4444" />
                          <Text style={styles.mistakeOriginalText}>
                            {t('youSaidShort')} "{mistake.original}"
                          </Text>
                        </View>
                        <View style={[styles.mistakeCorrectRow, { justifyContent: 'space-between' }]}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                            <Ionicons name="checkmark-circle" size={14} color="#10b981" />
                            <Text style={styles.mistakeCorrectText}>
                              {nextCefr} {t('upgradeSuffix')} "{mistake.corrected}"
                            </Text>
                          </View>
                        </View>
                      </View>
                    ))
                  )}
                </View>
              ) : (
                <>
                  {allUserMistakes.slice(0, 1).map((mistake, idx) => (
                    <View key={`mistake_${idx}`} style={styles.mistakeCard}>
                      <View style={styles.mistakeOriginalRow}>
                        <Ionicons name="close-circle" size={14} color="#ef4444" />
                        <Text style={styles.mistakeOriginalText}>
                          {t('youSaidShort')} "{mistake.original}"
                        </Text>
                      </View>
                      <View style={styles.mistakeCorrectRow}>
                        <Ionicons name="checkmark-circle" size={14} color="#10b981" />
                        <Text style={styles.mistakeCorrectText}>
                          {t('betterPhrasingPrefix')} "{mistake.corrected}"
                        </Text>
                      </View>
                    </View>
                  ))}

                  <TouchableOpacity
                    style={{
                      marginTop: 10,
                      backgroundColor: 'rgba(139, 92, 246, 0.18)',
                      borderRadius: 14,
                      padding: 12,
                      borderWidth: 1,
                      borderColor: 'rgba(167, 139, 250, 0.45)',
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 10,
                    }}
                    onPress={() => {
                      setReportModal(false);
                      navigate('Pro');
                    }}
                    activeOpacity={0.85}
                  >
                    <Ionicons name="lock-closed" size={18} color="#fbbf24" />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#fde68a' }}>
                        {allUserMistakes.length > 1
                          ? `${t('unlockProReportTitle')} (+${allUserMistakes.length - 1})`
                          : t('unlockProReportTitle')}
                      </Text>
                      <Text style={{ fontSize: 11, color: '#cbd5e1', marginTop: 2 }}>
                        {t('unlockProReportSub')}
                      </Text>
                    </View>
                    <ProBadge small label="PRO" />
                  </TouchableOpacity>
                </>
              )}
            </ScrollView>

            {/* Butonlar */}
            {!scenario.isFreeTalk && allTasksCompleted && (
              <TouchableOpacity
                style={[styles.retryBtn, { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', width: '100%', backgroundColor: '#10b981', marginTop: 12 }]}
                onPress={handleContinueChatting}
              >
                <Ionicons name="chatbubbles-outline" size={17} color="#ffffff" style={{ marginRight: 6 }} />
                <Text style={styles.retryBtnText}>{t('continueChatBtn')}</Text>
              </TouchableOpacity>
            )}
            <View style={styles.reportActions}>
              <TouchableOpacity
                style={[styles.retryBtn, { backgroundColor: theme.surfaceVariant, borderColor: theme.borderStrong, borderWidth: 1 }]}
                onPress={() => {
                  setReportModal(false);
                  resetScenarioSession(scenario);
                }}
              >
                <Ionicons name="refresh" size={16} color={theme.textPrimary} style={{ marginRight: 6 }} />
                <Text style={[styles.retryBtnText, { color: theme.textPrimary }]}>{t('practiceAgainBtn')}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.finishBtn, { backgroundColor: theme.accent }]}
                onPress={() => {
                  setReportModal(false);
                  cleanupCallEverything();
                  goBack();
                }}
              >
                <Text style={[styles.finishBtnText, { color: theme.onAccent }]}>{t('finishCallBtn')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Pro Custom AI Roleplay Scenario Builder Modal */}
      <Modal
        visible={customBuilderModal}
        transparent
        animationType="slide"
        onRequestClose={() => setCustomBuilderModal(false)}
      >
        <View style={[styles.modalBackdrop, theme?.isLight && { backgroundColor: 'rgba(15, 23, 42, 0.45)' }]}>
          <View
            style={[
              styles.hintModalSheet,
              { backgroundColor: theme.surfaceSolid, borderColor: theme.borderStrong, borderWidth: 1 },
            ]}
          >
            <View style={styles.hintModalHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, flex: 1 }}>
                <Ionicons name="construct" size={19} color={theme.accentStrong} />
                <Text style={[styles.hintModalTitle, { color: theme.textPrimary }]} numberOfLines={1}>
                  {t('customBuilderTitle')}
                </Text>
                <ProBadge small label="PRO" />
              </View>
              <TouchableOpacity onPress={() => setCustomBuilderModal(false)}>
                <Ionicons name="close" size={22} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>

            <Text style={{ fontSize: 12, color: theme.textSecondary, marginBottom: 12, lineHeight: 17 }}>
              {isTr
                ? 'Kendi roleplay senaryonu tasarla. Yapay zekanın hangi rolü üstleneceğini, konuşmanın nerede geçeceğini ve hedefini yaz:'
                : 'Design your own roleplay scenario. Tell the AI who to act as, where the conversation takes place, and what you want to achieve:'}
            </Text>

            <Text style={{ fontSize: 11.5, fontWeight: '700', color: theme.accentStrong, marginBottom: 5 }}>
              {isTr ? '1. Yapay zeka hangi rolü üstlensin? (Rol)' : '1. Who should the AI act as? (Role)'}
            </Text>
            <TextInput
              style={[
                styles.input,
                {
                  flexGrow: 0, flexShrink: 0, flexBasis: 'auto',
                  marginBottom: 10,
                  paddingVertical: 10,
                  backgroundColor: theme.surfaceVariant,
                  borderColor: theme.borderStrong,
                  color: theme.textPrimary,
                },
              ]}
              placeholder={
                isTr
                  ? 'ör. Seyahat Danışmanı, Ev Sahibi, İK Uzmanı'
                  : 'e.g. Holiday & Travel Seller, Landlord, Tech Recruiter'
              }
              placeholderTextColor={theme.textMuted}
              value={customRoleInput}
              onChangeText={setCustomRoleInput}
            />

            <Text style={{ fontSize: 11.5, fontWeight: '700', color: theme.accentStrong, marginBottom: 5 }}>
              {isTr ? '2. Konuşma nerede geçiyor? (Mekan)' : '2. Where does this take place? (Setting)'}
            </Text>
            <TextInput
              style={[
                styles.input,
                {
                  flexGrow: 0, flexShrink: 0, flexBasis: 'auto',
                  marginBottom: 10,
                  paddingVertical: 10,
                  backgroundColor: theme.surfaceVariant,
                  borderColor: theme.borderStrong,
                  color: theme.textPrimary,
                },
              ]}
              placeholder={
                isTr
                  ? 'ör. Seyahat Acentesi, Ev Gösterimi, Zoom Görüşmesi'
                  : 'e.g. Travel Agency Office, Apartment Viewing, Zoom Call'
              }
              placeholderTextColor={theme.textMuted}
              value={customSettingInput}
              onChangeText={setCustomSettingInput}
            />

            <Text style={{ fontSize: 11.5, fontWeight: '700', color: theme.accentStrong, marginBottom: 5 }}>
              {isTr ? '3. Bu konuşmadaki ana hedefin ne?' : '3. What is your main goal in this conversation?'}
            </Text>
            <TextInput
              style={[
                styles.input,
                {
                  flexGrow: 0, flexShrink: 0, flexBasis: 'auto',
                  marginBottom: 14,
                  paddingVertical: 10,
                  backgroundColor: theme.surfaceVariant,
                  borderColor: theme.borderStrong,
                  color: theme.textPrimary,
                },
              ]}
              placeholder={
                isTr
                  ? 'ör. Uygun tatil yerlerini sor ve fiyat pazarlığı yap'
                  : 'e.g. Ask about suitable vacation spots & negotiate a deal'
              }
              placeholderTextColor={theme.textMuted}
              value={customGoalInput}
              onChangeText={setCustomGoalInput}
            />
            {!!builderError && <AiRetry theme={theme} text={builderError} label={retryLabel(effectiveUiLang)} onPress={handleLaunchCustomScenario} />}

            <TouchableOpacity
              style={{
                backgroundColor: theme.accent,
                borderRadius: 14,
                paddingVertical: 13,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                opacity: creatingCustomScenario ? 0.7 : 1,
              }}
              onPress={handleLaunchCustomScenario}
              disabled={creatingCustomScenario}
              activeOpacity={0.85}
            >
              {creatingCustomScenario ? (
                <>
                  <ActivityIndicator size="small" color={theme.onAccent} />
                  <Text style={{ color: theme.onAccent, fontSize: 14, fontWeight: '800' }}>
                    {isTr ? 'Yapay Zeka Hikaye ve Karakteri Hazırlıyor...' : 'AI Designing Story & Character...'}
                  </Text>
                </>
              ) : (
                <>
                  <Ionicons name="sparkles" size={17} color={theme.onAccent} />
                  <Text style={{ color: theme.onAccent, fontSize: 14, fontWeight: '800' }}>
                    {isTr ? 'Özel Roleplay Başlat' : 'Start Custom Roleplay'}
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Serbest Konuşma Dil Seçim Modalı */}
      <Modal visible={ftLangModal} transparent animationType="fade" onRequestClose={() => setFtLangModal(false)}>
        <View style={[styles.modalBackdrop, theme?.isLight && { backgroundColor: 'rgba(15, 23, 42, 0.45)' }]}>
          <View
            style={[
              styles.ftLangModalCard,
              { backgroundColor: theme.surfaceSolid, borderColor: theme.borderStrong, borderWidth: 1 },
            ]}
          >
            <View style={styles.apiKeyModalHeader}>
              <Text style={[styles.apiKeyModalTitle, { color: theme.textPrimary }]}>{t('freeTalkLangTitle')}</Text>
              <TouchableOpacity onPress={() => setFtLangModal(false)}>
                <Ionicons name="close" size={22} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>
            <View style={{ gap: 8 }}>
              {Object.values(languages || {}).map((langItem) => {
                const isSelected = langItem.code === freeTalkLang;
                return (
                  <TouchableOpacity
                    key={`ft_lang_${langItem.code}`}
                    style={[
                      styles.ftLangOptionRow,
                      { backgroundColor: theme.surfaceVariant, borderColor: theme.border },
                      isSelected && { backgroundColor: theme.accentSoft, borderColor: theme.accent },
                    ]}
                    onPress={() => {
                      freeTalkLangRef.current = langItem.code;
                      setFreeTalkLang(langItem.code);
                      setFtLangModal(false);
                      resetScenarioSession(scenario, langItem.code);
                    }}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.ftLangFlagBadge, { backgroundColor: theme.surface, color: theme.textPrimary }]}>
                      {langItem.flag}
                    </Text>
                    <Text
                      style={[
                        styles.ftLangNameText,
                        { color: theme.textPrimary },
                        isSelected && { color: theme.accentStrong, fontWeight: '800' },
                      ]}
                    >
                      {t(`langName_${langItem.code}`)} ({langItem.nameEn})
                    </Text>
                    {isSelected && <Ionicons name="checkmark-circle" size={18} color={theme.accentStrong} />}
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </View>
      </Modal>
      {windows}
      <SpotlightOverlay
        visible={practiceSpotVisible}
        useModal
        steps={practiceSpotSteps}
        topInset={insets.top}
        bottomInset={insets.bottom}
        onStepChange={handlePracticeSpotStepChange}
        onFinish={() => {
          setPracticeSpotVisible(false);
          Storage.set('@lingua_practice_spotlight_done_v1', true).catch(() => { });
        }}
      />
      <SpotlightOverlay
        visible={keyHintSpotVisible}
        useModal
        steps={keyHintSpotSteps}
        topInset={insets.top}
        bottomInset={insets.bottom}
        onFinish={() => {
          setKeyHintSpotVisible(false);
          Storage.set('@lingua_key_after_exhausted_done_v1', true).catch(() => { });
          Storage.remove('@lingua_key_after_exhausted_pending_v1').catch(() => { });
        }}
      />
    </LinearGradient >
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#06050a',
  },
  scenarioSelectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(244, 114, 182, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.32)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
  },
  scenarioSelectText: {
    color: '#f9a8d4',
    fontSize: 12,
    fontWeight: '700',
  },
  settingsHeaderBtn: {
    backgroundColor: 'rgba(244, 114, 182, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.32)',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // 1. Mission Objectives Card
  missionCard: {
    marginHorizontal: 14,
    marginTop: 8,
    marginBottom: 6,
    backgroundColor: 'rgba(30, 12, 38, 0.9)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.25)',
    overflow: 'hidden',
  },
  missionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  missionTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  missionEmoji: {
    fontSize: 18,
  },
  missionMainTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#f472b6',
    letterSpacing: 0.5,
  },
  missionSubTitle: {
    fontSize: 11,
    color: '#94a3b8',
    marginTop: 1,
  },
  missionHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  progressBadge: {
    backgroundColor: 'rgba(244, 114, 182, 0.16)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
  },
  progressBadgeDone: {
    backgroundColor: 'rgba(16, 185, 129, 0.2)',
  },
  progressBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#f9a8d4',
  },
  tasksBody: {
    paddingHorizontal: 12,
    paddingBottom: 10,
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.06)',
    paddingTop: 8,
  },
  taskItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(30, 41, 59, 0.6)',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    gap: 8,
  },
  taskItemDone: {
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    borderColor: 'rgba(16, 185, 129, 0.3)',
    borderWidth: 1,
  },
  taskCheckIcon: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: '#64748b',
    alignItems: 'center',
    justifyContent: 'center',
  },
  taskCheckIconDone: {
    backgroundColor: '#10b981',
    borderColor: '#10b981',
  },
  taskDesc: {
    flex: 1,
    fontSize: 12,
    color: '#cbd5e1',
    lineHeight: 16,
  },
  taskDescDone: {
    color: '#a7f3d0',
    textDecorationLine: 'line-through',
  },
  hintBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 8,
  },
  hintBtnText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#f59e0b',
  },

  // 2. Kompakt Konuşmacı Şeridi
  videoStage: {
    height: 68,
    marginHorizontal: 14,
    borderRadius: 16,
    overflow: 'hidden',
    position: 'relative',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  tutorVideoCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    gap: 10,
  },
  avatarRing: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: 'rgba(56, 189, 248, 0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarRingSpeaking: {
    borderColor: '#10b981',
    shadowColor: '#10b981',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 10,
    elevation: 4,
  },
  tutorAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
  },
  tutorInfoBadge: {
    flex: 1,
    justifyContent: 'center',
  },
  tutorNameText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#ffffff',
  },
  tutorMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  tutorRoleText: {
    fontSize: 10.5,
    color: '#94a3b8',
  },
  speakingIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(16, 185, 129, 0.18)',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
  },
  speakingText: {
    fontSize: 9,
    color: '#10b981',
    fontWeight: '700',
  },

  // 3. Transcript
  transcriptBox: {
    flex: 1,
    minHeight: 155,
    backgroundColor: 'rgba(24, 10, 32, 0.85)',
    marginHorizontal: 14,
    marginTop: 6,
    borderRadius: 16,
    padding: 10,
    borderWidth: 1,
    borderColor: 'rgba(244, 114, 182, 0.16)',
  },
  transcriptHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  transcriptTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#94a3b8',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  successPill: {
    backgroundColor: 'rgba(16, 185, 129, 0.2)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  successPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#10b981',
  },
  transcriptContent: {
    gap: 8,
    paddingBottom: 8,
  },
  msgRow: {
    padding: 8,
    borderRadius: 12,
  },
  msgRowAi: {
    backgroundColor: 'rgba(30, 41, 59, 0.85)',
    borderLeftWidth: 3,
    borderLeftColor: '#38bdf8',
  },
  msgRowUser: {
    backgroundColor: 'rgba(79, 70, 229, 0.25)',
    borderLeftWidth: 3,
    borderLeftColor: '#6366f1',
  },
  msgHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 3,
  },
  msgSenderLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: 'rgba(255, 255, 255, 0.5)',
  },
  translatePillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: 'rgba(56, 189, 248, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.3)',
  },
  translatePillBtnActive: {
    backgroundColor: '#0284c7',
    borderColor: '#38bdf8',
  },
  translatePillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#38bdf8',
  },
  translationBox: {
    marginTop: 7,
    paddingTop: 7,
    borderTopWidth: 1,
    borderTopColor: 'rgba(56, 189, 248, 0.22)',
  },
  translationText: {
    fontSize: 12.5,
    lineHeight: 17.5,
    color: '#bae6fd',
    fontWeight: '500',
  },
  translationErrorText: {
    fontSize: 11.5,
    color: '#94a3b8',
    fontStyle: 'italic',
  },
  msgText: {
    fontSize: 13,
    lineHeight: 18,
  },
  msgTextAi: {
    color: '#f8fafc',
  },
  msgTextUser: {
    color: '#ffffff',
  },
  msgSuggestionBox: {
    marginTop: 6,
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.38)',
  },
  quickTipBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 3,
  },
  quickTipBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#fbbf24',
    letterSpacing: 0.6,
  },
  msgSuggestionText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#fde68a',
    lineHeight: 16,
  },
  msgSuggestionExpl: {
    fontSize: 11,
    color: '#cbd5e1',
    marginTop: 2,
    lineHeight: 15,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  loadingText: {
    fontSize: 11,
    color: '#94a3b8',
  },

  // 4. Controls
  controlPanel: {
    padding: 12,
    backgroundColor: 'rgba(15, 23, 42, 0.98)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    gap: 8,
  },
  quickVoiceRow: {
    marginBottom: 4,
  },
  quickVoiceLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#94a3b8',
    marginBottom: 4,
  },
  quickVoicePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.25)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    maxWidth: 240,
  },
  quickVoicePillText: {
    fontSize: 11,
    color: '#bae6fd',
    fontWeight: '600',
  },
  micStatusBannerRecording: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(239, 68, 68, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.5)',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginBottom: 6,
  },
  micStatusTextRecording: {
    fontSize: 11,
    fontWeight: '800',
    color: '#f87171',
    flex: 1,
  },
  pulseDotRed: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#ef4444',
  },
  micStatusBannerTranscribing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(245, 158, 11, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.45)',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginBottom: 6,
  },
  micStatusTextTranscribing: {
    fontSize: 11,
    fontWeight: '700',
    color: '#fbbf24',
  },
  micStatusBannerCustom: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(56, 189, 248, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.35)',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginBottom: 6,
  },
  micStatusTextCustom: {
    fontSize: 11,
    fontWeight: '700',
    color: '#38bdf8',
    flex: 1,
  },
  micStatusBannerIdle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(30, 41, 59, 0.6)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginBottom: 6,
  },
  micStatusTextIdle: {
    fontSize: 11,
    color: '#94a3b8',
    flex: 1,
  },
  inputRow: {
    flexDirection: 'row',
    gap: 8,
  },
  input: {
    flex: 1,
    backgroundColor: 'rgba(30, 41, 59, 0.8)',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 8,
    color: '#ffffff',
    fontSize: 13,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  inputRecording: {
    borderColor: 'rgba(239, 68, 68, 0.4)',
    backgroundColor: 'rgba(239, 68, 68, 0.08)',
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#0284c7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  callButtonsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 22,
    marginTop: 2,
  },
  callControlBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  callControlBtnActive: {
    backgroundColor: 'rgba(239, 68, 68, 0.25)',
  },
  mainMicBtn: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowOffset: { width: 0, height: 3 },
  },
  mainMicBtnIdle: {
    backgroundColor: '#0284c7',
    borderWidth: 2,
    borderColor: '#38bdf8',
    shadowColor: '#0284c7',
    shadowOpacity: 0.5,
    shadowRadius: 8,
  },
  mainMicBtnRecording: {
    backgroundColor: '#dc2626',
    borderWidth: 3,
    borderColor: '#fca5a5',
    shadowColor: '#ef4444',
    shadowOpacity: 0.8,
    shadowRadius: 14,
  },
  mainMicBtnTranscribing: {
    backgroundColor: '#d97706',
    borderWidth: 2,
    borderColor: '#fcd34d',
    shadowColor: '#f59e0b',
    shadowOpacity: 0.6,
    shadowRadius: 10,
  },
  endCallBtn: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#ef4444',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#ef4444',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.5,
    shadowRadius: 8,
    elevation: 3,
  },

  // Modallar
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'center',
    padding: 16,
  },
  hintModalSheet: {
    backgroundColor: '#0f172a',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.3)',
  },
  hintModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  hintModalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#ffffff',
  },
  hintTaskGoal: {
    fontSize: 13,
    color: '#cbd5e1',
    backgroundColor: 'rgba(30, 41, 59, 0.8)',
    padding: 10,
    borderRadius: 10,
    marginBottom: 12,
    lineHeight: 18,
  },
  hintSectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#f59e0b',
    marginBottom: 8,
  },
  hintSentenceCard: {
    backgroundColor: 'rgba(245, 158, 11, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.2)',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
  },
  hintSentenceText: {
    fontSize: 13,
    color: '#fef3c7',
    fontStyle: 'italic',
    lineHeight: 18,
  },
  useHintBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    marginTop: 6,
  },
  useHintBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#38bdf8',
  },

  // Senaryo Seçici
  scenariosSheet: {
    backgroundColor: '#0f172a',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.3)',
  },
  scenarioOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(30, 41, 59, 0.6)',
    marginBottom: 8,
  },
  scenarioOptionActive: {
    borderColor: '#38bdf8',
    borderWidth: 1.5,
    backgroundColor: 'rgba(56, 189, 248, 0.1)',
  },
  scenarioOptionImg: {
    width: 44,
    height: 44,
    borderRadius: 22,
  },
  scenarioOptionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#ffffff',
  },
  scenarioOptionRole: {
    fontSize: 11,
    color: '#94a3b8',
    marginTop: 2,
  },
  scenarioOptionDiff: {
    fontSize: 10,
    color: '#38bdf8',
    marginTop: 2,
  },

  // Rapor / Karne Modalı
  reportSheet: {
    backgroundColor: '#0f172a',
    borderRadius: 24,
    padding: 18,
    maxHeight: '90%',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.3)',
    position: 'relative',
  },
  reportHeader: {
    alignItems: 'center',
  },
  amazedBadgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(251, 191, 36, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.38)',
    marginBottom: 4,
  },
  amazedBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#fde68a',
    letterSpacing: 0.5,
  },
  reportMainTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#ffffff',
    marginTop: 4,
  },
  reportSubTitle: {
    fontSize: 12,
    color: '#94a3b8',
    marginTop: 2,
  },
  reportCloseBtn: {
    position: 'absolute',
    top: 0,
    right: 0,
    padding: 4,
  },
  reportStatsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginVertical: 14,
    gap: 8,
  },
  statBox: {
    flex: 1,
    backgroundColor: 'rgba(30, 41, 59, 0.8)',
    borderRadius: 14,
    padding: 10,
    alignItems: 'center',
  },
  statValue: {
    fontSize: 16,
    fontWeight: '800',
    color: '#ffffff',
  },
  statLabel: {
    fontSize: 10,
    color: '#94a3b8',
    marginTop: 4,
    textAlign: 'center',
  },
  mistakesHeader: {
    fontSize: 12,
    fontWeight: '700',
    color: '#e2e8f0',
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  cleanReportBox: {
    alignItems: 'center',
    padding: 16,
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    borderRadius: 14,
    gap: 8,
  },
  cleanReportText: {
    color: '#a7f3d0',
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
  },
  mistakeCard: {
    backgroundColor: 'rgba(30, 41, 59, 0.7)',
    borderRadius: 12,
    padding: 10,
    marginBottom: 8,
    gap: 4,
  },
  mistakeOriginalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  mistakeOriginalText: {
    fontSize: 12,
    color: '#f87171',
    textDecorationLine: 'line-through',
  },
  mistakeCorrectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  mistakeCorrectText: {
    fontSize: 12,
    color: '#4ade80',
    fontWeight: '600',
  },
  mistakeExplain: {
    fontSize: 11,
    color: '#cbd5e1',
    marginTop: 2,
    fontStyle: 'italic',
  },
  reportActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  retryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#334155',
    paddingVertical: 12,
    borderRadius: 14,
  },
  retryBtnText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
  finishBtn: {
    flex: 1,
    backgroundColor: '#10b981',
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  finishBtnText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
  apiKeyModalSheet: {
    backgroundColor: '#0f172a',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.3)',
  },
  apiKeyModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  apiKeyModalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#ffffff',
  },
  apiKeyModalDesc: {
    fontSize: 12,
    color: '#94a3b8',
    lineHeight: 18,
    marginBottom: 12,
  },
  apiKeyInput: {
    backgroundColor: 'rgba(30, 41, 59, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.3)',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: '#ffffff',
    fontSize: 13,
    marginBottom: 10,
  },
  apiKeyTipBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    backgroundColor: 'rgba(56, 189, 248, 0.1)',
    borderRadius: 10,
    padding: 10,
    marginBottom: 16,
  },
  apiKeyTipText: {
    fontSize: 11,
    color: '#7dd3fc',
    lineHeight: 16,
    flex: 1,
  },
  apiKeyButtonsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  apiKeyCancelBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  apiKeyCancelText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#94a3b8',
  },
  apiKeySaveBtn: {
    flex: 2,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: '#0284c7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  apiKeySaveText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#ffffff',
  },
  dynamicGoalHint: {
    fontSize: 9.5,
    fontWeight: '600',
    color: '#38bdf8',
  },
  freeTalkBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 14,
    marginTop: 6,
    marginBottom: 4,
    gap: 8,
  },
  ftLangPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(139, 92, 246, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.4)',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 12,
  },
  ftLangPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#e9d5ff',
  },
  ftLevelsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  ftLevelChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: 'rgba(30, 41, 59, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.24)',
  },
  ftLevelChipActive: {
    backgroundColor: '#2563eb',
    borderColor: '#60a5fa',
  },
  ftLevelChipText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#94a3b8',
  },
  ftLevelChipTextActive: {
    color: '#ffffff',
    fontWeight: '800',
  },
  helperStripWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 14,
    marginTop: 4,
    marginBottom: 4,
    gap: 6,
    height: 30,
  },
  helperLabelTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(14, 116, 144, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.28)',
    borderRadius: 9,
    paddingHorizontal: 7,
    paddingVertical: 4,
  },
  helperLabelText: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#7dd3fc',
  },
  helperChipsScroll: {
    alignItems: 'center',
    gap: 6,
    paddingRight: 10,
  },
  helperChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.25)',
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 4,
    maxWidth: 210,
  },
  helperChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#e2e8f0',
  },
  ftLangModalCard: {
    backgroundColor: '#0f172a',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.35)',
  },
  ftLangOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(30, 41, 59, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.16)',
  },
  ftLangOptionRowActive: {
    borderColor: '#38bdf8',
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
  },
  ftLangFlagBadge: {
    fontSize: 12,
    fontWeight: '800',
    color: '#ffffff',
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  ftLangNameText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
    color: '#e2e8f0',
  },
});
