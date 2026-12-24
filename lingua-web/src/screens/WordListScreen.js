// src/screens/WordListScreen.js - Improvement Hub (Animated Collapsing Progress + Sticky Segmented Bar + Words/Quiz/Match)
import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Easing,
  Image,
  ScrollView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { useIsDesktop } from '../hooks/useWebLayout';
import WordsPage from '../web/pages/WordsPage';
import { useNav } from '../context/NavigationContext';
import Header from '../components/Header';
import ProBadge from '../components/ProBadge';
import GaussianBlurredText from '../components/GaussianBlurredText';
import LearnedWordsModal from '../components/LearnedWordsModal';
import PlacementTestModal from '../components/PlacementTestModal';
import TappableText from '../components/TappableText';
import WordLookupModal from '../components/WordLookupModal';
import ListeningVoicePicker from '../components/ListeningVoicePicker';
import { isPilotUser } from '../services/voiceConsent';
import Storage from '../services/storage';
import AIService from '../services/aiService';
import WordQuizScreen from './WordQuizScreen';
import WordMatchScreen from './WordMatchScreen';
import { computeAiSkillProfile } from './ProgressScreen';
import comprehensiveWordList from '../data/words';
import { speakWord } from '../services/speech';
import { sortWordsByCefr, filterWordsForCefr, getWordCefrLevel } from '../utils/cefrWords';

