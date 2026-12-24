// src/components/PlacementTestModal.js - 5-Stage Adaptive CEFR Placement & Level-Up Exam
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import {
  ADAPTIVE_CONFIG,
  SECTION_LABELS_TR,
} from '../config/placementConfig';
import {
  ADAPTIVE_QUESTION_BANK,
  LISTENING_BANK,
  READING_PASSAGES,
  SPEAKING_TASKS,
  WRITING_TASKS,
} from '../data/placementQuestionBank';
import {
  computeFinalPlacementResult,
  createAdaptiveSession,
  getAllowedLevelsForTarget,
  pickNextAdaptiveQuestion,
  recordAdaptiveAnswer,
} from '../utils/placementEngine';
import AIService from '../services/aiService';
import TelemetryService from '../services/telemetryService';
import { speakWord, stopSpeech } from '../services/speech';
import { useTheme } from '../context/ThemeContext';
import { useNav } from '../context/NavigationContext';
import TappableText from './TappableText';
import WordLookupModal from './WordLookupModal';

import PlacementDialog from '../web/PlacementDialog';
import { useIsDesktop } from '../hooks/useWebLayout';

const STAGE_ORDER = ['grammarVocab', 'reading', 'listening', 'writing', 'speaking'];

export default function PlacementTestModal({
  visible,
  onClose,
  onCompleted,
  onOpenPro,
  nativeLang = 'tr',
  levelUpTarget = null,
  quickMode = false,
}) {
  const isDesktop = useIsDesktop(); // [web]
  const { getPageTheme } = useTheme();
  const { currentScreen } = useNav();
  const theme = getPageTheme(currentScreen);
  const styles = useMemo(() => createStyles(theme), [theme]);
  const isTr = nativeLang !== 'en';
  const [stage, setStage] = useState('grammarVocab'); // 'grammarVocab' | 'reading' | 'listening' | 'writing' | 'speaking' | 'result'

  // Stage 1: Adaptive Grammar & Vocab
  const [adaptiveSession, setAdaptiveSession] = useState(() => createAdaptiveSession(levelUpTarget));
  const [currentAdaptiveQ, setCurrentAdaptiveQ] = useState(null);
  const [pickedOpt, setPickedOpt] = useState(null);
  const [lookupState, setLookupState] = useState({ visible: false, word: '', context: '' });
  const questionStartRef = useRef(Date.now());

  // Dynamic per-session banks so Placement & Level-Up exams never repeat identical sets
  const recentSeenIdsRef = useRef(new Set());
  const pickFreshSlice = (arr, count, getKey = (x) => x.id) => {
    const seen = recentSeenIdsRef.current;
    const fresh = arr.filter((item) => !seen.has(getKey(item))).sort(() => Math.random() - 0.5);
    const old = arr.filter((item) => seen.has(getKey(item))).sort(() => Math.random() - 0.5);
    const combined = [...fresh, ...old].slice(0, count);
    combined.forEach((item) => {
      const k = getKey(item);
      if (k) seen.add(k);
    });
    if (seen.size > 60) recentSeenIdsRef.current = new Set(combined.map(getKey));
    return combined;
  };

  const [readingQuestions, setReadingQuestions] = useState([]);
  const [listeningBank, setListeningBank] = useState([]);
  const [writingTasks, setWritingTasks] = useState([]);
  const [speakingTasks, setSpeakingTasks] = useState([]);
  const [adaptiveShouldStop, setAdaptiveShouldStop] = useState(false);
  const [readingIdx, setReadingIdx] = useState(0);
  const [readingAnswers, setReadingAnswers] = useState([]);

  // Stage 3: Listening (1 replay per item)
  const [listeningIdx, setListeningIdx] = useState(0);
  const [listeningAnswers, setListeningAnswers] = useState([]);
  const [hasPlayedAudio, setHasPlayedAudio] = useState(false);
  const [replayUsed, setReplayUsed] = useState(false);

  // Stage 4: Writing (1 concise task, skippable)
  const [writingIdx, setWritingIdx] = useState(0);
  const [writingText, setWritingText] = useState('');
  const [writingResults, setWritingResults] = useState([]);
  const [writingBusy, setWritingBusy] = useState(false);

  // Stage 5: Speaking (1 task, skippable)
  const [speakingIdx, setSpeakingIdx] = useState(0);
  const [speakingResults, setSpeakingResults] = useState([]);
  const [isRecording, setIsRecording] = useState(false);
  const [isEvaluatingVoice, setIsEvaluatingVoice] = useState(false);
  const [voiceErrorMsg, setVoiceErrorMsg] = useState('');
  const [currentVoiceEval, setCurrentVoiceEval] = useState(null);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder);
  const recStartRef = useRef(0);
  const peakDbRef = useRef(-160);
  const loudFramesRef = useRef(0);
  const hasMeteringRef = useRef(false);

  // Skipped sections & final result
  const [skippedSections, setSkippedSections] = useState([]);
  const [finalResult, setFinalResult] = useState(null);
  const [refreshingPack, setRefreshingPack] = useState(false);
  const adaptiveBankRef = useRef(ADAPTIVE_QUESTION_BANK);
  const seenPromptsRef = useRef([]);

  useEffect(() => {
    if (isRecording && typeof recorderState?.metering === 'number') {
      hasMeteringRef.current = true;
      const db = recorderState.metering;
      if (db > peakDbRef.current) peakDbRef.current = db;
      if (db > -38) loudFramesRef.current += 1;
    }
  }, [isRecording, recorderState?.metering]);

  const allowedLevels = useMemo(
    () => getAllowedLevelsForTarget(levelUpTarget),
    [levelUpTarget?.from, levelUpTarget?.to]
  );

  const filterByTargetLevels = (arr, getLvl = (x) => x.level || x.lvl) => {
    if (!levelUpTarget?.from || !levelUpTarget?.to) return arr;
    const allowedSet = new Set(allowedLevels);
    const filtered = arr.filter((item) => {
      const lvl = getLvl(item);
      return !lvl || allowedSet.has(lvl);
    });
    return filtered.length > 0 ? filtered : arr;
  };

  const loadLocalExamPack = () => {
    const levelPassages = filterByTargetLevels(READING_PASSAGES, (p) => p.level);
    const freshPassages = pickFreshSlice(levelPassages, 2, (p) => p.id || p.title);
    const nextReading = freshPassages.flatMap((p) =>
      p.questions.map((q) => ({
        ...q,
        passageTitle: p.title,
        passageText: p.passage,
        options: [...q.options].sort(() => Math.random() - 0.5),
      }))
    );
    const levelListening = filterByTargetLevels(LISTENING_BANK, (l) => l.level);
    const nextListening = pickFreshSlice(levelListening, 3).map((l) => ({
      ...l,
      options: [...l.options].sort(() => Math.random() - 0.5),
    }));
    const nextWriting = pickFreshSlice(WRITING_TASKS, 1);
    const levelSpeaking = filterByTargetLevels(SPEAKING_TASKS, (s) => s.lvl);
    const nextSpeaking = pickFreshSlice(levelSpeaking, 1);

    adaptiveBankRef.current = ADAPTIVE_QUESTION_BANK;
    setReadingQuestions(nextReading);
    setListeningBank(nextListening);
    setWritingTasks(nextWriting);
    setSpeakingTasks(nextSpeaking);

    const freshSession = createAdaptiveSession(levelUpTarget);
    const excludeIds = Array.from(recentSeenIdsRef.current);
    const firstQ = pickNextAdaptiveQuestion(freshSession, adaptiveBankRef.current, excludeIds);
    if (firstQ?.id) recentSeenIdsRef.current.add(firstQ.id);
    if (firstQ?.q) seenPromptsRef.current = [...seenPromptsRef.current.slice(-14), firstQ.q];
    setStage('grammarVocab');
    setAdaptiveSession(freshSession);
    setCurrentAdaptiveQ(firstQ);
    setAdaptiveShouldStop(false);
    setPickedOpt(null);
    questionStartRef.current = Date.now();
    setReadingIdx(0);
    setReadingAnswers([]);
    setListeningIdx(0);
    setListeningAnswers([]);
    setHasPlayedAudio(false);
    setReplayUsed(false);
    setWritingIdx(0);
    setWritingText('');
    setWritingResults([]);
    setWritingBusy(false);
    setSpeakingIdx(0);
    setSpeakingResults([]);
    setIsRecording(false);
    setIsEvaluatingVoice(false);
    setVoiceErrorMsg('');
    setCurrentVoiceEval(null);
    setSkippedSections([]);
    setFinalResult(null);
  };

  const fetchFreshGroqExamPack = async (replaceCurrentStage = false) => {
    if (refreshingPack) return;
    setRefreshingPack(true);
    try {
      const pack = await AIService.generateFreshPlacementPack({
        levelUpTarget,
        excludeSnippets: seenPromptsRef.current,
      });
      if (pack) {
        if (Array.isArray(pack.adaptive) && pack.adaptive.length > 0) {
          adaptiveBankRef.current = [...pack.adaptive, ...ADAPTIVE_QUESTION_BANK];
          pack.adaptive.forEach((q) => {
            if (q?.q) seenPromptsRef.current = [...seenPromptsRef.current.slice(-14), q.q];
          });
          if (replaceCurrentStage && stage === 'grammarVocab' && pickedOpt === null) {
            const firstAiQ = pickNextAdaptiveQuestion(
              adaptiveSession,
              pack.adaptive,
              Array.from(recentSeenIdsRef.current)
            );
            if (firstAiQ) {
              if (firstAiQ.id) recentSeenIdsRef.current.add(firstAiQ.id);
              setCurrentAdaptiveQ(firstAiQ);
            }
          }
        }
        if (Array.isArray(pack.reading) && pack.reading.length > 0) {
          setReadingQuestions((prev) =>
            replaceCurrentStage && stage === 'reading'
              ? pack.reading
              : [...pack.reading, ...(prev || [])].slice(0, 4)
          );
          if (replaceCurrentStage && stage === 'reading') {
            setReadingIdx(0);
            setPickedOpt(null);
          }
        }
        if (Array.isArray(pack.listening) && pack.listening.length > 0) {
          setListeningBank(pack.listening);
          if (replaceCurrentStage && stage === 'listening') {
            stopSpeech();
            setListeningIdx(0);
            setPickedOpt(null);
            setHasPlayedAudio(false);
            setReplayUsed(false);
          }
        }
      } else if (replaceCurrentStage) {
        // Offline fallback refresh: cycle different local questions/passages for the current stage
        if (stage === 'grammarVocab') {
          const nextQ = pickNextAdaptiveQuestion(
            adaptiveSession,
            adaptiveBankRef.current,
            [...Array.from(recentSeenIdsRef.current), currentAdaptiveQ?.id].filter(Boolean)
          );
          if (nextQ) {
            recentSeenIdsRef.current.add(nextQ.id);
            setCurrentAdaptiveQ(nextQ);
            setPickedOpt(null);
          }
        } else if (stage === 'reading') {
          const levelPassages = filterByTargetLevels(READING_PASSAGES, (p) => p.level);
          const alt = pickFreshSlice(levelPassages, 2, (p) => p.id || p.title).flatMap((p) =>
            p.questions.map((q) => ({
              ...q,
              passageTitle: p.title,
              passageText: p.passage,
              options: [...q.options].sort(() => Math.random() - 0.5),
            }))
          );
          if (alt.length > 0) {
            setReadingQuestions(alt);
            setReadingIdx(0);
            setPickedOpt(null);
          }
        } else if (stage === 'listening') {
          stopSpeech();
          const levelListening = filterByTargetLevels(LISTENING_BANK, (l) => l.level);
          const alt = pickFreshSlice(levelListening, 3).map((l) => ({
            ...l,
            options: [...l.options].sort(() => Math.random() - 0.5),
          }));
          if (alt.length > 0) {
            setListeningBank(alt);
            setListeningIdx(0);
            setPickedOpt(null);
            setHasPlayedAudio(false);
            setReplayUsed(false);
          }
        }
      }
    } catch (_) {
    } finally {
      setRefreshingPack(false);
    }
  };

  useEffect(() => {
    if (visible) {
      loadLocalExamPack();
      if (!quickMode) {
        fetchFreshGroqExamPack(false);
      }
    } else {
      stopSpeech();
    }
  }, [visible, levelUpTarget?.from, levelUpTarget?.to]);

  const finishExam = ({
    finalAdaptive = adaptiveSession.history,
    finalReading = readingAnswers,
    finalListening = listeningAnswers,
    finalWriting = writingResults,
    finalSpeaking = speakingResults,
    finalSkipped = skippedSections,
  } = {}) => {
    stopSpeech();
    const res = computeFinalPlacementResult({
      adaptiveHistory: finalAdaptive,
      readingAnswers: finalReading,
      listeningAnswers: finalListening,
      writingResults: finalWriting,
      speakingResults: finalSpeaking,
      skippedSections: finalSkipped,
      levelUpTarget,
    });
    setFinalResult(res);
    setStage('result');
    TelemetryService.trackEvent(TelemetryService.EVENTS.PLACEMENT_COMPLETE, {
      cefr: res?.cefr || 'B1',
      score: Number(res?.overallScore || 0),
    }).catch(() => {});
    if (onCompleted) {
      onCompleted(res);
    }
  };

  // Stage 1: Adaptive Answer Handler (shows instant feedback; user taps Next to advance)
  const handlePickAdaptive = (opt) => {
    if (pickedOpt !== null || !currentAdaptiveQ) return;
    const elapsedMs = Date.now() - questionStartRef.current;
    setPickedOpt(opt);
    const { nextSession, shouldStop } = recordAdaptiveAnswer(
      adaptiveSession,
      currentAdaptiveQ,
      opt,
      elapsedMs
    );
    setAdaptiveSession(nextSession);
    setAdaptiveShouldStop(shouldStop);
  };

  const handleAdvanceAdaptive = () => {
    setPickedOpt(null);
    // Quick 6-question placement path for Day 1 onboarding activation
    if (quickMode && (adaptiveSession.history || []).length >= 6) {
      finishExam({
        finalAdaptive: adaptiveSession.history,
        finalSkipped: { reading: true, listening: true, writing: true, speaking: true },
      });
      return;
    }
    if (adaptiveShouldStop) {
      setStage('reading');
      questionStartRef.current = Date.now();
      return;
    }
    const excludeIds = Array.from(recentSeenIdsRef.current);
    const nextQ = pickNextAdaptiveQuestion(adaptiveSession, adaptiveBankRef.current, excludeIds);
    if (nextQ?.id) recentSeenIdsRef.current.add(nextQ.id);
    if (nextQ?.q) seenPromptsRef.current = [...seenPromptsRef.current.slice(-14), nextQ.q];
    if (!nextQ) {
      setStage('reading');
      questionStartRef.current = Date.now();
    } else {
      setCurrentAdaptiveQ(nextQ);
      setAdaptiveShouldStop(false);
      questionStartRef.current = Date.now();
    }
  };

  // Stage 2: Reading Answer Handler (manual advance)
  const activeReadingQ = readingQuestions[readingIdx] || readingQuestions[0];
  const handlePickReading = (opt) => {
    if (pickedOpt !== null || !activeReadingQ) return;
    const elapsedMs = Date.now() - questionStartRef.current;
    setPickedOpt(opt);
    const isDontKnow = opt === ADAPTIVE_CONFIG.dontKnowOptionValue;
    const entry = {
      id: activeReadingQ.id,
      level: activeReadingQ.level,
      skill: 'reading',
      category: activeReadingQ.category,
      q: activeReadingQ.q,
      correct: activeReadingQ.correct,
      selectedOption: opt,
      isCorrect: !isDontKnow && opt === activeReadingQ.correct,
      isDontKnow,
      isFastGuess: !isDontKnow && elapsedMs < ADAPTIVE_CONFIG.fastGuessMs,
      trExplanation: activeReadingQ.trExplanation,
    };
    setReadingAnswers((prev) => [...prev, entry]);
  };

  const handleAdvanceReading = () => {
    setPickedOpt(null);
    if (readingIdx + 1 < readingQuestions.length) {
      setReadingIdx((i) => i + 1);
      questionStartRef.current = Date.now();
    } else {
      setStage('listening');
      setHasPlayedAudio(false);
      setReplayUsed(false);
      questionStartRef.current = Date.now();
    }
  };

  // Stage 3: Listening Handlers (manual advance)
  const activeListeningQ = listeningBank[listeningIdx] || listeningBank[0];
  const handlePlayListening = () => {
    if (!activeListeningQ) return;
    if (hasPlayedAudio && replayUsed) return;
    if (hasPlayedAudio) setReplayUsed(true);
    setHasPlayedAudio(true);
    speakWord(activeListeningQ.audioScript, 'en', { rate: activeListeningQ.ttsRate || 0.95 });
  };

  const handlePickListening = (opt) => {
    if (pickedOpt !== null || !activeListeningQ) return;
    const elapsedMs = Date.now() - questionStartRef.current;
    setPickedOpt(opt);
    stopSpeech();
    const isDontKnow = opt === ADAPTIVE_CONFIG.dontKnowOptionValue;
    const entry = {
      id: activeListeningQ.id,
      level: activeListeningQ.level,
      skill: 'listening',
      category: activeListeningQ.category,
      q: activeListeningQ.q,
      correct: activeListeningQ.correct,
      selectedOption: opt,
      isCorrect: !isDontKnow && opt === activeListeningQ.correct,
      isDontKnow,
      isFastGuess: !isDontKnow && elapsedMs < ADAPTIVE_CONFIG.fastGuessMs,
      trExplanation: activeListeningQ.trExplanation,
    };
    setListeningAnswers((prev) => [...prev, entry]);
  };

  const handleAdvanceListening = () => {
    setPickedOpt(null);
    if (listeningIdx + 1 < listeningBank.length) {
      setListeningIdx((i) => i + 1);
      setHasPlayedAudio(false);
      setReplayUsed(false);
      questionStartRef.current = Date.now();
    } else {
      setStage('writing');
    }
  };

  // Stage 4: Writing Handlers
  const activeWritingTask = writingTasks[writingIdx] || writingTasks[0];
  const handleSubmitWriting = async () => {
    const clean = writingText.trim();
    if (!clean || writingBusy) return;
    setWritingBusy(true);
    try {
      const evalRes = await AIService.evaluatePlacementWriting({
        taskPrompt: activeWritingTask.promptEn,
        userText: clean,
        targetLevel: adaptiveSession.currentLevel || 'B1',
      });
      const nextRes = [...writingResults, evalRes];
      setWritingResults(nextRes);
      setWritingText('');
      if (writingIdx + 1 < writingTasks.length) {
        setWritingIdx((i) => i + 1);
      } else {
        setStage('speaking');
      }
    } finally {
      setWritingBusy(false);
    }
  };

  const handleSkipWriting = () => {
    const nextSkip = Array.from(new Set([...skippedSections, 'writing']));
    setSkippedSections(nextSkip);
    setStage('speaking');
  };

  // Stage 5: Speaking Handlers
  const activeSpeakingTask = speakingTasks[speakingIdx] || speakingTasks[0];
  const handleStartVoice = async () => {
    if (isRecording || isEvaluatingVoice) return;
    setVoiceErrorMsg('');
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm?.granted) {
        setVoiceErrorMsg('Mikrofon izni verilmedi. Bu bölümü atlayabilirsin.');
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      peakDbRef.current = -160;
      loudFramesRef.current = 0;
      hasMeteringRef.current = false;
      await recorder.prepareToRecordAsync();
      recorder.record();
      recStartRef.current = Date.now();
      setIsRecording(true);
    } catch (_) {
      setVoiceErrorMsg('Mikrofon başlatılamadı.');
    }
  };

  const handleStopVoice = async () => {
    if (!isRecording) return;
    setIsRecording(false);
    setIsEvaluatingVoice(true);
    const dur = Date.now() - recStartRef.current;
    try {
      await recorder.stop();
      await new Promise((r) => setTimeout(r, 150));
      const uri = recorder.uri;
      const evalRes = await AIService.transcribeAndEvaluatePlacementSpeech({
        audioUri: uri,
        durationMs: dur,
        loudFrames: loudFramesRef.current,
        peakDb: peakDbRef.current,
        hasMetering: hasMeteringRef.current,
        mode: activeSpeakingTask.mode,
        targetSentence: activeSpeakingTask.targetSentence || '',
        questionPrompt: activeSpeakingTask.questionPrompt || '',
        turnIndex: speakingIdx + 1,
      });
      if (evalRes?.silent) {
        setVoiceErrorMsg(evalRes.detail || 'Ses algılanmadı, lütfen tekrar deneyin.');
        return;
      }
      const nextSpeak = [...speakingResults, evalRes];
      setSpeakingResults(nextSpeak);
      setCurrentVoiceEval(evalRes);
    } catch (_) {
      setVoiceErrorMsg('Ses değerlendirilemedi, tekrar deneyin veya bölümü atlayın.');
    } finally {
      setIsEvaluatingVoice(false);
    }
  };

  const handleNextSpeaking = () => {
    setCurrentVoiceEval(null);
    setVoiceErrorMsg('');
    if (speakingIdx + 1 < speakingTasks.length) {
      setSpeakingIdx((i) => i + 1);
    } else {
      finishExam({ finalSpeaking: speakingResults });
    }
  };

  const handleSkipSpeaking = () => {
    const nextSkip = Array.from(new Set([...skippedSections, 'speaking']));
    setSkippedSections(nextSkip);
    finishExam({ finalSkipped: nextSkip });
  };

  // Overall progress bar calculation
  const stageIdx = Math.max(0, STAGE_ORDER.indexOf(stage));
  const stageFraction =
    stage === 'grammarVocab'
      ? Math.min(1, adaptiveSession.history.length / ADAPTIVE_CONFIG.minAdaptiveQuestions)
      : stage === 'reading'
      ? (readingIdx + 1) / Math.max(1, readingQuestions.length)
      : stage === 'listening'
      ? (listeningIdx + 1) / Math.max(1, listeningBank.length)
      : stage === 'writing'
      ? (writingIdx + 1) / Math.max(1, writingTasks.length)
      : stage === 'speaking'
      ? (speakingIdx + 1) / Math.max(1, speakingTasks.length)
      : 1;
  const totalProgressPct = stage === 'result' ? 100 : Math.min(98, Math.round(((stageIdx + stageFraction) / 5) * 100));

  const renderDontKnowBtn = (onPress) => (
    <TouchableOpacity
      style={styles.dontKnowBtn}
      onPress={onPress}
      disabled={pickedOpt !== null}
      activeOpacity={0.8}
    >
      <Ionicons name="help-circle-outline" size={15} color={theme.textSecondary} />
      <Text style={styles.dontKnowText}>Bilmiyorum (Tahmin Etme)</Text>
    </TouchableOpacity>
  );

  // [web] Desktop window; same questions and scoring.
  if (isDesktop) {
    const pick = (item, onPick, onNext, last, label, extra) => item && {
      text: item.q, options: item.options, correct: item.correct, explanation: item.trExplanation, picked: pickedOpt, unknown: ADAPTIVE_CONFIG.dontKnowOptionValue, onPick, onNext, last, label, ...extra,
    };
    const question = stage === 'grammarVocab' ? pick(currentAdaptiveQ, handlePickAdaptive, handleAdvanceAdaptive, adaptiveShouldStop, `${isTr ? 'Soru' : 'Question'} ${adaptiveSession.history.length + (pickedOpt === null ? 1 : 0)}, ${currentAdaptiveQ?.level}`)
      : stage === 'reading' ? pick(activeReadingQ, handlePickReading, handleAdvanceReading, readingIdx + 1 >= readingQuestions.length, `${isTr ? 'Soru' : 'Question'} ${readingIdx + 1}/${readingQuestions.length}`, { passage: activeReadingQ?.passageText, passageTitle: activeReadingQ?.passageTitle })
        : stage === 'listening' ? pick(activeListeningQ, handlePickListening, handleAdvanceListening, listeningIdx + 1 >= listeningBank.length, `${isTr ? 'Soru' : 'Question'} ${listeningIdx + 1}/${listeningBank.length}`, { audio: { played: hasPlayedAudio, replayed: replayUsed, onPlay: handlePlayListening } }) : null;
    return (
      <>
        <PlacementDialog
          open={visible} onClose={onClose} target={levelUpTarget} stage={stage} stageNo={stageIdx + 1} progress={totalProgressPct} question={question} result={finalResult}
          onRefresh={() => fetchFreshGroqExamPack(true)} refreshing={refreshingPack} onWord={(word, context) => setLookupState({ visible: true, word, context })}
          writing={stage === 'writing' && activeWritingTask ? { ...activeWritingTask, text: writingText, onText: setWritingText, busy: writingBusy, onSubmit: handleSubmitWriting, onSkip: handleSkipWriting } : null}
          speaking={stage === 'speaking' && activeSpeakingTask ? { title: activeSpeakingTask.title, instruction: activeSpeakingTask.instruction, text: activeSpeakingTask.mode === 'read_aloud' ? activeSpeakingTask.targetSentence : activeSpeakingTask.questionPrompt, recording: isRecording, busy: isEvaluatingVoice, error: voiceErrorMsg, result: currentVoiceEval, onStart: handleStartVoice, onStop: handleStopVoice, onNext: handleNextSpeaking, onSkip: handleSkipSpeaking } : null}
        />
        <WordLookupModal visible={lookupState.visible} word={lookupState.word} contextSentence={lookupState.context} saveOnlyMode onClose={() => setLookupState({ visible: false, word: '', context: '' })} />
      </>
    );
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          {/* Header */}
          <View style={styles.headerRow}>
            <View style={{ flex: 1, marginRight: 10 }}>
              <Text style={styles.eyebrow}>
                {levelUpTarget?.to
                  ? `${levelUpTarget.from} → ${levelUpTarget.to} SEVİYE ATLAMA SINAVI`
                  : 'ADAPTİF CEFR SEVİYE BELİRLEME'}
              </Text>
              <Text style={styles.title} numberOfLines={1}>
                {stage === 'result'
                  ? 'Sınav Sonuçların'
                  : `Bölüm ${stageIdx + 1}/5 • ${SECTION_LABELS_TR[stage] || ''}`}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              {(stage === 'grammarVocab' || stage === 'reading' || stage === 'listening') && (
                <TouchableOpacity
                  onPress={() => fetchFreshGroqExamPack(true)}
                  disabled={refreshingPack}
                  activeOpacity={0.8}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: 999,
                    backgroundColor: theme.surfaceTint2 || 'rgba(56, 189, 248, 0.14)',
                    borderWidth: 1,
                    borderColor: theme.borderTint || 'rgba(56, 189, 248, 0.35)',
                  }}
                >
                  {refreshingPack ? (
                    <ActivityIndicator size="small" color={theme.accentStrong || '#38bdf8'} />
                  ) : (
                    <Ionicons name="refresh" size={14} color={theme.accentStrong || '#38bdf8'} />
                  )}
                  <Text style={{ fontSize: 11.5, fontWeight: '800', color: theme.accentStrong || '#38bdf8' }}>
                    {isTr ? 'Değiştir' : 'Refresh'}
                  </Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity onPress={onClose} style={{ padding: 2 }}>
                <Ionicons name="close-circle" size={26} color="#94a3b8" />
              </TouchableOpacity>
            </View>
          </View>

          {/* Progress Bar */}
          {stage !== 'result' && (
            <View style={{ gap: 4, marginBottom: 12 }}>
              <View style={styles.progressTrack}>
                <LinearGradient
                  colors={['#38bdf8', '#34d399']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={[styles.progressFill, { width: `${totalProgressPct}%` }]}
                />
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={styles.progressSub}>İlerleme: %{totalProgressPct}</Text>
                <Text style={styles.progressSub}>~10–12 dk</Text>
              </View>
            </View>
          )}

          {/* STAGE 1: ADAPTIVE GRAMMAR & VOCAB */}
          {stage === 'grammarVocab' && currentAdaptiveQ && (
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 16 }}>
              <View style={styles.metaPillRow}>
                <View style={styles.metaPill}>
                  <Text style={styles.metaPillText}>
                    Soru {adaptiveSession.history.length + 1} • Seviye {currentAdaptiveQ.level}
                  </Text>
                </View>
                <View style={[styles.metaPill, { borderColor: 'rgba(167, 139, 250, 0.4)' }]}>
                  <Text style={[styles.metaPillText, { color: '#c4b5fd' }]}>
                    {currentAdaptiveQ.skill === 'vocabulary' ? 'Kelime' : 'Gramer'}
                  </Text>
                </View>
              </View>

              <View style={styles.questionBox}>
                <TappableText
                  text={currentAdaptiveQ.q}
                  baseStyle={styles.questionText}
                  neonColor={theme.accentStrong || '#38bdf8'}
                  onWordPress={(word, ctx) => setLookupState({ visible: true, word, context: ctx })}
                />
              </View>

              <View style={{ gap: 8 }}>
                {currentAdaptiveQ.options.map((opt, idx) => {
                  const isSel = pickedOpt === opt;
                  const isRight = opt === currentAdaptiveQ.correct;
                  const showResult = pickedOpt !== null;
                  return (
                    <TouchableOpacity
                      key={`aq_${idx}`}
                      style={[
                        styles.optionBtn,
                        showResult && isRight && { borderColor: theme.success, backgroundColor: theme.successSoft },
                        showResult && isSel && !isRight && { borderColor: theme.danger, backgroundColor: theme.dangerSoft },
                      ]}
                      onPress={() => handlePickAdaptive(opt)}
                      disabled={pickedOpt !== null}
                      activeOpacity={0.82}
                    >
                      <Text
                        style={[
                          styles.optionText,
                          showResult && isRight && { color: theme.successStrong, fontWeight: '700' },
                          showResult && isSel && !isRight && { color: theme.dangerStrong },
                        ]}
                      >
                        {opt}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
                {pickedOpt === null && renderDontKnowBtn(() => handlePickAdaptive(ADAPTIVE_CONFIG.dontKnowOptionValue))}
              </View>

              {pickedOpt !== null && (
                <View
                  style={{
                    backgroundColor: pickedOpt === currentAdaptiveQ.correct ? theme.successSoft : theme.dangerSoft,
                    borderColor: pickedOpt === currentAdaptiveQ.correct ? theme.success : theme.danger,
                    borderWidth: 1,
                    borderRadius: 12,
                    padding: 12,
                    gap: 8,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: '800',
                      color: pickedOpt === currentAdaptiveQ.correct ? theme.successStrong : theme.dangerStrong,
                    }}
                  >
                    {pickedOpt === currentAdaptiveQ.correct
                      ? 'Doğru!'
                      : `Yanlış — Doğru cevap: "${currentAdaptiveQ.correct}"`}
                  </Text>
                  {!!currentAdaptiveQ.trExplanation && (
                    <Text style={{ fontSize: 12, color: theme.textPrimary, lineHeight: 17 }}>
                      {currentAdaptiveQ.trExplanation}
                    </Text>
                  )}
                  <TouchableOpacity style={styles.primaryBtn} onPress={handleAdvanceAdaptive} activeOpacity={0.85}>
                    <Text style={styles.primaryBtnText}>
                      {adaptiveShouldStop ? 'Okuma Bölümüne Geç →' : 'Sonraki Soru →'}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
            </ScrollView>
          )}

          {/* STAGE 2: READING COMPREHENSION */}
          {stage === 'reading' && activeReadingQ && (
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 16 }}>
              <Text style={styles.sectionCounter}>
                Okuma Sorusu {readingIdx + 1} / {readingQuestions.length} • {activeReadingQ.passageTitle}
              </Text>
              <View style={styles.passageCard}>
                <TappableText
                  text={activeReadingQ.passageText}
                  baseStyle={styles.passageText}
                  neonColor={theme.accentStrong || '#38bdf8'}
                  onWordPress={(word, ctx) => setLookupState({ visible: true, word, context: ctx })}
                />
              </View>
              <View style={styles.questionBox}>
                <TappableText
                  text={activeReadingQ.q}
                  baseStyle={styles.questionText}
                  neonColor={theme.accentStrong || '#38bdf8'}
                  onWordPress={(word, ctx) => setLookupState({ visible: true, word, context: ctx })}
                />
              </View>
              <View style={{ gap: 8 }}>
                {activeReadingQ.options.map((opt, idx) => {
                  const isSel = pickedOpt === opt;
                  const isRight = opt === activeReadingQ.correct;
                  const showResult = pickedOpt !== null;
                  return (
                    <TouchableOpacity
                      key={`rq_${idx}`}
                      style={[
                        styles.optionBtn,
                        showResult && isRight && { borderColor: theme.success, backgroundColor: theme.successSoft },
                        showResult && isSel && !isRight && { borderColor: theme.danger, backgroundColor: theme.dangerSoft },
                      ]}
                      onPress={() => handlePickReading(opt)}
                      disabled={pickedOpt !== null}
                      activeOpacity={0.82}
                    >
                      <Text
                        style={[
                          styles.optionText,
                          showResult && isRight && { color: theme.successStrong, fontWeight: '700' },
                          showResult && isSel && !isRight && { color: theme.dangerStrong },
                        ]}
                      >
                        {opt}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
                {pickedOpt === null && renderDontKnowBtn(() => handlePickReading(ADAPTIVE_CONFIG.dontKnowOptionValue))}
              </View>

              {pickedOpt !== null && (
                <View
                  style={{
                    backgroundColor: pickedOpt === activeReadingQ.correct ? theme.successSoft : theme.dangerSoft,
                    borderColor: pickedOpt === activeReadingQ.correct ? theme.success : theme.danger,
                    borderWidth: 1,
                    borderRadius: 12,
                    padding: 12,
                    gap: 8,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: '800',
                      color: pickedOpt === activeReadingQ.correct ? theme.successStrong : theme.dangerStrong,
                    }}
                  >
                    {pickedOpt === activeReadingQ.correct
                      ? 'Doğru!'
                      : `Yanlış — Doğru cevap: "${activeReadingQ.correct}"`}
                  </Text>
                  {!!activeReadingQ.trExplanation && (
                    <Text style={{ fontSize: 12, color: theme.textPrimary, lineHeight: 17 }}>
                      {activeReadingQ.trExplanation}
                    </Text>
                  )}
                  <TouchableOpacity style={styles.primaryBtn} onPress={handleAdvanceReading} activeOpacity={0.85}>
                    <Text style={styles.primaryBtnText}>
                      {readingIdx + 1 < readingQuestions.length ? 'Sonraki Soru →' : 'Dinleme Bölümüne Geç →'}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
            </ScrollView>
          )}

          {/* STAGE 3: LISTENING (1 Replay Limit) */}
          {stage === 'listening' && activeListeningQ && (
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 16 }}>
              <Text style={styles.sectionCounter}>
                Dinleme Sorusu {listeningIdx + 1} / {listeningBank.length} • Seviye {activeListeningQ.level}
              </Text>

              <TouchableOpacity
                style={[styles.listenCard, hasPlayedAudio && replayUsed && { opacity: 0.6 }]}
                onPress={handlePlayListening}
                disabled={hasPlayedAudio && replayUsed}
                activeOpacity={0.85}
              >
                <Ionicons name="volume-high" size={24} color={theme.accentStrong} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.listenTitle}>
                    {!hasPlayedAudio
                      ? 'Ses Kaydını Dinle'
                      : replayUsed
                      ? 'Tekrar Dinleme Hakkı Kullanıldı'
                      : 'Tekrar Dinle (1 Hak Kaldı)'}
                  </Text>
                  <Text style={styles.listenSub}>
                    {hasPlayedAudio ? 'Doğru seçeneği aşağıdan işaretle.' : 'Her soruda 1 tekrar dinleme hakkın var.'}
                  </Text>
                </View>
              </TouchableOpacity>

              <View style={styles.questionBox}>
                <TappableText
                  text={activeListeningQ.q}
                  baseStyle={styles.questionText}
                  neonColor={theme.accentStrong || '#38bdf8'}
                  onWordPress={(word, ctx) => setLookupState({ visible: true, word, context: ctx })}
                />
              </View>

              <View style={{ gap: 8 }}>
                {activeListeningQ.options.map((opt, idx) => {
                  const isSel = pickedOpt === opt;
                  const isRight = opt === activeListeningQ.correct;
                  const showResult = pickedOpt !== null;
                  return (
                    <TouchableOpacity
                      key={`lq_${idx}`}
                      style={[
                        styles.optionBtn,
                        showResult && isRight && { borderColor: theme.success, backgroundColor: theme.successSoft },
                        showResult && isSel && !isRight && { borderColor: theme.danger, backgroundColor: theme.dangerSoft },
                      ]}
                      onPress={() => handlePickListening(opt)}
                      disabled={pickedOpt !== null}
                      activeOpacity={0.82}
                    >
                      <Text
                        style={[
                          styles.optionText,
                          showResult && isRight && { color: theme.successStrong, fontWeight: '700' },
                          showResult && isSel && !isRight && { color: theme.dangerStrong },
                        ]}
                      >
                        {opt}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
                {pickedOpt === null && renderDontKnowBtn(() => handlePickListening(ADAPTIVE_CONFIG.dontKnowOptionValue))}
              </View>

              {pickedOpt !== null && (
                <View
                  style={{
                    backgroundColor: pickedOpt === activeListeningQ.correct ? theme.successSoft : theme.dangerSoft,
                    borderColor: pickedOpt === activeListeningQ.correct ? theme.success : theme.danger,
                    borderWidth: 1,
                    borderRadius: 12,
                    padding: 12,
                    gap: 8,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: '800',
                      color: pickedOpt === activeListeningQ.correct ? theme.successStrong : theme.dangerStrong,
                    }}
                  >
                    {pickedOpt === activeListeningQ.correct
                      ? 'Doğru!'
                      : `Yanlış — Doğru cevap: "${activeListeningQ.correct}"`}
                  </Text>
                  {!!activeListeningQ.trExplanation && (
                    <Text style={{ fontSize: 12, color: theme.textPrimary, lineHeight: 17 }}>
                      {activeListeningQ.trExplanation}
                    </Text>
                  )}
                  <TouchableOpacity style={styles.primaryBtn} onPress={handleAdvanceListening} activeOpacity={0.85}>
                    <Text style={styles.primaryBtnText}>
                      {listeningIdx + 1 < listeningBank.length ? 'Sonraki Soru →' : 'Yazma Bölümüne Geç →'}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
            </ScrollView>
          )}

          {/* STAGE 4: WRITING (2 Tasks, Skippable) */}
          {stage === 'writing' && activeWritingTask && (
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 16 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={styles.sectionCounter}>{activeWritingTask.title}</Text>
                <TouchableOpacity onPress={handleSkipWriting} style={styles.skipPill}>
                  <Text style={styles.skipPillText}>Bu Bölümü Atla</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.questionBox}>
                <Text style={styles.questionText}>{isTr ? activeWritingTask.promptTr : activeWritingTask.promptEn}</Text>
              </View>

              <TextInput
                value={writingText}
                onChangeText={setWritingText}
                placeholder={activeWritingTask.placeholder}
                placeholderTextColor={theme.textMuted}
                multiline
                style={styles.writingInput}
              />

              <TouchableOpacity
                style={[styles.primaryBtn, (!writingText.trim() || writingBusy) && { opacity: 0.55 }]}
                onPress={handleSubmitWriting}
                disabled={!writingText.trim() || writingBusy}
              >
                {writingBusy ? (
                  <ActivityIndicator size="small" color="#04131a" />
                ) : (
                  <Text style={styles.primaryBtnText}>
                    {writingIdx + 1 < writingTasks.length ? 'Gönder ve Sonraki Göreve Geç' : 'Yazmayı Tamamla'}
                  </Text>
                )}
              </TouchableOpacity>
            </ScrollView>
          )}

          {/* STAGE 5: SPEAKING (Read-Aloud + Short Free Response, Skippable) */}
          {stage === 'speaking' && activeSpeakingTask && (
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 16 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={styles.sectionCounter}>{activeSpeakingTask.title}</Text>
                <TouchableOpacity onPress={handleSkipSpeaking} style={styles.skipPill}>
                  <Text style={styles.skipPillText}>Bu Bölümü Atla</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.questionBox}>
                <Text style={styles.listenSub}>{activeSpeakingTask.instruction}</Text>
                <Text style={[styles.questionText, { marginTop: 6 }]}>
                  {activeSpeakingTask.mode === 'read_aloud'
                    ? `"${activeSpeakingTask.targetSentence}"`
                    : activeSpeakingTask.questionPrompt}
                </Text>
              </View>

              {!!voiceErrorMsg && (
                <View style={styles.errorBanner}>
                  <Text style={styles.errorBannerText}>{voiceErrorMsg}</Text>
                </View>
              )}

              {!currentVoiceEval ? (
                <TouchableOpacity
                  style={[styles.micBtn, isRecording && styles.micBtnRecording]}
                  onPress={isRecording ? handleStopVoice : handleStartVoice}
                  disabled={isEvaluatingVoice}
                >
                  {isEvaluatingVoice ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : (
                    <>
                      <Ionicons name={isRecording ? 'stop' : 'mic'} size={22} color="#ffffff" />
                      <Text style={styles.micBtnText}>
                        {isRecording ? 'Kaydı Durdur ve Değerlendir' : 'Mikrofona Bas ve Konuş'}
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
              ) : (
                <View style={styles.voiceResultCard}>
                  <Text style={styles.voiceTranscript}>"{currentVoiceEval.transcript}"</Text>
                  <Text style={styles.voiceMeta}>
                    Akıcılık: %{currentVoiceEval.fluencyScore} • Telaffuz: %{currentVoiceEval.pronunciationScore}
                  </Text>
                  <TouchableOpacity style={styles.primaryBtn} onPress={handleNextSpeaking}>
                    <Text style={styles.primaryBtnText}>
                      {speakingIdx + 1 < speakingTasks.length ? 'Sonraki Konuşma Görevi' : 'Sınavı Bitir ve Sonucu Gör'}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
            </ScrollView>
          )}

          {/* RESULT SCREEN */}
          {stage === 'result' && finalResult && (
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 16 }}>
              <LinearGradient
                colors={['rgba(56, 189, 248, 0.16)', 'rgba(52, 211, 153, 0.12)']}
                style={styles.resultHero}
              >
                <Text style={styles.resultCefr}>{finalResult.cefr}</Text>
                <Text style={styles.resultTitle}>{finalResult.title}</Text>
                <View style={styles.confidencePill}>
                  <Ionicons name="shield-checkmark-outline" size={14} color="#34d399" />
                  <Text style={styles.confidenceText}>
                    Güven Skoru: %{finalResult.confidenceScore}
                    {finalResult.isPartialConfidence ? ' (Kısmi Güven - Atlanan Bölüm Var)' : ''}
                  </Text>
                </View>
              </LinearGradient>

              {!!finalResult.sectionGapNote && (
                <View style={styles.gapAlert}>
                  <Ionicons name="information-circle-outline" size={16} color="#fbbf24" />
                  <Text style={styles.gapAlertText}>{finalResult.sectionGapNote}</Text>
                </View>
              )}

              {/* 5 Section Breakdown */}
              <View style={styles.sectionGrid}>
                {Object.entries(finalResult.sectionScores || {}).map(([key, score]) => (
                  <View key={key} style={styles.sectionRow}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={styles.sectionRowLabel}>{SECTION_LABELS_TR[key] || key}</Text>
                      <Text style={styles.sectionRowVal}>
                        {score === null
                          ? 'Atlandı'
                          : `${finalResult.sectionCefrs?.[key] || ''} • %${score}`}
                      </Text>
                    </View>
                    <View style={styles.miniTrack}>
                      <View
                        style={[
                          styles.miniFill,
                          { width: `${score === null ? 0 : score}%` },
                        ]}
                      />
                    </View>
                  </View>
                ))}
              </View>

              {/* Strongest & Weakest Summary */}
              <View style={styles.summaryPairRow}>
                <View style={[styles.summaryBox, { borderColor: 'rgba(52, 211, 153, 0.35)' }]}>
                  <Text style={styles.summaryLabel}>En Güçlü Alan</Text>
                  <Text style={[styles.summaryVal, { color: theme.successStrong }]}>
                    {finalResult.strongArea?.label} ({finalResult.strongArea?.cefr})
                  </Text>
                </View>
                <View style={[styles.summaryBox, { borderColor: 'rgba(251, 191, 36, 0.35)' }]}>
                  <Text style={styles.summaryLabel}>Geliştirilecek Alan</Text>
                  <Text style={[styles.summaryVal, { color: '#fbbf24' }]}>
                    {finalResult.weakArea?.label} ({finalResult.weakArea?.cefr})
                  </Text>
                </View>
              </View>

              {/* Wrong Answers Review */}
              {Array.isArray(finalResult.mistakes) && finalResult.mistakes.length > 0 && (
                <View style={{ gap: 8 }}>
                  <Text style={{ fontSize: 13, fontWeight: '800', color: theme.textPrimary }}>
                    Yanlış Yaptığın Sorular ({finalResult.mistakes.length})
                  </Text>
                  {finalResult.mistakes.slice(0, 8).map((m, idx) => (
                    <View
                      key={`res_m_${idx}`}
                      style={{
                        backgroundColor: theme.surfaceVariant,
                        borderRadius: 12,
                        padding: 10,
                        borderWidth: 1,
                        borderColor: theme.borderStrong,
                        gap: 3,
                      }}
                    >
                      <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textPrimary }}>
                        {m.original}
                      </Text>
                      {!!m.userAnswer && (
                        <Text style={{ fontSize: 11.5, color: theme.dangerStrong }}>
                          Senin cevabın: {m.userAnswer}
                        </Text>
                      )}
                      <Text style={{ fontSize: 11.5, fontWeight: '700', color: theme.successStrong }}>
                        Doğrusu: {m.corrected}
                      </Text>
                      {!!m.explanation && (
                        <Text style={{ fontSize: 11, color: theme.textSecondary, lineHeight: 15 }}>
                          {m.explanation}
                        </Text>
                      )}
                    </View>
                  ))}
                </View>
              )}

              <TouchableOpacity style={styles.primaryBtn} onPress={onClose}>
                <Text style={styles.primaryBtnText}>Progress'te Detayları Gör</Text>
              </TouchableOpacity>
            </ScrollView>
          )}
        </View>
      </View>

      <WordLookupModal
        visible={lookupState.visible}
        word={lookupState.word}
        contextSentence={lookupState.context}
        saveOnlyMode={true}
        useInline={true}
        onClose={() => setLookupState({ visible: false, word: '', context: '' })}
      />
    </Modal>
  );
}

const createStyles = (theme) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: theme.isLight ? 'rgba(15, 23, 42, 0.45)' : 'rgba(2, 6, 23, 0.85)',
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: 14,
      paddingVertical: 24,
    },
    sheet: {
      width: '100%',
      backgroundColor: theme.modalSurface || theme.surfaceSolid,
      borderRadius: 24,
      padding: 18,
      maxHeight: '88%',
      borderWidth: 1,
      borderColor: theme.borderStrong,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 10,
    },
    eyebrow: {
      fontSize: 10.5,
      fontWeight: '800',
      color: theme.accentStrong,
      letterSpacing: 0.6,
    },
    title: {
      fontSize: 16.5,
      fontWeight: '800',
      color: theme.textPrimary,
      marginTop: 2,
    },
    progressTrack: {
      height: 6,
      borderRadius: 3,
      backgroundColor: theme.surfaceVariant,
      overflow: 'hidden',
    },
    progressFill: {
      height: '100%',
      borderRadius: 3,
    },
    progressSub: {
      fontSize: 11,
      color: theme.textSecondary,
      fontWeight: '600',
    },
    metaPillRow: {
      flexDirection: 'row',
      gap: 8,
    },
    metaPill: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 8,
      backgroundColor: theme.accentSoft,
      borderWidth: 1,
      borderColor: theme.accent,
    },
    metaPillText: {
      fontSize: 11,
      fontWeight: '700',
      color: theme.accentStrong,
    },
    sectionCounter: {
      fontSize: 12,
      fontWeight: '700',
      color: theme.textSecondary,
    },
    passageCard: {
      backgroundColor: theme.surfaceVariant,
      borderRadius: 14,
      padding: 13,
      borderWidth: 1,
      borderColor: theme.border,
    },
    passageText: {
      fontSize: 13.5,
      lineHeight: 20,
      color: theme.textPrimary,
    },
    questionBox: {
      backgroundColor: theme.surfaceVariant,
      borderRadius: 14,
      padding: 14,
      borderWidth: 1,
      borderColor: theme.border,
    },
    questionText: {
      fontSize: 15,
      fontWeight: '700',
      color: theme.textPrimary,
      lineHeight: 22,
    },
    optionBtn: {
      backgroundColor: theme.surface,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 13,
      borderWidth: 1,
      borderColor: theme.borderStrong,
    },
    optionBtnSelected: {
      borderColor: theme.accent,
      backgroundColor: theme.accentSoft,
    },
    optionText: {
      fontSize: 14,
      fontWeight: '600',
      color: theme.textPrimary,
    },
    dontKnowBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 10,
      borderRadius: 10,
      backgroundColor: theme.surfaceVariant,
    },
    dontKnowText: {
      fontSize: 12.5,
      color: theme.textSecondary,
      fontWeight: '600',
    },
    listenCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      backgroundColor: theme.accentSoft,
      borderWidth: 1,
      borderColor: theme.accent,
      borderRadius: 14,
      padding: 14,
    },
    listenTitle: {
      fontSize: 14,
      fontWeight: '700',
      color: theme.textPrimary,
    },
    listenSub: {
      fontSize: 12,
      color: theme.textSecondary,
      marginTop: 2,
    },
    writingInput: {
      minHeight: 110,
      backgroundColor: theme.inputBg || theme.surfaceVariant,
      borderRadius: 14,
      padding: 13,
      borderWidth: 1,
      borderColor: theme.borderStrong,
      color: theme.textPrimary,
      fontSize: 14,
      textAlignVertical: 'top',
    },
    skipPill: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 8,
      backgroundColor: theme.surfaceVariant,
    },
    skipPillText: {
      fontSize: 11.5,
      fontWeight: '700',
      color: theme.textSecondary,
    },
    micBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: theme.accent,
      paddingVertical: 15,
      borderRadius: 14,
    },
    micBtnRecording: {
      backgroundColor: theme.danger,
    },
    micBtnText: {
      fontSize: 14,
      fontWeight: '700',
      color: theme.onAccent,
    },
    errorBanner: {
      backgroundColor: theme.dangerSoft,
      borderRadius: 10,
      padding: 10,
      borderWidth: 1,
      borderColor: theme.danger,
    },
    errorBannerText: {
      fontSize: 12,
      color: theme.dangerStrong,
    },
    voiceResultCard: {
      backgroundColor: theme.surfaceVariant,
      borderRadius: 14,
      padding: 14,
      gap: 10,
      borderWidth: 1,
      borderColor: theme.success,
    },
    voiceTranscript: {
      fontSize: 13.5,
      color: theme.textPrimary,
      fontStyle: 'italic',
    },
    voiceMeta: {
      fontSize: 12,
      color: theme.successStrong,
      fontWeight: '700',
    },
    primaryBtn: {
      backgroundColor: theme.accent,
      borderRadius: 13,
      paddingVertical: 13,
      alignItems: 'center',
      justifyContent: 'center',
    },
    primaryBtnText: {
      fontSize: 14,
      fontWeight: '800',
      color: theme.onAccent,
    },
    resultHero: {
      borderRadius: 16,
      padding: 16,
      alignItems: 'center',
      gap: 6,
      borderWidth: 1,
      borderColor: theme.success,
      backgroundColor: theme.surfaceVariant,
    },
    resultCefr: {
      fontSize: 38,
      fontWeight: '900',
      color: theme.successStrong,
    },
    resultTitle: {
      fontSize: 15,
      fontWeight: '700',
      color: theme.textPrimary,
      textAlign: 'center',
    },
    confidencePill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      marginTop: 2,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 999,
      backgroundColor: theme.surface,
    },
    confidenceText: {
      fontSize: 11.5,
      fontWeight: '700',
      color: theme.successStrong,
    },
    gapAlert: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: theme.warningSoft,
      borderWidth: 1,
      borderColor: theme.warning,
      borderRadius: 12,
      padding: 10,
    },
    gapAlertText: {
      flex: 1,
      fontSize: 12,
      color: theme.warningStrong,
      lineHeight: 17,
    },
    sectionGrid: {
      backgroundColor: theme.surfaceVariant,
      borderRadius: 14,
      padding: 12,
      gap: 10,
      borderWidth: 1,
      borderColor: theme.border,
    },
    sectionRow: {
      gap: 4,
    },
    sectionRowLabel: {
      fontSize: 12.5,
      fontWeight: '700',
      color: theme.textPrimary,
    },
    sectionRowVal: {
      fontSize: 12,
      fontWeight: '700',
      color: theme.accentStrong,
    },
    miniTrack: {
      height: 6,
      borderRadius: 3,
      backgroundColor: theme.border,
      overflow: 'hidden',
    },
    miniFill: {
      height: '100%',
      borderRadius: 3,
      backgroundColor: theme.accent,
    },
    summaryPairRow: {
      flexDirection: 'row',
      gap: 8,
    },
    summaryBox: {
      flex: 1,
      backgroundColor: theme.surfaceVariant,
      borderRadius: 12,
      padding: 10,
      borderWidth: 1,
      gap: 3,
    },
    summaryLabel: {
      fontSize: 10.5,
      color: theme.textSecondary,
      fontWeight: '600',
    },
    summaryVal: {
      fontSize: 12.5,
      fontWeight: '800',
      color: theme.textPrimary,
    },
  });
