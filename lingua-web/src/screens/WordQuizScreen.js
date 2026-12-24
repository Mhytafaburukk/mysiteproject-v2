// src/screens/WordQuizScreen.js - Classic & AI Gap-Fill Word Quiz
import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Pressable,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Animated,
  Easing
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { useIsDesktop } from '../hooks/useWebLayout';
import QuizView from '../web/pages/QuizView';
import { useNav } from '../context/NavigationContext';
import Header from '../components/Header';
import TappableText from '../components/TappableText';
import WordLookupModal from '../components/WordLookupModal';
import LinguaMascot from '../components/LinguaMascot';
import MascotTipBanner from '../components/MascotTipBanner';
import AdInterstitialModal from '../components/AdInterstitialModal';
import { startNativeClock, pingPongEase } from '../utils/smoothClock';
import AIService from '../services/aiService';
import FsrsService from '../services/fsrsService';
import Storage from '../services/storage';
import { speakWord } from '../services/speech';
import { filterWordsForCefr } from '../utils/cefrWords';
import GAP_FILL_SENTENCES, {
  getGapFillWordMeaning,
  isFullSentenceMeaning,
} from '../data/gapFillSentences';

const SESSION_LIMIT = 15;

export default function WordQuizScreen({ embedded = false }) {
  const {
    user,
    isPro,
    userCefr = 'B1',
    nextCefr = 'B2',
    markWordMastered,
    knownWords,
    masteredWords,
    recordStreakActivity,
    streakCelebration,
    toggleSavedWord,
    isSavedWord,
    recordWrongWord,
  } = useAuth();
  const { getWordList, nativeLang, learningLang, direction, t } = useLanguage();
  const { getPageTheme } = useTheme();
  const { screenParams, resetTo, navigate } = useNav();
  const theme = getPageTheme('WordQuiz');
  const isDesktop = useIsDesktop();

  const practiceSource = screenParams?.practiceSource;
  const savedDeck = useMemo(() => {
    const isCustom =
      (practiceSource === 'saved' || practiceSource === 'learned') &&
      Array.isArray(screenParams?.customWords);
    const raw = isCustom ? screenParams.customWords : [];
    return raw
      .map((item) => {
        const lw = String(item?.learningWord || item?.word || '').trim();
        const nw = String(item?.nativeWord || item?.meaning || lw).trim();
        if (!lw) return null;
        return {
          word: lw,
          meaning: nw,
          learningWord: lw,
          nativeWord: nw,
          enWord: String(item?.enWord || lw).trim(),
          sourceLang: item?.sourceLang || 'auto',
        };
      })
      .filter(Boolean);
  }, [screenParams, practiceSource]);

  const isSavedMode = savedDeck.length > 0;
  const isLearnedDeck = isSavedMode && practiceSource === 'learned';

  const [quizMode, setQuizMode] = useState('classic'); // 'classic' or 'ai'
  const [currentWord, setCurrentWord] = useState(null);
  const [options, setOptions] = useState([]);
  const [selectedOption, setSelectedOption] = useState(null);
  const [isAnswered, setIsAnswered] = useState(false);
  const [streak, setStreak] = useState(0);
  const [aiSentence, setAiSentence] = useState(null);
  const [userGroqKey, setUserGroqKey] = useState('');
  const [loadingAiWords, setLoadingAiWords] = useState(false);
  const [questionIndex, setQuestionIndex] = useState(1);
  const [correctCount, setCorrectCount] = useState(0);
  const [newMasteredCount, setNewMasteredCount] = useState(0);
  const [sessionComplete, setSessionComplete] = useState(false);
  const [showAdModal, setShowAdModal] = useState(false);
  const [lastAnswerStatus, setLastAnswerStatus] = useState(null); // null | 'new_mastered' | 'already_mastered' | 'wrong'
  const [wrongAnswers, setWrongAnswers] = useState([]);
  const [savingGapWord, setSavingGapWord] = useState(false);
  const [lookupState, setLookupState] = useState({
    visible: false,
    word: '',
    context: '',
    fallbackMeaning: '',
  });

  const usedGapIndicesRef = useRef([]);
  const sessionAskedWordsRef = useRef(new Set());
  const aiQuizQueueRef = useRef([]);
  const aiGapQueueRef = useRef([]);
  const aiFetchingRef = useRef(false);
  const lastTargetRef = useRef(null);

  const progressAnim = useRef(new Animated.Value(0)).current;
  const celebrateScale = useRef(new Animated.Value(0.45)).current;
  const celebrateOpacity = useRef(new Animated.Value(0)).current;
  const cardSlideY = useRef(new Animated.Value(30)).current;
  const celClock = useRef(new Animated.Value(0)).current;

  const words = getWordList();
  const isRev = !isSavedMode && direction === 'native_to_learning';
  const effectiveLearningLang = nativeLang === 'en' ? 'tr' : 'en';

  const totalQuestions = useMemo(() => {
    if (isSavedMode) return Math.min(SESSION_LIMIT, Math.max(1, savedDeck.length));
    if (quizMode === 'ai') return Math.min(SESSION_LIMIT, GAP_FILL_SENTENCES.length);
    return Math.min(SESSION_LIMIT, words?.length || SESSION_LIMIT);
  }, [isSavedMode, savedDeck.length, quizMode, words?.length]);

  const prefetchAiQuestions = async (modeOverride = null, explicitKey = '') => {
    if (isSavedMode || aiFetchingRef.current) return;
    const key = (explicitKey || userGroqKey || '').trim();
    if (!key.startsWith('gsk_')) return;

    const targetMode = modeOverride || quizMode;
    const exclude = Array.from(
      new Set([...Array.from(sessionAskedWordsRef.current), ...(masteredWords || []).slice(-25)])
    );

    aiFetchingRef.current = true;
    setLoadingAiWords(true);
    try {
      if (targetMode === 'ai') {
        if (aiGapQueueRef.current.length >= 4) return;
        const res = await AIService.generateGapFillQuestions({
          nativeLang,
          count: 8,
          excludeWords: exclude,
          apiKey: key,
          cefrLevel: userCefr,
          nextCefr,
        });
        if (res?.ok && res.items?.length) {
          const fresh = res.items.filter(
            (it) => !sessionAskedWordsRef.current.has(String(it.answer || '').toLowerCase())
          );
          aiGapQueueRef.current = [...aiGapQueueRef.current, ...fresh];
        }
      } else {
        if (aiQuizQueueRef.current.length >= 4) return;
        const res = await AIService.generateQuizWords({
          learningLang: effectiveLearningLang,
          nativeLang,
          count: 8,
          excludeWords: exclude,
          apiKey: key,
          cefrLevel: userCefr,
          nextCefr,
        });
        if (res?.ok && res.items?.length) {
          const fresh = res.items.filter((it) => {
            const k = String(it.enWord || it.word || '').toLowerCase();
            return k && !sessionAskedWordsRef.current.has(k);
          });
          aiQuizQueueRef.current = [...aiQuizQueueRef.current, ...fresh];
        }
      }
    } catch (_) {
      // Fall back quietly to static bank
    } finally {
      aiFetchingRef.current = false;
      setLoadingAiWords(false);
    }
  };

  useEffect(() => {
    let active = true;
    Storage.getUserGroqApiKey(user?.username)
      .then((k) => {
        if (active) {
          const trimmed = k || '';
          setUserGroqKey(trimmed);
          if (trimmed.startsWith('gsk_') && !isSavedMode) {
            prefetchAiQuestions(quizMode, trimmed);
          }
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user?.username]);

  // Progress bar uses direct percentage width (no JS-thread Animated.timing blocking taps)

  useEffect(() => {
    if (isSavedMode && quizMode !== 'classic') {
      setQuizMode('classic');
      return;
    }
    aiQuizQueueRef.current = [];
    aiGapQueueRef.current = [];
    startNewSession();
  }, [quizMode, nativeLang, learningLang, direction, isSavedMode]);

  const isStreakModalOpen = Boolean(streakCelebration);

  useEffect(() => {
    if (!sessionComplete) {
      return undefined;
    }

    if (!isPro) {
      setShowAdModal(true);
    }

    celebrateScale.setValue(0.45);
    celebrateOpacity.setValue(0);
    cardSlideY.setValue(28);

    Animated.parallel([
      Animated.spring(celebrateScale, {
        toValue: 1,
        tension: 65,
        friction: 6,
        useNativeDriver: true,
      }),
      Animated.timing(celebrateOpacity, {
        toValue: 1,
        duration: 360,
        useNativeDriver: true,
      }),
      Animated.timing(cardSlideY, {
        toValue: 0,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();

    const celLoop = startNativeClock(celClock, 2800);
    return () => {
      celLoop.stop();
    };
  }, [sessionComplete]);

  const handleGoHome = () => {
    resetTo('Dashboard');
  };

  const startNewSession = (modeOverride = null) => {
    const targetMode = modeOverride || quizMode;
    sessionAskedWordsRef.current = new Set();
    usedGapIndicesRef.current = [];
    lastTargetRef.current = null;
    setQuestionIndex(1);
    setCorrectCount(0);
    setNewMasteredCount(0);
    setStreak(0);
    setSessionComplete(false);
    setLastAnswerStatus(null);
    setWrongAnswers([]);
    generateNewQuestion(targetMode);
    prefetchAiQuestions(targetMode);
  };

  const generateNewQuestion = (modeOverride = null) => {
    const activeMode = isSavedMode ? 'classic' : modeOverride || quizMode;
    setSelectedOption(null);
    setIsAnswered(false);
    setLastAnswerStatus(null);

    if (activeMode === 'ai') {
      let pickedAi = null;
      while (aiGapQueueRef.current.length > 0 && !pickedAi) {
        const cand = aiGapQueueRef.current.shift();
        const ck = String(cand?.answer || '').trim().toLowerCase();
        if (ck && !sessionAskedWordsRef.current.has(ck)) {
          pickedAi = cand;
          sessionAskedWordsRef.current.add(ck);
        }
      }
      if (aiGapQueueRef.current.length < 2) {
        prefetchAiQuestions('ai');
      }

      if (pickedAi) {
        const completedText = pickedAi.sentence.replace('_____', pickedAi.answer);
        const dictMeaning = getGapFillWordMeaning(pickedAi.answer, nativeLang, words);
        const rawAiMeaning = String(pickedAi.answerMeaning || '').trim();
        const wordOnlyMeaning =
          (rawAiMeaning && !isFullSentenceMeaning(rawAiMeaning) ? rawAiMeaning : '') ||
          dictMeaning ||
          rawAiMeaning;

        setCurrentWord({
          word: pickedAi.answer,
          learningWord: pickedAi.answer,
          enWord: pickedAi.answer,
          meaning: wordOnlyMeaning,
          nativeWord: wordOnlyMeaning,
          isAiGenerated: true,
        });
        setAiSentence({
          text: pickedAi.sentence,
          completedText,
          targetWord: pickedAi.answer,
          answerMeaning: wordOnlyMeaning,
          translatedSentence: pickedAi.translatedSentence,
          isAiGenerated: true,
        });
        const choices = [pickedAi.answer, ...(pickedAi.distractors || [])]
          .map((w) => ({
            label: w,
            isCorrect: w === pickedAi.answer,
          }))
          .sort(() => 0.5 - Math.random());
        setOptions(choices);
        return;
      }

      if (usedGapIndicesRef.current.length >= GAP_FILL_SENTENCES.length) {
        usedGapIndicesRef.current = [];
      }
      const available = GAP_FILL_SENTENCES.map((_, i) => i).filter(
        (i) => !usedGapIndicesRef.current.includes(i)
      );
      const pickedIdx = available[Math.floor(Math.random() * available.length)] ?? 0;
      usedGapIndicesRef.current.push(pickedIdx);

      const item = GAP_FILL_SENTENCES[pickedIdx];
      const completedText = item.sentence.replace('_____', item.answer);
      const translatedSentence =
        (item.translations && (item.translations[nativeLang] || item.translations.en)) || completedText;
      const wordOnlyMeaning = getGapFillWordMeaning(item.answer, nativeLang, words);

      setCurrentWord({
        word: item.answer,
        learningWord: item.answer,
        enWord: item.answer,
        meaning: wordOnlyMeaning,
        nativeWord: wordOnlyMeaning,
      });
      setAiSentence({
        text: item.sentence,
        completedText,
        targetWord: item.answer,
        answerMeaning: wordOnlyMeaning,
        translatedSentence,
        isAiGenerated: false,
      });

      const choices = [item.answer, ...(item.distractors || [])]
        .map((w) => ({
          label: w,
          isCorrect: w === item.answer,
        }))
        .sort(() => 0.5 - Math.random());
      setOptions(choices);
      return;
    }

    // In Classic Quiz, draw fresh AI-generated words automatically alongside built-in bank
    if (!isSavedMode) {
      if (aiQuizQueueRef.current.length < 2) {
        prefetchAiQuestions('classic');
      }
      if (aiQuizQueueRef.current.length > 0 && Math.random() < 0.68) {
        const aiWord = aiQuizQueueRef.current.shift();
        const aiKey = String(aiWord?.enWord || aiWord?.learningWord || aiWord?.word || '')
          .trim()
          .toLowerCase();
        if (aiKey && !sessionAskedWordsRef.current.has(aiKey)) {
          sessionAskedWordsRef.current.add(aiKey);
          lastTargetRef.current = aiWord.word;
          setCurrentWord(aiWord);
          setAiSentence(null);

          if (!isRev && Array.isArray(aiWord.distractors) && aiWord.distractors.length === 3) {
            const choices = [
              { label: aiWord.nativeWord || aiWord.meaning, isCorrect: true },
              ...aiWord.distractors.map((d) => ({ label: d, isCorrect: false })),
            ].sort(() => 0.5 - Math.random());
            setOptions(choices);
            return;
          }

          const revDistractors = [];
          const seenRev = new Set([String(aiWord.learningWord || aiWord.word).toLowerCase()]);
          let guard = 0;
          while (revDistractors.length < 3 && words?.length > 0 && guard < 120) {
            guard += 1;
            const rand = words[Math.floor(Math.random() * words.length)];
            const lw = String(rand?.learningWord || rand?.word || '').trim();
            if (lw && !seenRev.has(lw.toLowerCase())) {
              seenRev.add(lw.toLowerCase());
              revDistractors.push({ label: lw, isCorrect: false });
            }
          }
          if (revDistractors.length === 3) {
            const choices = [
              { label: aiWord.learningWord || aiWord.word, isCorrect: true },
              ...revDistractors,
            ].sort(() => 0.5 - Math.random());
            setOptions(choices);
            return;
          }
        }
      }
    }

    const pool = isSavedMode ? savedDeck : words;
    if (!pool || pool.length === 0) return;

    // Pick 1 target word adapted to user's current CEFR level without repeating words already asked in this session
    let candidates = pool.filter((w) => {
      const k = String(w.enWord || w.learningWord || w.word || '').trim().toLowerCase();
      return k && !sessionAskedWordsRef.current.has(k);
    });
    if (candidates.length === 0) {
      candidates =
        pool.length > 1 && lastTargetRef.current
          ? pool.filter((w) => w.word !== lastTargetRef.current)
          : pool;
    }
    if (!isSavedMode && candidates.length > 24) {
      const levelMatched = filterWordsForCefr(candidates, userCefr, 12);
      if (levelMatched.length >= 12) {
        candidates = levelMatched;
      }
    }
    const target = candidates[Math.floor(Math.random() * candidates.length)] || pool[0];
    const targetKey = String(target.enWord || target.learningWord || target.word || '')
      .trim()
      .toLowerCase();
    if (targetKey) {
      sessionAskedWordsRef.current.add(targetKey);
    }
    lastTargetRef.current = target.word;
    setCurrentWord(target);
    setAiSentence(null);

    // Pick 3 distractors in O(1) without sorting all 1757 words on every question
    const distractors = [];
    const seenWords = new Set([String(target.word || '').toLowerCase()]);
    const activePool = pool && pool.length > 0 ? pool : words;
    let guard = 0;
    while (distractors.length < 3 && guard < 80 && activePool.length > 0) {
      guard += 1;
      const item = activePool[Math.floor(Math.random() * activePool.length)];
      const key = String(item?.word || '').toLowerCase();
      if (key && !seenWords.has(key)) {
        seenWords.add(key);
        distractors.push(item);
      }
    }
    if (distractors.length < 3 && words && words.length > 0) {
      let fallbackGuard = 0;
      while (distractors.length < 3 && fallbackGuard < 80) {
        fallbackGuard += 1;
        const rand = words[Math.floor(Math.random() * words.length)];
        const key = String(rand?.word || '').toLowerCase();
        if (key && !seenWords.has(key)) {
          seenWords.add(key);
          distractors.push(rand);
        }
      }
    }

    const allChoices = [target, ...distractors].sort(() => 0.5 - Math.random());
    const choices = allChoices.map((c) => ({
      label: isRev ? (c.learningWord || c.word) : (c.nativeWord || c.meaning || c.word),
      enText: String(c.enWord || c.learningWord || c.word || '').trim(),
      trText: String(c.nativeWord || c.meaning || '').trim(),
      isCorrect: c.word === target.word,
    }));
    setOptions(choices);
  };

  const handleSelectOption = (choice) => {
    if (isAnswered) return;

    setSelectedOption(choice.label);
    setIsAnswered(true);

    if (choice.isCorrect) {
      setStreak((prev) => prev + 1);
      setCorrectCount((prev) => prev + 1);
      const activeMode = isSavedMode ? 'classic' : quizMode;
      const masteryKey =
        activeMode === 'ai'
          ? aiSentence?.targetWord
          : currentWord?.enWord || currentWord?.learningWord || currentWord?.word;
      const gapWordOnlyMeaning =
        activeMode === 'ai'
          ? (aiSentence?.answerMeaning && !isFullSentenceMeaning(aiSentence.answerMeaning)
              ? aiSentence.answerMeaning
              : getGapFillWordMeaning(aiSentence?.targetWord, nativeLang, words))
          : '';
      const wordMeta =
        activeMode === 'ai'
          ? {
              word: aiSentence?.targetWord || '',
              meaning: gapWordOnlyMeaning,
              learningWord: aiSentence?.targetWord || '',
              nativeWord: gapWordOnlyMeaning,
              enWord: aiSentence?.targetWord || '',
              sourceLang: 'en',
            }
          : currentWord
          ? {
              word: currentWord.learningWord || currentWord.word,
              meaning: currentWord.nativeWord || currentWord.meaning || '',
              learningWord: currentWord.learningWord || currentWord.word,
              nativeWord: currentWord.nativeWord || currentWord.meaning || '',
              enWord: currentWord.enWord || currentWord.learningWord || currentWord.word,
              sourceLang: isSavedMode ? (currentWord.sourceLang || 'auto') : effectiveLearningLang,
            }
          : null;
      const alreadyKnown = masteryKey && Array.isArray(masteredWords)
        ? masteredWords.includes(String(masteryKey).trim().toLowerCase())
        : false;
      setLastAnswerStatus(alreadyKnown ? 'already_mastered' : 'new_mastered');
      if (!alreadyKnown) {
        setNewMasteredCount((prev) => prev + 1);
      }
      setTimeout(() => {
        markWordMastered(masteryKey, wordMeta).catch(() => {});
      }, 60);
    } else {
      setStreak(0);
      setLastAnswerStatus('wrong');
      const activeMode = isSavedMode ? 'classic' : quizMode;
      const correctChoice = (options || []).find((o) => o.isCorrect);
      const wordLabel =
        activeMode === 'ai'
          ? String(aiSentence?.targetWord || correctChoice?.label || '').trim()
          : String(currentWord?.learningWord || currentWord?.word || '').trim();
      const meaningLabel =
        activeMode === 'ai'
          ? String(aiSentence?.answerMeaning || aiSentence?.translatedSentence || '').trim()
          : String(currentWord?.nativeWord || currentWord?.meaning || '').trim();
      if (wordLabel) {
        FsrsService.enqueueCard(user?.username, {
          term: wordLabel,
          meaning: meaningLabel || wordLabel,
          example: activeMode === 'ai' ? String(aiSentence?.sentence || '') : '',
          source: 'drill_wrong',
        }).catch(() => {});
        const userChoiceDisplay =
          choice?.enText && choice?.trText && choice.enText !== choice.trText
            ? `${choice.enText} (${choice.trText})`
            : String(choice?.label || '').trim();
        const correctChoiceDisplay =
          correctChoice?.enText && correctChoice?.trText && correctChoice.enText !== correctChoice.trText
            ? `${correctChoice.enText} (${correctChoice.trText})`
            : meaningLabel && meaningLabel !== wordLabel
            ? `${wordLabel} (${meaningLabel})`
            : String(correctChoice?.label || wordLabel).trim();
        const mistakeEntry = {
          id: `${Date.now()}_${questionIndex}`,
          word: wordLabel,
          meaning: meaningLabel,
          learningWord: wordLabel,
          nativeWord: meaningLabel || wordLabel,
          enWord:
            activeMode === 'ai'
              ? wordLabel
              : String(currentWord?.enWord || wordLabel).trim(),
          sourceLang:
            activeMode === 'ai'
              ? 'en'
              : isSavedMode
              ? (currentWord?.sourceLang || 'auto')
              : effectiveLearningLang,
          userAnswer: userChoiceDisplay,
          correctAnswer: correctChoiceDisplay,
        };
        setWrongAnswers((prev) => [...prev, mistakeEntry]);
        recordWrongWord?.({
          word: wordLabel,
          enWord: mistakeEntry.enWord,
          learningWord: wordLabel,
          meaning: meaningLabel,
          nativeWord: meaningLabel || wordLabel,
          userAnswer: mistakeEntry.userAnswer,
          correctAnswer: mistakeEntry.correctAnswer,
        }).catch?.(() => {});
        setTimeout(() => {
          Storage.recordAiTelemetry(user?.username, {
            ...(activeMode === 'ai'
              ? {
                  gapFillMistake: {
                    word: wordLabel,
                    sentence: aiSentence?.completedText || aiSentence?.text || '',
                    userAnswer: mistakeEntry.userAnswer,
                    correctAnswer: mistakeEntry.correctAnswer,
                  },
                }
              : {
                  quizMistake: {
                    word: wordLabel,
                    meaning: meaningLabel,
                    userAnswer: mistakeEntry.userAnswer,
                    correctAnswer: mistakeEntry.correctAnswer,
                  },
                }),
          }).catch(() => {});
        }, 60);
      }
    }
  };

  const handleNextStep = () => {
    if (questionIndex >= totalQuestions) {
      setSessionComplete(true);
      if (correctCount > 0 && recordStreakActivity) {
        recordStreakActivity('quiz');
      }
      const activeMode = isSavedMode ? 'classic' : quizMode;
      const accuracyPct = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;
      const quizDelta = accuracyPct >= 85 ? +1 : accuracyPct >= 70 ? 0 : -2;
      const modeTitle =
        activeMode === 'ai'
          ? 'AI Gap-Fill Practice'
          : isSavedMode
          ? 'Saved Words Quiz'
          : 'Vocabulary Quiz Session';
      Storage.recordAiTelemetry(user?.username, {
        performanceDelta: quizDelta,
        source: modeTitle,
        scoreReason: `${modeTitle}: ${correctCount}/${totalQuestions} correct (${accuracyPct}%)`,
        reportEntry: {
          id: `rep_quiz_${Date.now()}`,
          activityType: activeMode === 'ai' ? 'gapfill' : 'quiz',
          scenarioTitle: modeTitle,
          role: `${userCefr} Vocabulary & Context Test`,
          level: `${userCefr} → ${nextCefr}`,
          createdAt: new Date().toISOString(),
          turnsCount: totalQuestions,
          tasksDone: `${correctCount}/${totalQuestions} correct (${accuracyPct}%)`,
          fluencyScore: accuracyPct,
          grammarScore: activeMode === 'ai' ? accuracyPct : Math.min(95, accuracyPct + 4),
          idiomScore: accuracyPct,
          toneScore: accuracyPct,
          aiCoachNote:
            accuracyPct >= 80
              ? `Strong accuracy! Scored ${correctCount}/${totalQuestions} (${accuracyPct}%) in ${modeTitle}.`
              : `Scored ${correctCount}/${totalQuestions} (${accuracyPct}%). Reviewing the missed words below is recommended.`,
          strengths: [
            `${correctCount}/${totalQuestions} accurate answers (${accuracyPct}%)`,
            activeMode === 'ai' ? 'Contextual sentence comprehension' : 'Rapid vocabulary recall',
          ],
          mistakes: (wrongAnswers || []).slice(0, 8).map((w) => ({
            word: w.word,
            meaning: w.meaning || w.correctAnswer,
            userAnswer: w.userAnswer || '-',
            correctAnswer: w.correctAnswer || w.word,
            original: w.userAnswer || '-',
            corrected: w.correctAnswer || w.word,
            explanation: `${w.word}${w.meaning ? ` — ${w.meaning}` : ''}`,
          })),
          sampleUserSentences: [],
        },
      }).catch(() => {});
      return;
    }
    setQuestionIndex((prev) => prev + 1);
    generateNewQuestion();
  };

  const openWordLookup = (word, context = '', fallbackMeaning = '') => {
    const clean = String(word || '').trim();
    if (!clean) return;
    setLookupState({
      visible: true,
      word: clean,
      context,
      fallbackMeaning,
    });
  };

  const classicLearningWord = currentWord?.learningWord || currentWord?.word || '';
  const classicNativeWord = currentWord?.nativeWord || currentWord?.meaning || '';
  const classicSaved = Boolean(
    classicLearningWord && (isSavedWord(classicLearningWord) || isSavedWord(currentWord?.word))
  );

  const handleToggleClassicSave = async () => {
    if (!currentWord || !classicLearningWord) return;
    if (isSavedWord(classicLearningWord) || isSavedWord(currentWord.word)) {
      await toggleSavedWord(isSavedWord(classicLearningWord) ? classicLearningWord : currentWord.word);
      return;
    }
    await toggleSavedWord({
      word: classicLearningWord,
      meaning: classicNativeWord || classicLearningWord,
      learningWord: classicLearningWord,
      nativeWord: classicNativeWord || classicLearningWord,
      enWord: currentWord.enWord || classicLearningWord,
      sourceLang: isSavedMode ? (currentWord.sourceLang || 'auto') : effectiveLearningLang,
    });
  };

  const gapTargetWord = String(aiSentence?.targetWord || '').trim();
  const gapTargetSaved = Boolean(gapTargetWord && isSavedWord(gapTargetWord));

  const handleToggleGapTargetSave = async () => {
    if (!gapTargetWord || savingGapWord) return;
    if (isSavedWord(gapTargetWord)) {
      await toggleSavedWord(gapTargetWord);
      return;
    }
    if (aiSentence?.answerMeaning) {
      await toggleSavedWord({
        word: gapTargetWord,
        meaning: aiSentence.answerMeaning,
        learningWord: gapTargetWord,
        nativeWord: aiSentence.answerMeaning,
        enWord: gapTargetWord,
        sourceLang: 'en',
      });
      return;
    }
    setSavingGapWord(true);
    try {
      const res = await AIService.lookupWord({
        word: gapTargetWord,
        contextSentence: aiSentence?.completedText || '',
        targetLang: nativeLang || 'tr',
        apiKey: userGroqKey,
      });
      const dictFallback = getGapFillWordMeaning(gapTargetWord, nativeLang, words);
      const meaningText = res?.meaning || dictFallback || gapTargetWord;
      await toggleSavedWord({
        word: gapTargetWord,
        meaning: meaningText,
        learningWord: gapTargetWord,
        nativeWord: meaningText,
        enWord: gapTargetWord,
        sourceLang: res?.sourceLang || 'en',
      });
    } catch (_) {
      const dictFallback = getGapFillWordMeaning(gapTargetWord, nativeLang, words);
      await toggleSavedWord({
        word: gapTargetWord,
        meaning: dictFallback || gapTargetWord,
        learningWord: gapTargetWord,
        nativeWord: dictFallback || gapTargetWord,
        enWord: gapTargetWord,
        sourceLang: 'en',
      });
    } finally {
      setSavingGapWord(false);
    }
  };

  const accuracyPct =
    totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

  const progressWidth = `${Math.min(100, Math.max(5, Math.round((questionIndex / Math.max(1, totalQuestions)) * 100)))}%`;

  const haloScale = pingPongEase(celClock, { min: 1, max: 1.22, freq: 1 });
  const haloOpacity = pingPongEase(celClock, { min: 0.35, max: 0.72, freq: 1 });
  const sparkleOpacity = pingPongEase(celClock, { min: 0.35, max: 1, freq: 2 });
  const sparkleScale = pingPongEase(celClock, { min: 0.85, max: 1.18, freq: 2 });

  const renderGapSentence = () => {
    if (!aiSentence) return null;
    if (isAnswered && aiSentence.text?.includes('_____')) {
      const [beforeBlank, afterBlank] = aiSentence.text.split('_____');
      return (
        <Text style={[styles.aiSentenceText, { flex: 1 }]}>
          <TappableText
            text={beforeBlank}
            baseStyle={null}
            onWordPress={(w) => openWordLookup(w, aiSentence.completedText)}
          />
          <Text
            style={styles.filledBlankWord}
            onPress={() => openWordLookup(aiSentence.targetWord, aiSentence.completedText)}
          >
            {aiSentence.targetWord}
          </Text>
          <TappableText
            text={afterBlank}
            baseStyle={null}
            onWordPress={(w) => openWordLookup(w, aiSentence.completedText)}
          />
        </Text>
      );
    }
    return (
      <TappableText
        text={aiSentence.text || ''}
        baseStyle={[styles.aiSentenceText, { flex: 1 }]}
        onWordPress={(w) =>
          openWordLookup(w, aiSentence.completedText || aiSentence.text || '')
        }
      />
    );
  };

  const canShowCard = quizMode === 'ai' && !isSavedMode ? Boolean(aiSentence) : Boolean(currentWord);

  const finishEarly = () => {
    setSessionComplete(true);
    if (correctCount > 0 && recordStreakActivity) recordStreakActivity('quiz');
  };

  const modals = (
    <>
      <WordLookupModal
        visible={lookupState.visible}
        word={lookupState.word}
        contextSentence={lookupState.context}
        fallbackMeaning={lookupState.fallbackMeaning}
        saveOnlyMode={true}
        apiKey={userGroqKey}
        onClose={() => setLookupState((prev) => ({ ...prev, visible: false }))}
      />

      <AdInterstitialModal
        visible={showAdModal && !isStreakModalOpen}
        isPro={isPro}
        onClose={() => setShowAdModal(false)}
        onUpgradePro={() => {
          setShowAdModal(false);
          navigate('Pro');
        }}
      />
    </>
  );

  if (isDesktop) {
    const gap = quizMode === 'ai' && !isSavedMode;
    return (
      <>
        <QuizView
          deck={isLearnedDeck ? t('learnedPracticeBadge') : isSavedMode ? t('savedPracticeBadge') : ''}
          mode={quizMode} onMode={setQuizMode} gap={gap} ready={canShowCard} loadingAi={loadingAiWords && !isSavedMode}
          index={questionIndex} total={totalQuestions} correct={correctCount} fresh={newMasteredCount} streak={streak}
          prompt={isRev ? classicNativeWord : classicLearningWord} sentence={aiSentence} isAi={gap ? aiSentence?.isAiGenerated : currentWord?.isAiGenerated}
          options={options} selected={selectedOption} answered={isAnswered} status={lastAnswerStatus} onSelect={handleSelectOption} onNext={handleNextStep}
          canSave={gap ? isAnswered : !isRev || isAnswered} saved={gap ? gapTargetSaved : classicSaved} saving={savingGapWord} onSave={gap ? handleToggleGapTargetSave : handleToggleClassicSave}
          onSpeak={gap
            ? () => speakWord(isAnswered ? aiSentence?.completedText : (aiSentence?.text || '').replace('_____', 'blah blah'), 'en')
            : !isRev && (() => speakWord(classicLearningWord, isSavedMode ? (currentWord.sourceLang || 'auto') : effectiveLearningLang))}
          onLookup={(word) => (gap
            ? openWordLookup(word, aiSentence?.completedText || aiSentence?.text || '')
            : openWordLookup(word, word, word === classicLearningWord ? classicNativeWord : ''))}
          done={sessionComplete} accuracy={accuracyPct} mistakes={wrongAnswers} isSaved={isSavedWord} onToggleSaved={toggleSavedWord}
          onFinish={finishEarly} onAgain={() => startNewSession()} isPro={isPro}
        />
        {modals}
      </>
    );
  }

  return (
    <LinearGradient
      colors={embedded ? ['transparent', 'transparent', 'transparent'] : theme.bg}
      locations={[0, 0.4, 1]}
      style={styles.container}
    >
      {!embedded && (
        <Header
          title={
            isLearnedDeck
              ? t('learnedPracticeBadge')
              : isSavedMode
              ? t('savedPracticeBadge')
              : t('wordTest')
          }
          subtitle={
            isLearnedDeck
              ? `${t('learnedPracticeSubtitle')} • ${t('streak')}: ${streak}`
              : isSavedMode
              ? `${t('savedPracticeSubtitle')} • ${t('streak')}: ${streak}`
              : `${t('totalScoreLabel')}: ${knownWords} • ${t('streak')}: ${streak}`
          }
          gradientColors={theme.header}
          accentColor={theme.accent}
        />
      )}

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        scrollEnabled={sessionComplete || (quizMode === 'ai' && isAnswered)}
      >
        {sessionComplete ? (
          <Animated.View
            style={[
              styles.celebrationWrap,
              {
                opacity: celebrateOpacity,
                transform: [{ translateY: cardSlideY }],
              },
            ]}
          >
            <LinearGradient
              colors={theme.header}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={[styles.celebrationCard, { borderColor: theme.border }]}
            >
              <View style={styles.trophyStage}>
                <Animated.View
                  style={[
                    styles.trophyHalo,
                    {
                      backgroundColor: theme.accentSoft || 'rgba(59, 130, 246, 0.2)',
                      transform: [{ scale: haloScale }],
                      opacity: haloOpacity,
                    },
                  ]}
                />

                <Animated.View
                  style={[
                    styles.sparkleTopLeft,
                    { opacity: sparkleOpacity, transform: [{ scale: sparkleScale }] },
                  ]}
                >
                  <Ionicons name="sparkles" size={18} color="#fbbf24" />
                </Animated.View>
                <Animated.View
                  style={[
                    styles.sparkleTopRight,
                    { opacity: sparkleOpacity, transform: [{ scale: sparkleScale }] },
                  ]}
                >
                  <Ionicons name="star" size={16} color="#34d399" />
                </Animated.View>
                <Animated.View
                  style={[
                    styles.sparkleBottomRight,
                    { opacity: sparkleOpacity, transform: [{ scale: sparkleScale }] },
                  ]}
                >
                  <Ionicons name="sparkles" size={15} color="#38bdf8" />
                </Animated.View>

                <LinguaMascot
                  variant={correctCount === 0 || accuracyPct < 55 ? 'crying' : 'random'}
                  entrance="dropIn"
                  size={156}
                  proAura={isPro && accuracyPct >= 55}
                  style={{ marginBottom: 4 }}
                />
              </View>

              <Text style={styles.celebrationTitle}>{t('quizCompleteTitle')}</Text>
              <Text style={styles.celebrationSub}>{t('quizCompleteSub')}</Text>

              <View style={styles.statsRow}>
                <View style={[styles.statBox, { backgroundColor: theme.card, borderColor: theme.border }]}>
                  <Text style={styles.statValue}>{correctCount}/{totalQuestions}</Text>
                  <Text style={styles.statLabel}>{t('quizCorrectStat')}</Text>
                </View>
                <View style={[styles.statBox, { backgroundColor: theme.card, borderColor: theme.border }]}>
                  <Text style={[styles.statValue, { color: theme.accent || '#38bdf8' }]}>{accuracyPct}%</Text>
                  <Text style={styles.statLabel}>{t('quizAccuracyStat')}</Text>
                </View>
                <View style={[styles.statBox, { backgroundColor: theme.card, borderColor: theme.border }]}>
                  <Text style={[styles.statValue, { color: '#34d399' }]}>+{newMasteredCount}</Text>
                  <Text style={styles.statLabel}>{t('quizNewWordsStat')}</Text>
                </View>
              </View>

              {wrongAnswers.length === 0 ? (
                <View style={styles.perfectScorePill}>
                  <Ionicons name="checkmark-circle" size={18} color="#34d399" />
                  <Text style={styles.perfectScoreText}>{t('quizAllPerfectTitle')}</Text>
                </View>
              ) : (
                <View style={styles.mistakesSection}>
                  <View style={styles.mistakesHeaderRow}>
                    <Ionicons name="alert-circle-outline" size={16} color="#fb7185" />
                    <Text style={styles.mistakesTitle}>
                      {t('quizMistakesTitle')} ({wrongAnswers.length})
                    </Text>
                  </View>
                  <ScrollView
                    style={styles.mistakesScroll}
                    nestedScrollEnabled
                    showsVerticalScrollIndicator={false}
                  >
                    {wrongAnswers.map((item) => {
                      const saved = isSavedWord(item.enWord || item.learningWord || item.word);
                      const speakLang = item.sourceLang === 'auto' ? 'en' : item.sourceLang;
                      return (
                        <View key={item.id} style={styles.mistakeReviewCard}>
                          <View style={styles.mistakeTopRow}>
                            <View style={{ flex: 1 }}>
                              <Text style={styles.mistakeWordText}>{item.word}</Text>
                            </View>
                            <View style={styles.mistakeBtnsRow}>
                              <TouchableOpacity
                                style={styles.mistakeIconBtn}
                                onPress={() => speakWord(item.learningWord || item.word, speakLang)}
                                activeOpacity={0.75}
                              >
                                <Ionicons name="volume-medium-outline" size={16} color="#38bdf8" />
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={[
                                  styles.mistakeIconBtn,
                                  saved && styles.mistakeIconBtnSaved,
                                ]}
                                onPress={() => toggleSavedWord(item)}
                                activeOpacity={0.75}
                              >
                                <Ionicons
                                  name={saved ? 'bookmark' : 'bookmark-outline'}
                                  size={16}
                                  color={saved ? '#051910' : '#fbbf24'}
                                />
                              </TouchableOpacity>
                            </View>
                          </View>

                          <View style={styles.mistakeCompareBox}>
                            <Text style={styles.mistakeWrongText}>
                              {t('quizYourAnswerLabel')}: {item.userAnswer}
                            </Text>
                            <Text style={styles.mistakeRightText}>
                              {t('quizCorrectAnswerLabel')}: {item.correctAnswer}
                            </Text>
                          </View>
                        </View>
                      );
                    })}
                  </ScrollView>
                </View>
              )}

              <TouchableOpacity
                style={[styles.homeCtaBtn, { backgroundColor: theme.accent || '#2563eb' }]}
                onPress={handleGoHome}
                activeOpacity={0.85}
              >
                <Ionicons name="home-outline" size={18} color={theme.accentText || '#050811'} />
                <Text style={[styles.homeCtaText, { color: theme.accentText || '#050811' }]}>{t('quizBackHomeBtn')}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.againBtn, { backgroundColor: theme.card, borderColor: theme.border }]}
                onPress={() => startNewSession()}
                activeOpacity={0.8}
              >
                <Ionicons name="refresh-outline" size={16} color={theme.accent || '#cbd5e1'} />
                <Text style={styles.againBtnText}>{t('quizPracticeAgainBtn')}</Text>
              </TouchableOpacity>
            </LinearGradient>
          </Animated.View>
        ) : (
          <>
            {/* Quiz Mode Selector (Hidden in Saved Words Deck mode) */}
            {!isSavedMode && (
              <View style={[styles.modeTabs, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <TouchableOpacity
                  style={[styles.modeTabBtn, quizMode === 'classic' && { backgroundColor: theme.accent || '#2563eb' }]}
                  onPress={() => {
                    if (quizMode !== 'classic') setQuizMode('classic');
                    else startNewSession('classic');
                  }}
                >
                  <Text style={[styles.modeTabText, quizMode === 'classic' && { color: theme.accentText || '#050811', fontWeight: '700' }]}>
                    {t('classicTest')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.modeTabBtn, quizMode === 'ai' && { backgroundColor: theme.accent || '#2563eb' }]}
                  onPress={() => {
                    if (quizMode !== 'ai') setQuizMode('ai');
                    else startNewSession('ai');
                  }}
                >
                  <Text style={[styles.modeTabText, quizMode === 'ai' && { color: theme.accentText || '#050811', fontWeight: '700' }]}>
                    {t('aiTest')}
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Session Progress Card */}
            <View style={[styles.progressCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
              <View style={styles.progressHeaderRow}>
                <Text style={[styles.progressCounterText, { color: theme.textPrimary }]}>
                  {t('quizQuestionCounter')
                    .replace('{cur}', String(questionIndex))
                    .replace('{total}', String(totalQuestions))}
                </Text>
                <View style={styles.progressStatsPills}>
                  <Text style={[styles.progressCorrectPill, { color: theme.successStrong || '#34d399' }]}>{correctCount} ✓</Text>
                  {newMasteredCount > 0 && (
                    <Text style={[styles.progressNewPill, { color: theme.accentStrong, backgroundColor: theme.accentSoft }]}>+{newMasteredCount}</Text>
                  )}
                  {(questionIndex > 1 || isAnswered) && (
                    <TouchableOpacity
                      onPress={() => {
                        setSessionComplete(true);
                        if (correctCount > 0 && recordStreakActivity) {
                          recordStreakActivity('quiz');
                        }
                      }}
                      activeOpacity={0.8}
                      style={{
                        backgroundColor: theme.accentSoft,
                        borderWidth: 1,
                        borderColor: theme.border,
                        paddingHorizontal: 9,
                        paddingVertical: 3,
                        borderRadius: 8,
                      }}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '800', color: theme.accentStrong }}>
                        {t('quizFinishBtn')}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
              <View style={styles.progressTrack}>
                <Animated.View
                  style={[
                    styles.progressFill,
                    {
                      width: progressWidth,
                      backgroundColor: theme.accent || '#3b82f6',
                    },
                  ]}
                />
              </View>
            </View>

            {/* Question Card */}
            {canShowCard && (
              <LinearGradient
                colors={theme.header}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[styles.questionCard, { borderColor: theme.border }]}
              >
                <View style={styles.questionHeader}>
                  <View style={styles.badgeGroupRow}>
                    <Text style={[styles.questionBadge, { color: theme.accent }]}>
                      {isLearnedDeck
                        ? t('learnedPracticeBadge')
                        : isSavedMode
                        ? t('savedPracticeBadge')
                        : quizMode === 'classic'
                        ? t('vocabQuestionBadge')
                        : t('sentenceFillBadge')}
                    </Text>
                    {((quizMode === 'classic' && currentWord?.isAiGenerated) ||
                      (quizMode === 'ai' && aiSentence?.isAiGenerated)) && (
                      <View style={[styles.aiTagPill, { backgroundColor: theme.accentSoft, borderColor: theme.border }]}>
                        <Ionicons name="sparkles" size={10} color={theme.accent} />
                        <Text style={[styles.aiTagText, { color: theme.accent }]}>{t('aiBadgeLabel')}</Text>
                      </View>
                    )}
                    {loadingAiWords && !isSavedMode && (
                      <ActivityIndicator size="small" color={theme.accent} style={{ marginLeft: 4 }} />
                    )}
                  </View>

                  <View style={styles.headerActionsRow}>
                    {(quizMode === 'classic' || isSavedMode) && (!isRev || isAnswered) && (
                      <TouchableOpacity
                        style={[styles.bookmarkBtn, classicSaved && styles.bookmarkBtnActive]}
                        onPress={handleToggleClassicSave}
                        activeOpacity={0.75}
                      >
                        <Ionicons
                          name={classicSaved ? 'bookmark' : 'bookmark-outline'}
                          size={16}
                          color={classicSaved ? '#fbbf24' : '#cbd5e1'}
                        />
                      </TouchableOpacity>
                    )}

                    {quizMode === 'ai' && !isSavedMode && isAnswered && (
                      <TouchableOpacity
                        style={[styles.bookmarkBtn, gapTargetSaved && styles.bookmarkBtnActive]}
                        onPress={handleToggleGapTargetSave}
                        disabled={savingGapWord}
                        activeOpacity={0.75}
                      >
                        {savingGapWord ? (
                          <ActivityIndicator size="small" color={theme.accent} />
                        ) : (
                          <Ionicons
                            name={gapTargetSaved ? 'bookmark' : 'bookmark-outline'}
                            size={16}
                            color={gapTargetSaved ? '#fbbf24' : '#cbd5e1'}
                          />
                        )}
                      </TouchableOpacity>
                    )}

                    {(quizMode === 'classic' || isSavedMode) && !isRev && (
                      <TouchableOpacity
                        style={[styles.audioBtn, { backgroundColor: theme.accentSoft, borderColor: theme.border }]}
                        onPress={() =>
                          speakWord(
                            classicLearningWord,
                            isSavedMode ? (currentWord.sourceLang || 'auto') : effectiveLearningLang
                          )
                        }
                      >
                        <Ionicons name="volume-high" size={18} color={theme.accent} />
                      </TouchableOpacity>
                    )}
                  </View>
                </View>

                {/* Prompt */}
                {quizMode === 'classic' || isSavedMode ? (
                  <View style={styles.classicPromptBox}>
                    <Text style={styles.promptSubtitle}>{t('questionLabel')}</Text>
                    <TouchableOpacity
                      onPress={() => {
                        if (!isRev) {
                          openWordLookup(classicLearningWord, classicLearningWord, classicNativeWord);
                        } else if (isAnswered) {
                          openWordLookup(classicLearningWord, classicLearningWord, classicNativeWord);
                        } else {
                          openWordLookup(classicNativeWord, classicNativeWord, '');
                        }
                      }}
                      activeOpacity={0.75}
                    >
                      <Text style={[styles.promptMainWord, Boolean(theme?.isLight) && { color: '#0f172a' }]}>
                        {isRev ? classicNativeWord : classicLearningWord}
                      </Text>
                    </TouchableOpacity>
                    <Text style={styles.promptSubtitle}>{t('questionSuffix')}</Text>
                    <View style={styles.tapHintRow}>
                      <Ionicons name="hand-left-outline" size={12} color="#64748b" />
                      <Text style={styles.tapHintText}>{t('quizSaveWordHint')}</Text>
                    </View>
                  </View>
                ) : (
                  <View style={[styles.aiSentenceBox, { backgroundColor: theme.card, borderColor: theme.border }]}>
                    <View style={styles.aiSentenceHeader}>
                      {renderGapSentence()}
                      <TouchableOpacity
                        style={[styles.sentenceAudioBtn, { borderColor: theme.border, backgroundColor: theme.accentSoft }]}
                        onPress={() =>
                          speakWord(
                            isAnswered
                              ? aiSentence?.completedText
                              : (aiSentence?.text || '').replace('_____', 'blah blah'),
                            'en'
                          )
                        }
                      >
                        <Ionicons name="volume-high" size={16} color={theme.accent || '#60a5fa'} />
                      </TouchableOpacity>
                    </View>
                    <View style={styles.tapHintRow}>
                      <Ionicons name="hand-left-outline" size={12} color="#64748b" />
                      <Text style={styles.tapHintText}>{t('quizSaveWordHint')}</Text>
                    </View>
                  </View>
                )}

                {/* Options Grid */}
                <View style={styles.optionsGrid}>
                  {options.map((opt, idx) => {
                    let btnStyle = [styles.optionBtn, { backgroundColor: theme.card, borderColor: theme.border }];
                    let textStyle = [styles.optionBtnText, Boolean(theme?.isLight) && { color: '#0f172a' }];

                    if (isAnswered) {
                      if (opt.isCorrect) {
                        btnStyle = [styles.optionBtn, styles.optionBtnCorrect];
                        textStyle = [styles.optionBtnText, styles.optionBtnTextCorrect];
                      } else if (selectedOption === opt.label) {
                        btnStyle = [styles.optionBtn, styles.optionBtnWrong];
                        textStyle = [styles.optionBtnText, styles.optionBtnTextWrong];
                      }
                    }

                    return (
                      <Pressable
                        key={`opt_${idx}`}
                        style={({ pressed }) => [...btnStyle, pressed && !isAnswered && { opacity: 0.78 }]}
                        onPress={() => handleSelectOption(opt)}
                        hitSlop={4}
                        disabled={isAnswered}
                      >
                        <Text style={textStyle}>{opt.label}</Text>
                        {isAnswered && opt.isCorrect && (
                          <Ionicons name="checkmark-circle" size={18} color="#10b981" />
                        )}
                        {isAnswered && !opt.isCorrect && selectedOption === opt.label && (
                          <Ionicons name="close-circle" size={18} color="#ef4444" />
                        )}
                      </Pressable>
                    );
                  })}
                </View>

                {/* Mastery Deduplication Feedback */}
                {isAnswered && (lastAnswerStatus === 'new_mastered' || lastAnswerStatus === 'already_mastered') && (
                  <View
                    style={[
                      styles.masteryFeedbackPill,
                      lastAnswerStatus === 'new_mastered'
                        ? styles.masteryFeedbackNew
                        : styles.masteryFeedbackExisting,
                    ]}
                  >
                    <Ionicons
                      name={lastAnswerStatus === 'new_mastered' ? 'sparkles' : 'checkmark-done-outline'}
                      size={14}
                      color={lastAnswerStatus === 'new_mastered' ? '#34d399' : '#fbbf24'}
                    />
                    <Text
                      style={[
                        styles.masteryFeedbackText,
                        { color: lastAnswerStatus === 'new_mastered' ? '#34d399' : '#fcd34d' },
                      ]}
                    >
                      {lastAnswerStatus === 'new_mastered'
                        ? t('quizNewMasteredBadge')
                        : t('quizAlreadyMasteredBadge')}
                    </Text>
                  </View>
                )}

                {/* Completed Sentence Meaning (AI Gap-Fill) */}
                {isAnswered && quizMode === 'ai' && !isSavedMode && aiSentence?.translatedSentence && (
                  <View style={[styles.sentenceMeaningBox, { backgroundColor: theme.accentSoft, borderColor: theme.border }]}>
                    <View style={styles.sentenceMeaningHeaderRow}>
                      <View style={styles.sentenceMeaningHeader}>
                        <Ionicons name="language-outline" size={15} color={theme.accent} />
                        <Text style={[styles.sentenceMeaningTitle, { color: theme.accent }]}>
                          {t('sentenceMeaningTitle')}
                        </Text>
                      </View>
                      <TouchableOpacity
                        style={[
                          styles.inlineSavePill,
                          { backgroundColor: theme.accentSoft, borderColor: theme.border },
                          gapTargetSaved && { backgroundColor: theme.accent, borderColor: theme.accent },
                        ]}
                        onPress={handleToggleGapTargetSave}
                        disabled={savingGapWord}
                        activeOpacity={0.75}
                      >
                        <Ionicons
                          name={gapTargetSaved ? 'bookmark' : 'bookmark-outline'}
                          size={13}
                          color={gapTargetSaved ? (theme.accentText || '#050811') : theme.accent}
                        />
                        <Text
                          style={[
                            styles.inlineSavePillText,
                            { color: theme.accent },
                            gapTargetSaved && { color: theme.accentText || '#050811' },
                          ]}
                        >
                          {gapTargetSaved ? t('lookupSavedBtn') : t('lookupSaveBtn')}
                        </Text>
                      </TouchableOpacity>
                    </View>
                    <TappableText
                      text={aiSentence.completedText}
                      baseStyle={styles.sentenceCompletedEn}
                      onWordPress={(w) => openWordLookup(w, aiSentence.completedText)}
                    />
                    <Text style={[styles.sentenceMeaningText, { color: theme.accent }]}>{aiSentence.translatedSentence}</Text>
                  </View>
                )}
              </LinearGradient>
            )}
          </>
        )}
      </ScrollView>

      {/* Fixed Sticky Next / Finish Button (Always visible without scrolling) */}
      {!sessionComplete && isAnswered && (
        <View style={{ paddingHorizontal: 14, paddingTop: 4, paddingBottom: 10 }}>
          <Pressable
            style={({ pressed }) => [styles.nextBtn, { backgroundColor: theme.accent || '#2563eb', marginTop: 0 }, pressed && { opacity: 0.8 }]}
            onPress={handleNextStep}
            hitSlop={6}
          >
            <Text style={[styles.nextBtnText, { color: theme.accentText || '#050811' }]}>
              {questionIndex >= totalQuestions ? t('quizFinishBtn') : t('nextQuestionBtn')}
            </Text>
          </Pressable>
        </View>
      )}

      {modals}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    padding: 12,
    paddingBottom: 18,
  },
  modeTabs: {
    flexDirection: 'row',
    backgroundColor: 'rgba(15, 25, 50, 0.85)',
    borderRadius: 14,
    padding: 3,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: 'rgba(96, 165, 250, 0.16)',
  },
  modeTabBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 11,
    alignItems: 'center',
  },
  modeTabBtnActive: {
    backgroundColor: '#2563eb',
  },
  modeTabText: {
    color: '#64748b',
    fontSize: 12,
    fontWeight: '600',
  },
  modeTabTextActive: {
    color: '#ffffff',
    fontWeight: '700',
  },
  questionCard: {
    borderRadius: 20,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(147, 197, 253, 0.22)',
  },
  questionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  questionBadge: {
    fontSize: 10,
    color: '#60a5fa',
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  badgeGroupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  aiTagPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.38)',
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  aiTagText: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#34d399',
    letterSpacing: 0.4,
  },
  audioBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(59, 130, 246, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(96, 165, 250, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  classicPromptBox: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  promptSubtitle: {
    fontSize: 12,
    color: '#94a3b8',
    fontWeight: '500',
  },
  promptMainWord: {
    fontSize: 26,
    fontWeight: '800',
    color: '#ffffff',
    marginVertical: 4,
    textAlign: 'center',
    letterSpacing: -0.5,
  },
  aiSentenceBox: {
    backgroundColor: 'rgba(10, 16, 34, 0.65)',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(96, 165, 250, 0.16)',
    marginBottom: 16,
  },
  aiSentenceHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  sentenceAudioBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(59, 130, 246, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(96, 165, 250, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filledBlankWord: {
    color: '#34d399',
    fontWeight: '800',
    textDecorationLine: 'underline',
  },
  aiSentenceText: {
    fontSize: 17,
    color: '#ffffff',
    lineHeight: 24,
    fontWeight: '500',
  },
  aiHintText: {
    fontSize: 12,
    color: '#94a3b8',
    marginTop: 10,
  },
  sentenceMeaningBox: {
    marginTop: 14,
    backgroundColor: 'rgba(14, 116, 144, 0.16)',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.32)',
    gap: 6,
  },
  sentenceMeaningHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sentenceMeaningTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#38bdf8',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  sentenceCompletedEn: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#e2e8f0',
    lineHeight: 19,
  },
  sentenceMeaningText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#7dd3fc',
    lineHeight: 19,
  },
  optionsGrid: {
    gap: 8,
    marginTop: 6,
  },
  optionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(19, 30, 60, 0.78)',
    borderRadius: 14,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: 'rgba(96, 165, 250, 0.16)',
  },
  optionBtnCorrect: {
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    borderColor: '#10b981',
  },
  optionBtnWrong: {
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderColor: '#ef4444',
  },
  optionBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#ffffff',
    letterSpacing: -0.2,
  },
  optionBtnTextCorrect: {
    color: '#34d399',
  },
  optionBtnTextWrong: {
    color: '#f87171',
  },
  nextBtn: {
    backgroundColor: '#2563eb',
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 10,
  },
  nextBtnText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 14,
    letterSpacing: 0.2,
  },
  progressCard: {
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    borderRadius: 16,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    marginBottom: 10,
  },
  progressHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  progressCounterText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#e2e8f0',
  },
  progressStatsPills: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  progressCorrectPill: {
    fontSize: 12,
    fontWeight: '800',
    color: '#34d399',
  },
  progressNewPill: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#38bdf8',
    backgroundColor: 'rgba(56, 189, 248, 0.14)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
  },
  progressTrack: {
    height: 7,
    borderRadius: 4,
    backgroundColor: 'rgba(148, 163, 184, 0.18)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  headerActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  bookmarkBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(148, 163, 184, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bookmarkBtnActive: {
    backgroundColor: 'rgba(251, 191, 36, 0.16)',
    borderColor: 'rgba(251, 191, 36, 0.45)',
  },
  tapHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    marginTop: 10,
  },
  tapHintText: {
    fontSize: 11,
    color: '#64748b',
    fontWeight: '500',
  },
  masteryFeedbackPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  masteryFeedbackNew: {
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    borderColor: 'rgba(52, 211, 153, 0.35)',
  },
  masteryFeedbackExisting: {
    backgroundColor: 'rgba(251, 191, 36, 0.08)',
    borderColor: 'rgba(251, 191, 36, 0.32)',
  },
  masteryFeedbackText: {
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  sentenceMeaningHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 2,
  },
  inlineSavePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: 'rgba(56, 189, 248, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.32)',
  },
  inlineSavePillActive: {
    backgroundColor: '#34d399',
    borderColor: '#34d399',
  },
  inlineSavePillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#7dd3fc',
  },
  inlineSavePillTextActive: {
    color: '#051910',
  },
  celebrationWrap: {
    paddingTop: 10,
  },
  celebrationCard: {
    borderRadius: 24,
    padding: 24,
    borderWidth: 1,
    alignItems: 'center',
  },
  trophyStage: {
    width: 140,
    height: 124,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  trophyHalo: {
    position: 'absolute',
    width: 112,
    height: 112,
    borderRadius: 56,
  },
  sparkleTopLeft: {
    position: 'absolute',
    top: 10,
    left: 14,
  },
  sparkleTopRight: {
    position: 'absolute',
    top: 8,
    right: 16,
  },
  sparkleBottomRight: {
    position: 'absolute',
    bottom: 10,
    right: 22,
  },
  trophyCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    borderWidth: 2,
    padding: 3,
    backgroundColor: 'rgba(15, 23, 42, 0.9)',
  },
  trophyGradient: {
    flex: 1,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  celebrationTitle: {
    fontSize: 23,
    fontWeight: '800',
    color: '#ffffff',
    textAlign: 'center',
    letterSpacing: -0.4,
  },
  celebrationSub: {
    fontSize: 13.5,
    color: '#94a3b8',
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 20,
    lineHeight: 19,
  },
  statsRow: {
    flexDirection: 'row',
    width: '100%',
    gap: 10,
    marginBottom: 18,
  },
  statBox: {
    flex: 1,
    backgroundColor: 'rgba(10, 16, 34, 0.65)',
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.16)',
  },
  statValue: {
    fontSize: 19,
    fontWeight: '800',
    color: '#ffffff',
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#94a3b8',
    marginTop: 4,
    textAlign: 'center',
  },
  perfectScorePill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    width: '100%',
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 14,
    marginBottom: 16,
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.35)',
  },
  perfectScoreText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#a7f3d0',
  },
  mistakesSection: {
    width: '100%',
    marginBottom: 16,
    backgroundColor: 'rgba(10, 16, 34, 0.65)',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(251, 113, 133, 0.25)',
  },
  mistakesHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  mistakesTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#fda4af',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  mistakesScroll: {
    maxHeight: 220,
  },
  mistakeReviewCard: {
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderRadius: 12,
    padding: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.16)',
    gap: 6,
  },
  mistakeTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  mistakeWordText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#ffffff',
  },
  mistakeMeaningText: {
    fontSize: 11.5,
    color: '#94a3b8',
    marginTop: 2,
  },
  mistakeBtnsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  mistakeIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: 'rgba(30, 41, 59, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mistakeIconBtnSaved: {
    backgroundColor: '#34d399',
    borderColor: '#34d399',
  },
  mistakeCompareBox: {
    gap: 3,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: 'rgba(148, 163, 184, 0.12)',
  },
  mistakeWrongText: {
    fontSize: 12,
    color: '#fda4af',
    textDecorationLine: 'line-through',
  },
  mistakeRightText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#4ade80',
  },
  homeCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    width: '100%',
    paddingVertical: 14,
    borderRadius: 14,
  },
  homeCtaText: {
    color: '#ffffff',
    fontWeight: '800',
    fontSize: 14.5,
  },
  againBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    width: '100%',
    paddingVertical: 12,
    borderRadius: 14,
    marginTop: 10,
    backgroundColor: 'rgba(148, 163, 184, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.2)',
  },
  againBtnText: {
    color: '#cbd5e1',
    fontWeight: '700',
    fontSize: 13.5,
  },
});