const ALPHABET = ['ALL', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')];

export default function WordListScreen({ initialSegment = 'words' }) {
  const { user, userCefr, isPro, toggleFavorite, isFavorite, favorites, savedWords, toggleSavedWord, knownWords, masteredWords, masteredWordDetails, dismissLearnedWord, streak, streakCompletedToday, updatePlacementCefr, recordStreakActivity } = useAuth();
  const { getWordList, nativeLang, learningLang, effectiveUiLang, t } = useLanguage();
  const { getPageTheme } = useTheme();
  const { navigate, screenParams } = useNav();
  const isDesktop = useIsDesktop();
  const theme = getPageTheme('WordList');

  const [activeSegment, setActiveSegment] = useState(
    screenParams?.segment || initialSegment || 'words'
  );
  const [search, setSearch] = useState('');
  const [selectedLetter, setSelectedLetter] = useState('ALL');
  const [wordFilter, setWordFilter] = useState('all'); // 'all' | 'saved' | 'favorites' | 'topic'
  const [expandedExamples, setExpandedExamples] = useState({});
  const [examplesMap, setExamplesMap] = useState({});
  const [loadingExampleKey, setLoadingExampleKey] = useState(null);
  const [aiPackTopic, setAiPackTopic] = useState('');
  const [aiPackBusy, setAiPackBusy] = useState(false);
  const [topicGeneratedWords, setTopicGeneratedWords] = useState([]);

  // Sentence Builder state
  const [sbIdx, setSbIdx] = useState(0);
  const [sbInput, setSbInput] = useState('');
  const [sbChecking, setSbChecking] = useState(false);
  const [sbResult, setSbResult] = useState(null);

  // Mix Practice state (Cycles: Quiz -> Gap-Fill -> Sentence Builder -> Match)
  const [mixStep, setMixStep] = useState(0);
  const [mixSubMode, setMixSubMode] = useState('quiz'); // 'quiz' | 'sentence' | 'match'
  const [lookupState, setLookupState] = useState({ visible: false, word: '', context: '' });

  const handleGenerateAiWordPack = async () => {
    if (!isPro) {
      navigate('Pro');
      return;
    }
    if (aiPackBusy) return;
    setAiPackBusy(true);
    try {
      const res = await AIService.generateCustomWordPack({
        topic: aiPackTopic.trim() || 'Daily Conversation',
        cefrLevel: aiProfile.cefr,
        nextCefr: aiProfile.nextCefr,
        targetLang: effectiveUiLang || nativeLang || 'tr',
        learningLang: effectiveLearningLang,
      });
      if (res?.ok && res.words.length > 0) {
        const formatted = res.words.slice(0, 10).map((w) => ({
          word: w.word,
          meaning: w.meaning,
          learningWord: w.word,
          nativeWord: w.meaning,
          enWord: w.word,
        }));
        setTopicGeneratedWords(formatted);
        setWordFilter('topic');
      }
    } finally {
      setAiPackBusy(false);
    }
  };

  const handleLaunchSmartReview = () => {
    const mistakes = [
      ...(telemetryState?.quizMistakes || []),
      ...(telemetryState?.gapFillMistakes || []),
    ];
    const deck = mistakes
      .map((m) => ({
        word: m.word || m.correctAnswer,
        meaning: m.meaning || m.correctAnswer || m.word,
        learningWord: m.word || m.correctAnswer,
        nativeWord: m.meaning || m.correctAnswer || m.word,
        enWord: m.word || m.correctAnswer,
        sourceLang: 'en',
      }))
      .filter((d) => d.word);

    if (deck.length > 0) {
      navigate('WordQuiz', { customWords: deck, practiceSource: 'review' });
    } else {
      handleSwitchSegment('quiz');
    }
  };

  const handleToggleWordExamples = async (itemKey, wordText, meaningText) => {
    const nextOpen = !expandedExamples[itemKey];
    setExpandedExamples((prev) => ({ ...prev, [itemKey]: nextOpen }));
    if (nextOpen && !examplesMap[itemKey]) {
      setLoadingExampleKey(itemKey);
      try {
        const res = await AIService.getWordExamples({
          word: wordText,
          meaning: meaningText,
          targetLang: effectiveUiLang || nativeLang || 'tr',
          learningLang: effectiveLearningLang,
          username: user?.username || '',
        });
        if (res?.ok && Array.isArray(res.examples) && res.examples.length > 0) {
          setExamplesMap((prev) => ({ ...prev, [itemKey]: res.examples }));
        } else {
          setExamplesMap((prev) => ({
            ...prev,
            [itemKey]: ['Could not fetch example sentences. Check your connection or AI key.'],
          }));
        }
      } finally {
        setLoadingExampleKey((cur) => (cur === itemKey ? null : cur));
      }
    }
  };
  const [learnedModalVisible, setLearnedModalVisible] = useState(false);
  const [placementModalVisible, setPlacementModalVisible] = useState(false);
  const [placementState, setPlacementState] = useState({ completed: false });
  const [telemetryState, setTelemetryState] = useState(null);

  useEffect(() => {
    Storage.getPlacementTestState(user?.username)
      .then((st) => {
        if (st) setPlacementState(st);
      })
      .catch(() => {});
    Storage.getAiTelemetry(user?.username)
      .then((tel) => {
        if (tel) setTelemetryState(tel);
      })
      .catch(() => {});
  }, [user?.username]);

  // 1 when on 'words' (Your Progress visible), 0 when on 'quiz' or 'match' (Your Progress animates away & bar slides up)
  const collapseAnim = useRef(
    new Animated.Value((screenParams?.segment || initialSegment || 'words') === 'words' ? 1 : 0)
  ).current;

  useEffect(() => {
    if (screenParams?.segment && screenParams.segment !== activeSegment) {
      handleSwitchSegment(screenParams.segment);
    }
  }, [screenParams?.segment]);

  const handleSwitchSegment = (nextSeg) => {
    setActiveSegment(nextSeg);
    Animated.timing(collapseAnim, {
      toValue: nextSeg === 'words' ? 1 : 0,
      duration: 280,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  };

  const words = getWordList();
  const totalWords = comprehensiveWordList.length;
  const progressPercent = Math.min(100, Math.round((knownWords / totalWords) * 100));

  const aiProfile = useMemo(
    () =>
      computeAiSkillProfile({
        knownWords,
        streak,
        masteredCount: masteredWords?.length || 0,
        performanceAdjustment: telemetryState?.performanceAdjustment || 0,
        lastPerformanceDelta: telemetryState?.lastPerformanceDelta || 0,
        placementCefr: placementState?.cefr || null,
      }),
    [
      knownWords,
      streak,
      masteredWords?.length,
      telemetryState?.performanceAdjustment,
      telemetryState?.lastPerformanceDelta,
      placementState?.cefr,
    ]
  );

  const effectiveLearningLang = nativeLang === 'en' ? 'tr' : 'en';

  // Order & adapt vocabulary list to user's real CEFR level (A1 -> A2 -> B1 -> B2 -> C1)
  const activeCefr = userCefr || aiProfile.cefr || 'A1';
  const levelAdaptedWords = useMemo(() => {
    if (!Array.isArray(words) || words.length === 0) return [];
    return sortWordsByCefr(words, activeCefr);
  }, [words, activeCefr]);

  const sentenceBuilderPool = useMemo(() => {
    const exactCurated = levelAdaptedWords.filter((w) => w.cefr === activeCefr);
    if (exactCurated.length >= 24) return exactCurated;
    return filterWordsForCefr(words, activeCefr, 24);
  }, [levelAdaptedWords, words, activeCefr]);

  const filteredWords = useMemo(() => {
    let result = [];

    if (wordFilter === 'topic') {
      // Show ONLY the 10 generated words once generated; empty until user generates
      result = [...topicGeneratedWords];
    } else if (wordFilter === 'saved') {
      // Show ONLY words saved via tap/neon WordLookupModal
      const seen = new Set();
      (savedWords || []).forEach((s) => {
        if (!s) return;
        const wStr = typeof s === 'string' ? s : (s.enWord || s.learningWord || s.word || '');
        const keyLower = String(wStr).trim().toLowerCase();
        if (!keyLower || seen.has(keyLower)) return;
        seen.add(keyLower);
        result.push({
          word: typeof s === 'string' ? s : (s.word || wStr),
          meaning: typeof s === 'string' ? '' : (s.meaning || s.nativeWord || ''),
          learningWord: typeof s === 'string' ? s : (s.learningWord || s.word || wStr),
          nativeWord: typeof s === 'string' ? '' : (s.nativeWord || s.meaning || ''),
          enWord: typeof s === 'string' ? s : (s.enWord || s.word || wStr),
          examples: typeof s === 'object' && Array.isArray(s.examples) ? s.examples : undefined,
        });
      });
    } else if (wordFilter === 'favorites') {
      // Show ONLY words hearted in Improvement
      const seen = new Set();
      (favorites || []).forEach((f) => {
        if (!f) return;
        const wStr = typeof f === 'string' ? f : (f.enWord || f.learningWord || f.word || '');
        const keyLower = String(wStr).trim().toLowerCase();
        if (!keyLower || seen.has(keyLower)) return;
        seen.add(keyLower);
        const matchInDeck = levelAdaptedWords.find(
          (item) => String(item.enWord || item.learningWord || item.word || '').trim().toLowerCase() === keyLower
        );
        if (matchInDeck) {
          result.push(matchInDeck);
        } else {
          result.push({
            word: typeof f === 'string' ? f : (f.word || wStr),
            meaning: typeof f === 'string' ? '' : (f.meaning || f.nativeWord || ''),
            learningWord: typeof f === 'string' ? f : (f.learningWord || f.word || wStr),
            nativeWord: typeof f === 'string' ? '' : (f.nativeWord || f.meaning || ''),
            enWord: typeof f === 'string' ? f : (f.enWord || f.word || wStr),
            examples: typeof f === 'object' && Array.isArray(f.examples) ? f.examples : undefined,
          });
        }
      });
    } else {
      // 'all' -> all words in the app
      result = [...levelAdaptedWords];
    }

    if (selectedLetter !== 'ALL') {
      result = result.filter((item) => {
        const topText = item.learningWord || item.enWord || item.word || '';
        const normalizedTop = topText
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toUpperCase();
        if (normalizedTop.startsWith(selectedLetter)) return true;
        if (effectiveLearningLang === 'ru' && item.enWord) {
          return item.enWord.toUpperCase().startsWith(selectedLetter);
        }
        return false;
      });
    }

    if (search.trim()) {
      const q = search.toLowerCase().trim();
      result = result.filter(
        (item) =>
          (item.nativeWord && item.nativeWord.toLowerCase().includes(q)) ||
          (item.learningWord && item.learningWord.toLowerCase().includes(q)) ||
          (item.enWord && item.enWord.toLowerCase().includes(q)) ||
          item.word.toLowerCase().includes(q) ||
          (item.meaning && item.meaning.toLowerCase().includes(q))
      );
    }

    return result;
  }, [wordFilter, topicGeneratedWords, levelAdaptedWords, savedWords, favorites, search, selectedLetter, effectiveLearningLang]);

  const progressMaxHeight = collapseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 178],
  });
  const progressOpacity = collapseAnim.interpolate({
    inputRange: [0, 0.35, 1],
    outputRange: [0, 0, 1],
  });
  const progressMarginTop = collapseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 10],
  });
  const progressScale = collapseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.95, 1],
  });

  const renderWordItem = ({ item }) => {
    const favorited = isFavorite(item.word);
    const topText = item.learningWord || item.enWord || item.word;
    const rawBottom = String(item.nativeWord || item.meaning || '').trim();
    const bottomText = rawBottom.length > 48 && item.meaning && item.meaning.length < rawBottom.length ? item.meaning : rawBottom;
    const itemKey = String(topText || item.word).toLowerCase();
    const isExOpen = Boolean(expandedExamples[itemKey]);
    const isExLoading = loadingExampleKey === itemKey;
    const exampleList = Array.isArray(item.examples) && item.examples.length > 0
      ? item.examples
      : item.example
      ? [item.example]
      : examplesMap[itemKey] || [];

    const resolvedExplicitCefr = item?.cefr && item.cefr !== 'B1' ? item.cefr : undefined;
    const wordLevel = getWordCefrLevel({ ...item, cefr: resolvedExplicitCefr });
    return (
      <View style={[styles.wordCard, { backgroundColor: theme.card, borderColor: theme.border, flexDirection: 'column', alignItems: 'stretch' }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={styles.wordInfo}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <Text style={[styles.wordEnglish, Boolean(theme?.isLight) && { color: '#0f172a' }]}>{topText}</Text>
              <View style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6, backgroundColor: theme.surfaceTint2, borderWidth: 1, borderColor: theme.borderTint || theme.border }}>
                <Text style={{ fontSize: 9.5, fontWeight: '800', color: theme.accentStrong }}>{wordLevel}</Text>
              </View>
            </View>
            {Boolean(bottomText) && bottomText.trim().toLowerCase() !== String(topText || '').trim().toLowerCase() && (
              <Text style={[styles.wordTurkish, { color: theme.accent, marginTop: 2 }]}>{bottomText}</Text>
            )}
            <TouchableOpacity
              onPress={() => handleToggleWordExamples(itemKey, topText, bottomText)}
              activeOpacity={0.78}
              style={{
                alignSelf: 'flex-start',
                marginTop: 6,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 5,
                paddingHorizontal: 9,
                paddingVertical: 4,
                borderRadius: 999,
                backgroundColor: isExOpen ? theme.surfaceTint3 : theme.surfaceTint2,
                borderWidth: 1,
                borderColor: theme.borderTint || theme.border,
              }}
            >
              <Ionicons
                name={isExOpen ? 'chevron-up' : 'sparkles'}
                size={10.5}
                color={theme.accentStrong}
              />
              <Text style={{ fontSize: 10.5, fontWeight: '800', color: theme.accentStrong }}>
                {t('exampleSentences')}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.wordActions}>
            <TouchableOpacity
              style={[styles.actionBtn, { backgroundColor: theme.accentSoft }]}
              onPress={() => speakWord(topText, item.sourceLang || effectiveLearningLang)}
              activeOpacity={0.7}
            >
              <Ionicons name="volume-high-outline" size={20} color={theme.accent} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.actionBtn, { backgroundColor: theme.accentSoft }]}
              onPress={() => toggleFavorite(item)}
              activeOpacity={0.7}
            >
              <Ionicons
                name={favorited ? 'heart' : 'heart-outline'}
                size={20}
                color={favorited ? '#f43f5e' : '#94a3b8'}
              />
            </TouchableOpacity>

            {wordFilter === 'saved' && (
              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: 'rgba(244, 63, 94, 0.14)' }]}
                onPress={() => {
                  toggleSavedWord?.(item);
                }}
                activeOpacity={0.7}
              >
                <Ionicons name="trash-outline" size={18} color="#fb7185" />
              </TouchableOpacity>
            )}
          </View>
        </View>

        {isExOpen && (
          <View style={{ marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: 'rgba(148, 163, 184, 0.14)', gap: 4 }}>
            {isExLoading ? (
              <Text style={{ fontSize: 11.5, color: '#94a3b8', fontStyle: 'italic' }}>
                {t('loadingExamples')}
              </Text>
            ) : (
              exampleList.map((ex, eIdx) => (
                <TappableText
                  key={`ex_${eIdx}`}
                  text={`• ${ex}`}
                  baseStyle={{ fontSize: 12, color: Boolean(theme?.isLight) ? '#334155' : '#cbd5e1', lineHeight: 17 }}
                  neonColor={theme.accentStrong || '#38bdf8'}
                  onWordPress={(word, ctx) => setLookupState({ visible: true, word, context: ctx })}
                />
              ))
            )}
          </View>
        )}
      </View>
    );
  };

  const pool = sentenceBuilderPool.length > 0 ? sentenceBuilderPool : levelAdaptedWords;
  const curWord = pool[sbIdx % Math.max(1, pool.length)] || { learningWord: 'travel', nativeWord: 'seyahat' };
  const wText = curWord.learningWord || curWord.enWord || curWord.word;
  const mText = curWord.nativeWord || curWord.meaning || '';
  const handleCheckSentence = async () => {
    if (!sbInput.trim() || sbChecking) return;
    setSbChecking(true);
    try {
      const evalRes = await AIService.evaluateUserSentence({
        word: wText,
        meaning: mText,
        sentence: sbInput,
        cefrLevel: aiProfile.cefr,
        targetLang: effectiveUiLang || 'en',
        learningLang: effectiveLearningLang,
      });
      setSbResult(evalRes);
      recordStreakActivity?.('sentence')?.catch?.(() => {});
      Storage.recordAiTelemetry(user?.username, {
        activityCategory: 'improvement',
        reportEntry: {
          id: `sent_${Date.now()}`,
          activityType: 'sentence',
          scenarioTitle: effectiveUiLang === 'tr' ? `Cümle Kurma: "${wText}"` : `Sentence Builder: "${wText}"`,
          level: aiProfile.cefr,
          dateLabel: new Date().toLocaleDateString(),
          fluencyScore: Number(evalRes?.score || 75),
          grammarScore: Number(evalRes?.score || 75),
          mistakes:
            evalRes?.betterVersion && !evalRes?.isCorrect
              ? [{ original: sbInput.trim(), corrected: evalRes.betterVersion, explanation: evalRes.feedback }]
              : [],
          aiCoachNote: evalRes?.feedback || '',
        },
      }).catch(() => {});
    } finally {
      setSbChecking(false);
    }
  };
  const nextSentence = () => {
    setSbIdx((prev) => prev + 1);
    setSbInput('');
    setSbResult(null);
  };

  const modals = (
    <>
      <LearnedWordsModal
        visible={learnedModalVisible}
        onClose={() => setLearnedModalVisible(false)}
      />

      <WordLookupModal
        visible={lookupState.visible}
        word={lookupState.word}
        contextSentence={lookupState.context}
        onClose={() => setLookupState({ visible: false, word: '', context: '' })}
      />

      <PlacementTestModal
        visible={placementModalVisible}
        nativeLang={nativeLang}
        onClose={() => setPlacementModalVisible(false)}
        onCompleted={async (res) => {
          const saved = await Storage.setPlacementTestState(user?.username, res);
          setPlacementState(saved);
          updatePlacementCefr?.(saved?.cefr || res?.cefr || null);
        }}
        onOpenPro={(res) => {
          navigate('Pro', { fromPlacement: true, placementResult: res });
        }}
      />
    </>
  );

  if (isDesktop) {
    return (
      <>
        <WordsPage
          segment={screenParams?.segment || initialSegment || 'words'}
          words={filteredWords} total={totalWords}
          search={search} setSearch={setSearch} letters={ALPHABET} letter={selectedLetter} setLetter={setSelectedLetter}
          filter={wordFilter} setFilter={(id) => { setWordFilter(id); if (id !== 'topic') setTopicGeneratedWords([]); }}
          topic={{ value: aiPackTopic, set: setAiPackTopic, busy: aiPackBusy, generate: handleGenerateAiWordPack }}
          examples={{ open: expandedExamples, map: examplesMap, loading: loadingExampleKey, toggle: handleToggleWordExamples }}
          sentence={{ cefr: activeCefr, word: wText, meaning: mText, input: sbInput, setInput: setSbInput, busy: sbChecking, result: sbResult, check: handleCheckSentence, next: nextSentence }}
          speechLang={effectiveLearningLang} levelTested={Boolean(placementState?.cefr)}
          onLearned={() => setLearnedModalVisible(true)} onPlacement={() => setPlacementModalVisible(true)}
          onWord={(word, context) => setLookupState({ visible: true, word, context })}
        />
        {modals}
      </>
    );
  }

  return (
    <LinearGradient
      colors={theme.bg}
      locations={[0, 0.38, 1]}
      style={styles.container}
    >
      <Header
        title={t('improvementTitle')}
        showBack={false}
        gradientColors={theme.header}
        accentColor={theme.accent}
      />

      {isPro && isPilotUser(user?.username) && (
        <View style={{ paddingHorizontal: 16, paddingTop: 8, alignItems: 'flex-end' }}>
          <ListeningVoicePicker variant="chip" />
        </View>
      )}

      {/* ── 2. STICKY SLEEK 5-WAY SEGMENTED BAR (Words | Quiz | Match | Sentence | Mix) ── */}
      <View style={[styles.segmentedTrack, { backgroundColor: theme.card, borderColor: theme.border, marginTop: 10, padding: 5 }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: 'row', gap: 6, alignItems: 'center', paddingHorizontal: 2 }}>
        <TouchableOpacity
          style={[
            styles.segmentItem,
            { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', paddingHorizontal: 13, paddingVertical: 8, borderRadius: 12 },
            activeSegment === 'words' && { backgroundColor: theme.accent },
          ]}
          onPress={() => handleSwitchSegment('words')}
          activeOpacity={0.85}
        >
          <Ionicons
            name="book-outline"
            size={14}
            color={activeSegment === 'words' ? theme.onAccent : theme.accentStrong}
          />
          <Text
            style={[
              styles.segmentText,
              { color: theme.textSecondary },
              activeSegment === 'words' && [
                styles.segmentTextActive,
                { color: theme.onAccent },
              ],
            ]}
          >
            {effectiveUiLang === 'tr' ? 'Kelimeler' : 'Words'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.segmentItem,
            { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', paddingHorizontal: 13, paddingVertical: 8, borderRadius: 12 },
            activeSegment === 'quiz' && { backgroundColor: theme.accent },
          ]}
          onPress={() => handleSwitchSegment('quiz')}
          activeOpacity={0.85}
        >
          <Ionicons
            name="flash-outline"
            size={14}
            color={activeSegment === 'quiz' ? theme.onAccent : theme.accentStrong}
          />
          <Text
            style={[
              styles.segmentText,
              { color: theme.textSecondary },
              activeSegment === 'quiz' && [
                styles.segmentTextActive,
                { color: theme.onAccent },
              ],
            ]}
          >
            {effectiveUiLang === 'tr' ? 'Test' : 'Quiz'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.segmentItem,
            { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', paddingHorizontal: 13, paddingVertical: 8, borderRadius: 12 },
            activeSegment === 'match' && { backgroundColor: theme.accent },
          ]}
          onPress={() => handleSwitchSegment('match')}
          activeOpacity={0.85}
        >
          <Ionicons
            name="git-compare-outline"
            size={14}
            color={activeSegment === 'match' ? theme.onAccent : theme.accentStrong}
          />
          <Text
            style={[
              styles.segmentText,
              { color: theme.textSecondary },
              activeSegment === 'match' && [
                styles.segmentTextActive,
                { color: theme.onAccent },
              ],
            ]}
          >
            {effectiveUiLang === 'tr' ? 'Eşleştir' : 'Match'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.segmentItem,
            { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', paddingHorizontal: 13, paddingVertical: 8, borderRadius: 12 },
            activeSegment === 'sentence' && { backgroundColor: theme.accent },
          ]}
          onPress={() => handleSwitchSegment('sentence')}
          activeOpacity={0.85}
        >
          <Ionicons
            name="create-outline"
            size={14}
            color={activeSegment === 'sentence' ? theme.onAccent : theme.accentStrong}
          />
          <Text
            style={[
              styles.segmentText,
              { color: theme.textSecondary },
              activeSegment === 'sentence' && [
                styles.segmentTextActive,
                { color: theme.onAccent },
              ],
            ]}
          >
            {effectiveUiLang === 'tr' ? 'Cümle Kur' : 'Sentence'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.segmentItem,
            { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', paddingHorizontal: 13, paddingVertical: 8, borderRadius: 12 },
            activeSegment === 'mix' && { backgroundColor: theme.accent },
          ]}
          onPress={() => handleSwitchSegment('mix')}
          activeOpacity={0.85}
        >
          <Ionicons
            name="shuffle-outline"
            size={14}
            color={activeSegment === 'mix' ? theme.onAccent : theme.accentStrong}
          />
          <Text
            style={[
              styles.segmentText,
              { color: theme.textSecondary },
              activeSegment === 'mix' && [
                styles.segmentTextActive,
                { color: theme.onAccent },
              ],
            ]}
          >
            {effectiveUiLang === 'tr' ? 'Karışık' : 'Mix'}
          </Text>
        </TouchableOpacity>
        </ScrollView>
      </View>

      {/* ── 3. ACTIVE SEGMENT VIEW ── */}
      {activeSegment === 'quiz' ? (
        <View style={{ flex: 1 }}>
          <WordQuizScreen embedded />
        </View>
      ) : activeSegment === 'match' ? (
        <View style={{ flex: 1 }}>
          <WordMatchScreen embedded />
        </View>
      ) : activeSegment === 'sentence' ? (
        (() => {
          return (
            <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} showsVerticalScrollIndicator={false}>
              <View style={[styles.wordCard, { backgroundColor: theme.card, borderColor: theme.border, flexDirection: 'column', alignItems: 'stretch', gap: 10 }]}>
                <Text style={{ fontSize: 11, fontWeight: '900', color: theme.accent, letterSpacing: 0.5 }}>
                  {activeCefr} • {effectiveUiLang === 'tr' ? 'BU KELİMEYLE CÜMLE KUR' : 'WRITE A SENTENCE WITH THIS WORD'}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <View>
                    <Text style={{ fontSize: 22, fontWeight: '900', color: theme.textPrimary }}>{wText}</Text>
                    <Text style={{ fontSize: 13.5, fontWeight: '700', color: theme.accent, marginTop: 2 }}>{mText}</Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => speakWord(wText, effectiveLearningLang)}
                    style={[styles.actionBtn, { backgroundColor: theme.accentSoft }]}
                  >
                    <Ionicons name="volume-high-outline" size={20} color={theme.accent} />
                  </TouchableOpacity>
                </View>

                <TextInput
                  value={sbInput}
                  onChangeText={setSbInput}
                  placeholder={effectiveUiLang === 'tr' ? `"${wText}" kelimesiyle İngilizce cümle yaz...` : `Write an English sentence using "${wText}"...`}
                  placeholderTextColor="#64748b"
                  multiline
                  style={{
                    minHeight: 74,
                    backgroundColor: Boolean(theme?.isLight) ? '#ffffff' : 'rgba(15, 23, 42, 0.72)',
                    borderRadius: 12,
                    padding: 12,
                    color: Boolean(theme?.isLight) ? '#0f172a' : '#ffffff',
                    fontSize: 14,
                    borderWidth: 1,
                    borderColor: Boolean(theme?.isLight) ? theme.border : 'rgba(148, 163, 184, 0.25)',
                    textAlignVertical: 'top',
                  }}
                />

                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TouchableOpacity
                    onPress={handleCheckSentence}
                    disabled={sbChecking || !sbInput.trim()}
                    style={{
                      flex: 1,
                      backgroundColor: theme.accent,
                      borderRadius: 12,
                      paddingVertical: 12,
                      alignItems: 'center',
                      opacity: sbChecking || !sbInput.trim() ? 0.65 : 1,
                    }}
                  >
                    <Text style={{ fontSize: 13.5, fontWeight: '900', color: theme.accentText || '#04131a' }}>
                      {sbChecking ? '...' : (effectiveUiLang === 'tr' ? 'AI ile Kontrol Et' : 'Check with AI')}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => {
                      setSbIdx((prev) => prev + 1);
                      setSbInput('');
                      setSbResult(null);
                    }}
                    style={{
                      paddingHorizontal: 14,
                      borderRadius: 12,
                      backgroundColor: Boolean(theme?.isLight) ? theme.accentSoft : 'rgba(148, 163, 184, 0.16)',
                      borderWidth: Boolean(theme?.isLight) ? 1 : 0,
                      borderColor: theme.border,
                      justifyContent: 'center',
                    }}
                  >
                    <Text style={{ fontSize: 12.5, fontWeight: '800', color: Boolean(theme?.isLight) ? theme.accent : '#cbd5e1' }}>
                      {effectiveUiLang === 'tr' ? 'Sonraki' : 'Next'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              {sbResult && (
                <View style={[styles.wordCard, { backgroundColor: 'rgba(15, 23, 42, 0.92)', borderColor: sbResult.isCorrect ? '#34d399' : '#fbbf24', flexDirection: 'column', alignItems: 'stretch', gap: 8 }]}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={{ fontSize: 13, fontWeight: '900', color: sbResult.isCorrect ? '#34d399' : '#fbbf24' }}>
                      {sbResult.isCorrect ? '✓ Natural & Correct' : '✎ Can Be Improved'} • {sbResult.score}/100
                    </Text>
                  </View>
                  {!!sbResult.feedback && (
                    <Text style={{ fontSize: 12.5, color: '#cbd5e1', lineHeight: 18 }}>
                      {sbResult.feedback}
                    </Text>
                  )}
                  {!!sbResult.betterVersion && (
                    <View style={{ backgroundColor: 'rgba(52, 211, 153, 0.12)', borderRadius: 10, padding: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#34d399' }}>
                          {effectiveUiLang === 'tr' ? 'Daha Doğal Söyleniş:' : 'More Natural Phrasing:'}
                        </Text>
                        <TappableText
                          text={sbResult.betterVersion}
                          baseStyle={{ fontSize: 13, fontWeight: '700', color: theme.textPrimary, marginTop: 2 }}
                          neonColor={theme.successStrong || '#34d399'}
                          onWordPress={(word, ctx) => setLookupState({ visible: true, word, context: ctx })}
                        />
                      </View>
                      <TouchableOpacity onPress={() => speakWord(sbResult.betterVersion, effectiveLearningLang)}>
                        <Ionicons name="volume-high-outline" size={20} color="#34d399" />
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              )}
            </ScrollView>
          );
        })()
      ) : activeSegment === 'mix' ? (
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 8 }}>
            <Text style={{ fontSize: 12, fontWeight: '800', color: theme.accent }}>
              Mix • {mixSubMode === 'quiz' ? 'Quiz & Gap-Fill' : mixSubMode === 'match' ? 'Match' : 'Sentence Builder'}
            </Text>
            <TouchableOpacity
              onPress={() => {
                const order = ['quiz', 'match', 'sentence'];
                const next = order[(order.indexOf(mixSubMode) + 1) % order.length];
                setMixSubMode(next);
                setMixStep((p) => p + 1);
              }}
              style={{ paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999, backgroundColor: theme.accentSoft, borderWidth: 1, borderColor: theme.border }}
            >
              <Text style={{ fontSize: 11.5, fontWeight: '800', color: theme.accent }}>
                {effectiveUiLang === 'tr' ? 'Sonraki Mod ›' : 'Switch Round ›'}
              </Text>
            </TouchableOpacity>
          </View>
          {mixSubMode === 'match' ? (
            <WordMatchScreen embedded key={`mix_m_${mixStep}`} />
          ) : mixSubMode === 'sentence' ? (
            <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
              <TouchableOpacity
                onPress={() => handleSwitchSegment('sentence')}
                style={{ backgroundColor: theme.card, borderRadius: 14, padding: 16, borderWidth: 1, borderColor: theme.border, alignItems: 'center', gap: 6 }}
              >
                <Ionicons name="create-outline" size={26} color={theme.accentStrong} />
                <Text style={{ fontSize: 14, fontWeight: '900', color: theme.textPrimary }}>
                  {effectiveUiLang === 'tr' ? 'Cümle Kurma Turunu Başlat' : 'Start Sentence Building Round'}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          ) : (
            <WordQuizScreen embedded key={`mix_q_${mixStep}`} />
          )}
        </View>
      ) : (
        <>
          {/* SEARCH INPUT */}
          <View style={[styles.searchBarWrap, { backgroundColor: theme.inputBg, borderColor: theme.borderTint || theme.border }]}>
            <Ionicons name="search" size={18} color={theme.accentStrong} style={{ marginRight: 8 }} />
            <TextInput
              style={[styles.searchInput, { color: theme.textPrimary }]}
              placeholder={t('searchPlaceholder')}
              placeholderTextColor={theme.textMuted}
              value={search}
              onChangeText={setSearch}
            />
            {search ? (
              <TouchableOpacity onPress={() => setSearch('')}>
                <Ionicons name="close-circle" size={18} color={theme.textSecondary} />
              </TouchableOpacity>
            ) : null}
          </View>

          {/* ALL, SAVED, FAVORITES & TOPIC FILTER */}
          <View style={styles.filterBarWrap}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ flexGrow: 0, flexShrink: 0 }}
              contentContainerStyle={styles.filterRow}
            >
              <TouchableOpacity
                style={[
                  styles.favFilterBtn,
                  { borderColor: theme.accent, backgroundColor: theme.accentSoft },
                  wordFilter === 'all' && { backgroundColor: theme.accent, borderColor: theme.accent },
                ]}
                onPress={() => {
                  setWordFilter('all');
                  setTopicGeneratedWords([]);
                }}
              >
                <Ionicons
                  name={wordFilter === 'all' ? 'apps' : 'apps-outline'}
                  size={14}
                  color={wordFilter === 'all' ? theme.onAccent : theme.accentStrong}
                  style={{ marginRight: 5 }}
                />
                <Text numberOfLines={1} style={[styles.favFilterText, { color: wordFilter === 'all' ? theme.onAccent : theme.accentStrong }]}>
                  {t('filterAll')}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.favFilterBtn,
                  { borderColor: theme.info, backgroundColor: theme.infoSoft },
                  wordFilter === 'saved' && { backgroundColor: theme.info, borderColor: theme.info },
                ]}
                onPress={() => {
                  setWordFilter('saved');
                  setTopicGeneratedWords([]);
                }}
              >
                <Ionicons
                  name={wordFilter === 'saved' ? 'bookmark' : 'bookmark-outline'}
                  size={14}
                  color={wordFilter === 'saved' ? theme.onInfo : theme.infoStrong}
                  style={{ marginRight: 5 }}
                />
                <Text numberOfLines={1} style={[styles.favFilterText, { color: wordFilter === 'saved' ? theme.onInfo : theme.infoStrong }]}>
                  {t('savedTab')}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.favFilterBtn,
                  { borderColor: theme.danger, backgroundColor: theme.dangerSoft },
                  wordFilter === 'favorites' && { backgroundColor: theme.danger, borderColor: theme.danger },
                ]}
                onPress={() => {
                  setWordFilter('favorites');
                  setTopicGeneratedWords([]);
                }}
              >
                <Ionicons
                  name={wordFilter === 'favorites' ? 'heart' : 'heart-outline'}
                  size={14}
                  color={wordFilter === 'favorites' ? theme.onDanger : theme.dangerStrong}
                  style={{ marginRight: 5 }}
                />
                <Text numberOfLines={1} style={[styles.favFilterText, { color: wordFilter === 'favorites' ? theme.onDanger : theme.dangerStrong }]}>
                  {effectiveUiLang === 'tr' ? 'Favoriler' : 'Favorites'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  setWordFilter('topic');
                }}
                activeOpacity={0.85}
                style={[
                  styles.favFilterBtn,
                  {
                    borderColor: theme.accent,
                    backgroundColor: wordFilter === 'topic' ? theme.accent : theme.accentSoft,
                    gap: 5,
                  },
                ]}
              >
                <Ionicons
                  name={wordFilter === 'topic' ? 'sparkles' : 'sparkles-outline'}
                  size={13}
                  color={wordFilter === 'topic' ? theme.onAccent : theme.accentStrong}
                />
                <Text numberOfLines={1} style={[styles.favFilterText, { color: wordFilter === 'topic' ? theme.onAccent : theme.accentStrong }]}>
                  {effectiveUiLang === 'tr' ? 'Konuya Göre Üret' : 'Topic Words'}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>

          {wordFilter === 'topic' && (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                marginHorizontal: 16,
                marginBottom: 8,
                backgroundColor: theme.surfaceVariant,
                borderRadius: 12,
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderWidth: 1,
                borderColor: theme.borderStrong,
              }}
            >
              <TextInput
                value={aiPackTopic}
                onChangeText={setAiPackTopic}
                placeholder={effectiveUiLang === 'tr' ? 'Konu (örn. Seyahat, Teknoloji, İş)...' : 'Topic (e.g. Travel, Tech, Business)...'}
                placeholderTextColor={theme.textMuted}
                style={{ flex: 1, color: theme.textPrimary, fontSize: 12.5, paddingVertical: 4 }}
              />
              <TouchableOpacity
                onPress={handleGenerateAiWordPack}
                disabled={aiPackBusy}
                style={{
                  backgroundColor: theme.accent,
                  borderRadius: 9,
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                }}
              >
                <Text style={{ fontSize: 11.5, fontWeight: '900', color: theme.onAccent }}>
                  {aiPackBusy ? '...' : (effectiveUiLang === 'tr' ? '10 Üret' : 'Generate 10')}
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {/* WORD CARDS LIST (Virtualized + getItemLayout + windowSize optimized) */}
          <FlatList
            data={filteredWords}
            keyExtractor={(item, index) => String(item.enWord || item.word || index)}
            renderItem={renderWordItem}
            getItemLayout={(_data, index) => ({ length: 96, offset: 96 * index, index })}
            initialNumToRender={12}
            maxToRenderPerBatch={10}
            windowSize={7}
            updateCellsBatchingPeriod={40}
            removeClippedSubviews={Platform.OS === 'android'}
            contentContainerStyle={styles.wordsList}
            showsVerticalScrollIndicator={false}
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <Ionicons
                  name={wordFilter === 'topic' ? 'sparkles-outline' : wordFilter === 'saved' ? 'bookmark-outline' : wordFilter === 'favorites' ? 'heart-outline' : 'search-outline'}
                  size={42}
                  color="#64748b"
                />
                <Text style={styles.emptyTitle}>
                  {wordFilter === 'topic'
                    ? (effectiveUiLang === 'tr'
                        ? 'Yukarıdan bir konu yazıp "10 Üret" butonuna basın.'
                        : 'Enter a topic above and tap "Generate 10".')
                    : wordFilter === 'saved'
                    ? (effectiveUiLang === 'tr'
                        ? 'Henüz kaydedilen kelime yok.'
                        : 'No saved words yet.')
                    : wordFilter === 'favorites'
                    ? (effectiveUiLang === 'tr'
                        ? 'Henüz favori kelime yok.'
                        : 'No favorite words yet.')
                    : t('noMatch')}
                </Text>
              </View>
            }
          />
        </>
      )}

      {modals}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  progressAnimatedOuter: {
    overflow: 'hidden',
  },
  progressTouchWrap: {
    marginHorizontal: 16,
  },
  progressCard: {
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: 'rgba(147, 197, 253, 0.22)',
  },
  progressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
    gap: 8,
  },
  progressTitleCol: {
    flex: 1,
    flexShrink: 1,
    gap: 5,
    paddingRight: 4,
  },
  progressCardTitle: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  levelBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255,255,255,0.05)',
    maxWidth: '100%',
  },
  levelBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.2,
    flexShrink: 1,
  },
  blurredLevelPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    alignSelf: 'flex-start',
    maxWidth: '100%',
  },
  proLockTagMini: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(245, 158, 11, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.48)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  proLockTagMiniText: {
    fontSize: 9,
    fontWeight: '900',
    color: '#fde68a',
    letterSpacing: 0.5,
  },
  progressRightCol: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    flexShrink: 0,
    gap: 4,
  },
  statCountRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 3,
  },
  bigNumber: {
    fontSize: 19,
    fontWeight: '800',
    color: '#ffffff',
    letterSpacing: -0.4,
  },
  totalNumber: {
    fontSize: 11,
    color: '#94a3b8',
    fontWeight: '600',
  },
  streakBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(245,158,11,0.12)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.28)',
  },
  streakBadgePending: {
    backgroundColor: 'rgba(148,163,184,0.1)',
    borderColor: 'rgba(148,163,184,0.24)',
  },
  streakCount: {
    color: '#f59e0b',
    fontWeight: '700',
    fontSize: 10.5,
  },
  progressBarTrack: {
    height: 5,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  progressFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 7,
  },
  progressSubtext: {
    fontSize: 10.5,
    color: '#94a3b8',
    fontWeight: '500',
  },
  viewLearnedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  viewLearnedText: {
    fontSize: 11,
    fontWeight: '700',
  },

  // Modern Emoji-Free 3-Way Segmented Bar
  segmentedTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginTop: 9,
    padding: 4,
    borderRadius: 13,
    borderWidth: 1,
    gap: 4,
  },
  segmentItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 9,
  },
  segmentText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#cbd5e1',
    letterSpacing: 0.2,
  },
  segmentTextActive: {
    fontWeight: '800',
  },

  searchBarWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(10, 36, 30, 0.82)',
    borderRadius: 13,
    marginHorizontal: 16,
    marginTop: 9,
    paddingHorizontal: 13,
    height: 42,
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.22)',
  },
  searchInput: {
    flex: 1,
    color: '#ffffff',
    fontSize: 13.5,
  },
  filterBarWrap: {
    flexShrink: 0,
    minHeight: 44,
    justifyContent: 'center',
    marginTop: 8,
    marginBottom: 6,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 8,
  },
  favFilterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    minHeight: 34,
    backgroundColor: 'rgba(244, 63, 94, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(244, 63, 94, 0.3)',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  favFilterBtnActive: {
    backgroundColor: '#f43f5e',
    borderColor: '#f43f5e',
  },
  favFilterText: {
    fontSize: 12,
    color: '#f43f5e',
    fontWeight: '700',
  },
  favFilterTextActive: {
    color: '#ffffff',
  },
  alphabetList: {
    paddingRight: 16,
    gap: 6,
  },
  letterPill: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(10, 36, 30, 0.7)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.14)',
  },
  letterText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#94a3b8',
  },
  wordsList: {
    paddingHorizontal: 16,
    paddingBottom: 40,
    gap: 9,
  },
  wordCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(10, 34, 29, 0.78)',
    borderRadius: 16,
    padding: 13,
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.16)',
  },
  wordInfo: {
    flex: 1,
    marginRight: 12,
  },
  wordEnglish: {
    fontSize: 15.5,
    fontWeight: '700',
    color: '#ffffff',
    letterSpacing: -0.2,
  },
  wordTurkish: {
    fontSize: 13,
    color: '#34d399',
    marginTop: 2,
  },
  wordActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  actionBtn: {
    width: 35,
    height: 35,
    borderRadius: 17.5,
    backgroundColor: 'rgba(52, 211, 153, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 50,
  },
  emptyTitle: {
    color: '#94a3b8',
    fontSize: 14,
    marginTop: 10,
  },
});
