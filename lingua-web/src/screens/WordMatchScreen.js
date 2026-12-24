import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Pressable,
  StyleSheet,
  ScrollView,
  Alert
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { useIsDesktop } from '../hooks/useWebLayout';
import MatchView from '../web/pages/MatchView';
import { useNav } from '../context/NavigationContext';
import Header from '../components/Header';
import LinguaMascot from '../components/LinguaMascot';
import AdInterstitialModal from '../components/AdInterstitialModal';
import { speakWord } from '../services/speech';
import { filterWordsForCefr } from '../utils/cefrWords';

export default function WordMatchScreen({ embedded = false }) {
  const { markWordMastered, recordWrongWord, recordStreakActivity, isPro, streakCelebration, userCefr = 'B1' } = useAuth();
  const { getWordList, nativeLang, learningLang, direction, t } = useLanguage();
  const { getPageTheme } = useTheme();
  const { screenParams, navigate } = useNav();
  const theme = getPageTheme('WordMatch');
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
          enWord: String(item?.enWord || lw).trim(),
          sourceLang: item?.sourceLang || 'auto',
        };
      })
      .filter(Boolean);
  }, [screenParams, practiceSource]);

  const isSavedMode = savedDeck.length >= 2;
  const isLearnedDeck = isSavedMode && practiceSource === 'learned';

  const [roundWords, setRoundWords] = useState([]);
  const [shuffledMeanings, setShuffledMeanings] = useState([]);
  const [selectedWord, setSelectedWord] = useState(null);
  const [selectedMeaning, setSelectedMeaning] = useState(null);
  const [matchedPairs, setMatchedPairs] = useState([]);
  const [roundScore, setRoundScore] = useState(0);
  const [roundNumber, setRoundNumber] = useState(1);
  const [mismatchError, setMismatchError] = useState(false);
  const [showAdModal, setShowAdModal] = useState(false);

  const words = getWordList();

  useEffect(() => {
    startNewRound();
  }, [roundNumber, nativeLang, learningLang, direction, isSavedMode]);

  const startNewRound = () => {
    const pool = isSavedMode ? savedDeck : words;
    if (!pool || pool.length < 2) return;

    setSelectedWord(null);
    setSelectedMeaning(null);
    setMatchedPairs([]);
    setMismatchError(false);

    const pairCount = Math.min(5, pool.length);
    let candidatePool = pool;
    if (!isSavedMode && pool.length > 20) {
      const levelFiltered = filterWordsForCefr(pool, userCefr, 10);
      if (levelFiltered.length >= 10) {
        candidatePool = levelFiltered;
      }
    }
    const chosen = [...candidatePool].sort(() => 0.5 - Math.random()).slice(0, pairCount);

    setRoundWords(chosen);

    // Shuffle meanings separately
    const meanings = chosen.map(c => ({ id: c.word, meaning: c.meaning }));
    setShuffledMeanings(meanings.sort(() => 0.5 - Math.random()));
  };

  const mismatchTimerRef = React.useRef(null);

  const handleSelectWord = (item) => {
    if (matchedPairs.includes(item.word)) return;
    if (mismatchTimerRef.current) {
      clearTimeout(mismatchTimerRef.current);
      mismatchTimerRef.current = null;
    }
    setSelectedWord(item.word);
    setMismatchError(false);
    setTimeout(() => {
      speakWord(item.word, isSavedMode ? (item.sourceLang || 'auto') : (nativeLang === 'en' ? 'tr' : 'en'));
    }, 40);

    if (selectedMeaning) {
      checkMatch(item.word, selectedMeaning);
    }
  };

  const handleSelectMeaning = (item) => {
    if (matchedPairs.includes(item.id)) return;
    if (mismatchTimerRef.current) {
      clearTimeout(mismatchTimerRef.current);
      mismatchTimerRef.current = null;
    }
    setSelectedMeaning(item.id);
    setMismatchError(false);

    if (selectedWord) {
      checkMatch(selectedWord, item.id);
    }
  };

  const checkMatch = (wordId, meaningId) => {
    if (wordId === meaningId) {
      const newMatched = [...matchedPairs, wordId];
      setMatchedPairs(newMatched);
      setSelectedWord(null);
      setSelectedMeaning(null);
      setRoundScore(prev => prev + 10);
      const matchedItem = roundWords.find((w) => w.word === wordId);
      const masteryKey = matchedItem?.enWord || matchedItem?.learningWord || wordId;
      setTimeout(() => {
        markWordMastered(masteryKey, matchedItem ? {
          word: matchedItem.learningWord || matchedItem.word,
          meaning: matchedItem.meaning,
          learningWord: matchedItem.learningWord || matchedItem.word,
          nativeWord: matchedItem.meaning,
          enWord: matchedItem.enWord || matchedItem.word,
          sourceLang: isSavedMode ? (matchedItem.sourceLang || 'auto') : 'en',
        } : null);

        if (roundWords.length > 0 && newMatched.length === roundWords.length) {
          if (recordStreakActivity) {
            recordStreakActivity('match');
          }
          if (!isPro) {
            setShowAdModal(true);
          }
        }
      }, 60);
    } else {
      setMismatchError(true);
      const mismatchedWord = roundWords.find((w) => w.word === wordId);
      if (mismatchedWord) {
        recordWrongWord?.({
          word: mismatchedWord.learningWord || mismatchedWord.word,
          enWord: mismatchedWord.enWord || mismatchedWord.word,
          meaning: mismatchedWord.meaning,
          nativeWord: mismatchedWord.meaning,
        }).catch?.(() => {});
      }
      if (mismatchTimerRef.current) clearTimeout(mismatchTimerRef.current);
      mismatchTimerRef.current = setTimeout(() => {
        setSelectedWord(null);
        setSelectedMeaning(null);
        setMismatchError(false);
        mismatchTimerRef.current = null;
      }, 650);
    }
  };

  const isRoundComplete = roundWords.length > 0 && matchedPairs.length === roundWords.length;

  const adModal = (
    <AdInterstitialModal
      visible={showAdModal && !streakCelebration}
      isPro={isPro}
      onClose={() => setShowAdModal(false)}
      onUpgradePro={() => {
        setShowAdModal(false);
        navigate('Pro');
      }}
    />
  );

  if (isDesktop) {
    return (
      <>
        <MatchView
          deck={isLearnedDeck ? t('learnedPracticeBadge') : isSavedMode ? t('savedPracticeBadge') : ''}
          words={roundWords} meanings={shuffledMeanings} matched={matchedPairs} word={selectedWord} meaning={selectedMeaning}
          wrong={mismatchError} round={roundNumber} score={roundScore} done={isRoundComplete} isPro={isPro}
          onWord={handleSelectWord} onMeaning={handleSelectMeaning} onNext={() => setRoundNumber((prev) => prev + 1)}
        />
        {adModal}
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
                : t('wordMatch')
          }
          subtitle={`${t('roundLabel')} ${roundNumber} • ${t('matched')}: ${matchedPairs.length}/${roundWords.length || 5} • ${t('score')}: ${roundScore}`}
          gradientColors={theme.header}
          accentColor={theme.accent}
        />
      )}

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        scrollEnabled={isRoundComplete}
      >
        {/* Tip Box */}
        <View style={[styles.tipBox, { backgroundColor: theme.accentSoft, borderColor: theme.border }]}>
          <Text style={[styles.tipText, { color: theme.accent }]}>
            {t('matchTip')}
          </Text>
        </View>

        {/* Dual Columns Matching Area */}
        <View style={styles.matchArea}>
          {/* Left Column: English Words */}
          <View style={styles.column}>
            <Text style={[styles.colHeader, { color: theme.accent }]}>{t('wordsLabel')}</Text>
            {roundWords.map((item, idx) => {
              const isMatched = matchedPairs.includes(item.word);
              const isSelected = selectedWord === item.word;

              return (
                <Pressable
                  key={`word_${item.word}_${idx}`}
                  style={({ pressed }) => [
                    styles.matchCard,
                    { backgroundColor: theme.card, borderColor: theme.border },
                    isSelected && { backgroundColor: theme.accentSoft, borderColor: theme.accent },
                    isMatched && styles.matchCardMatched,
                    mismatchError && isSelected && styles.matchCardMismatch,
                    pressed && !isMatched && { opacity: 0.78 },
                  ]}
                  onPress={() => handleSelectWord(item)}
                  disabled={isMatched}
                  hitSlop={4}
                >
                  <Text
                    style={[
                      styles.matchCardText,
                      Boolean(theme?.isLight) && { color: '#0f172a' },
                      isSelected && styles.matchCardTextSelected,
                      isMatched && styles.matchCardTextMatched
                    ]}
                  >
                    {item.word}
                  </Text>
                  {isMatched && <Ionicons name="checkmark-circle" size={16} color="#10b981" />}
                </Pressable>
              );
            })}
          </View>

          {/* Right Column: Meanings */}
          <View style={styles.column}>
            <Text style={[styles.colHeader, { color: theme.accent }]}>{t('meaningsLabel')}</Text>
            {shuffledMeanings.map((item, idx) => {
              const isMatched = matchedPairs.includes(item.id);
              const isSelected = selectedMeaning === item.id;

              return (
                <Pressable
                  key={`meaning_${item.id}_${idx}`}
                  style={({ pressed }) => [
                    styles.matchCard,
                    { backgroundColor: theme.card, borderColor: theme.border },
                    isSelected && { backgroundColor: theme.accentSoft, borderColor: theme.accent },
                    isMatched && styles.matchCardMatched,
                    mismatchError && isSelected && styles.matchCardMismatch,
                    pressed && !isMatched && { opacity: 0.78 },
                  ]}
                  onPress={() => handleSelectMeaning(item)}
                  disabled={isMatched}
                  hitSlop={4}
                >
                  <Text
                    style={[
                      styles.matchCardText,
                      Boolean(theme?.isLight) && { color: '#0f172a' },
                      isSelected && styles.matchCardTextSelected,
                      isMatched && styles.matchCardTextMatched
                    ]}
                  >
                    {item.meaning}
                  </Text>
                  {isMatched && <Ionicons name="checkmark-circle" size={16} color="#10b981" />}
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Round Completion Celebration */}
        {isRoundComplete && (
          <View style={[styles.celebrationCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <LinguaMascot
              key={`match_cel_${roundNumber}`}
              variant="random"
              entrance="dropIn"
              size={146}
              proAura={isPro}
              style={{ marginBottom: 8 }}
            />
            <Text style={[styles.celebrationTitle, { color: theme.textPrimary }]}>{t('greatJobRoundDone')}</Text>
            <Text style={[styles.celebrationSub, { color: theme.textSecondary }]}>{t('allWordsMatchedSub')}</Text>
            <TouchableOpacity
              style={[styles.nextRoundBtn, { backgroundColor: theme.accent }]}
              onPress={() => setRoundNumber(prev => prev + 1)}
              activeOpacity={0.8}
            >
              <Text style={[styles.nextRoundBtnText, { color: theme.onAccent }]}>{t('nextRoundBtn')}</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>

      {adModal}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  tipBox: {
    backgroundColor: 'rgba(14, 58, 74, 0.45)',
    borderWidth: 1,
    borderColor: 'rgba(34, 211, 238, 0.25)',
    borderRadius: 14,
    padding: 12,
    marginBottom: 18,
  },
  tipText: {
    color: '#a5f3fc',
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500',
  },
  matchArea: {
    flexDirection: 'row',
    gap: 12,
  },
  column: {
    flex: 1,
    gap: 10,
  },
  colHeader: {
    fontSize: 11,
    fontWeight: '700',
    color: '#67e8f9',
    marginBottom: 4,
    textAlign: 'center',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  matchCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(12, 36, 48, 0.82)',
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: 'rgba(34, 211, 238, 0.18)',
    minHeight: 54,
  },
  matchCardSelected: {
    borderColor: '#22d3ee',
    backgroundColor: 'rgba(8, 145, 178, 0.35)',
  },
  matchCardMatched: {
    borderColor: 'rgba(52, 211, 153, 0.3)',
    backgroundColor: 'rgba(52, 211, 153, 0.06)',
    opacity: 0.5,
  },
  matchCardMismatch: {
    borderColor: '#ef4444',
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
  },
  matchCardText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#ffffff',
    flex: 1,
    letterSpacing: -0.2,
  },
  matchCardTextSelected: {
    color: '#ffffff',
    fontWeight: '700',
  },
  matchCardTextMatched: {
    color: '#34d399',
    textDecorationLine: 'line-through',
  },
  celebrationCard: {
    marginTop: 24,
    backgroundColor: 'rgba(16, 36, 64, 0.9)',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.35)',
    padding: 22,
    alignItems: 'center',
  },
  celebrationIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(52, 211, 153, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  celebrationTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#ffffff',
    letterSpacing: -0.3,
  },
  celebrationSub: {
    fontSize: 12,
    color: '#94a3b8',
    marginTop: 4,
    marginBottom: 16,
    fontWeight: '500',
  },
  nextRoundBtn: {
    backgroundColor: '#0891b2',
    paddingVertical: 12,
    paddingHorizontal: 28,
    borderRadius: 14,
  },
  nextRoundBtnText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 13,
    letterSpacing: 0.2,
  },
});

