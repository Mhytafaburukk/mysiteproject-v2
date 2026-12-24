// src/components/LearnedWordsModal.js - Learned/Mastered Vocabulary Viewer & Practice Launcher
import React, { useMemo } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { useNav } from '../context/NavigationContext';
import { speakWord } from '../services/speech';
import AIService from '../services/aiService';
import { useIsDesktop } from '../hooks/useWebLayout';
import LearnedWords from '../web/LearnedWords';
import GAP_FILL_SENTENCES, {
  getGapFillWordMeaning,
  isFullSentenceMeaning,
} from '../data/gapFillSentences';

export default function LearnedWordsModal({ visible, onClose, inline }) {
  const {
    user,
    isPro,
    knownWords,
    masteredWords,
    masteredWordDetails,
    dismissedLearnedWords,
    favorites,
    isFavorite,
    toggleFavorite,
    dismissLearnedWord,
  } = useAuth();
  const { getWordList, nativeLang, learningLang, effectiveUiLang, t } = useLanguage();
  const { getPageTheme } = useTheme();
  const { navigate } = useNav();
  const theme = getPageTheme('WordList');

  const effectiveLearningLang =
    learningLang === nativeLang ? (nativeLang === 'en' ? 'tr' : 'en') : learningLang;

  const words = getWordList();

  const learnedItems = useMemo(() => {
    const wordLookup = new Map();
    for (const item of words || []) {
      const candidates = [item.enWord, item.learningWord, item.word];
      for (const c of candidates) {
        const k = String(c || '').trim().toLowerCase();
        if (k && !wordLookup.has(k)) {
          wordLookup.set(k, item);
        }
      }
    }

    const favLookup = new Map();
    for (const f of favorites || []) {
      if (f && typeof f === 'object') {
        const candidates = [f.enWord, f.learningWord, f.word];
        for (const c of candidates) {
          const k = String(c || '').trim().toLowerCase();
          if (k && !favLookup.has(k)) {
            favLookup.set(k, f);
          }
        }
      }
    }

    const gapLookup = new Map();
    for (const g of GAP_FILL_SENTENCES || []) {
      const k = String(g?.answer || '').trim().toLowerCase();
      if (k && !gapLookup.has(k)) {
        gapLookup.set(k, g);
      }
    }

    const dismissedSet = new Set(
      (dismissedLearnedWords || []).map((w) => String(w || '').trim().toLowerCase())
    );
    const list = [];
    const seen = new Set();
    const reversedKeys = [...(masteredWords || [])].reverse();

    for (const rawKey of reversedKeys) {
      const k = String(rawKey || '').trim().toLowerCase();
      if (!k || seen.has(k) || dismissedSet.has(k)) continue;
      seen.add(k);

      const storedDetail = masteredWordDetails?.[k];
      const dictMatch = wordLookup.get(k);
      const favMatch = favLookup.get(k);
      const gapMatch = gapLookup.get(k);

      if (storedDetail && (storedDetail.learningWord || storedDetail.word)) {
        const lw = storedDetail.learningWord || storedDetail.word;
        const rawStoredMeaning = storedDetail.nativeWord || storedDetail.meaning || '';
        const cleanWordMeaning = getGapFillWordMeaning(lw, nativeLang, words);
        const nw =
          (!isFullSentenceMeaning(rawStoredMeaning) && rawStoredMeaning) ||
          cleanWordMeaning ||
          dictMatch?.nativeWord ||
          dictMatch?.meaning ||
          favMatch?.nativeWord ||
          favMatch?.meaning ||
          rawStoredMeaning ||
          '';
        list.push({
          word: lw,
          meaning: nw,
          learningWord: lw,
          nativeWord: nw,
          enWord: storedDetail.enWord || dictMatch?.enWord || lw,
          sourceLang: storedDetail.sourceLang || effectiveLearningLang || 'en',
        });
      } else if (dictMatch) {
        const lw = dictMatch.learningWord || dictMatch.word;
        const nw = dictMatch.nativeWord || dictMatch.meaning || '';
        list.push({
          word: lw,
          meaning: nw,
          learningWord: lw,
          nativeWord: nw,
          enWord: dictMatch.enWord || lw,
          sourceLang: effectiveLearningLang || 'en',
        });
      } else if (favMatch) {
        const lw = favMatch.learningWord || favMatch.word || k;
        const nw = favMatch.nativeWord || favMatch.meaning || '';
        list.push({
          word: lw,
          meaning: nw,
          learningWord: lw,
          nativeWord: nw,
          enWord: favMatch.enWord || lw,
          sourceLang: favMatch.sourceLang || effectiveLearningLang || 'en',
        });
      } else if (gapMatch) {
        const tr = getGapFillWordMeaning(gapMatch.answer, nativeLang, words);
        list.push({
          word: gapMatch.answer,
          meaning: tr,
          learningWord: gapMatch.answer,
          nativeWord: tr,
          enWord: gapMatch.answer,
          sourceLang: 'en',
        });
      } else {
        const tr = getGapFillWordMeaning(rawKey, nativeLang, words);
        list.push({
          word: rawKey,
          meaning: tr,
          learningWord: rawKey,
          nativeWord: tr,
          enWord: rawKey,
          sourceLang: effectiveLearningLang || 'en',
        });
      }
    }

    return list;
  }, [masteredWords, masteredWordDetails, dismissedLearnedWords, words, favorites, nativeLang, effectiveLearningLang]);

  const startPractice = (targetScreen) => {
    if (learnedItems.length === 0) return;
    if (targetScreen === 'WordMatch' && learnedItems.length < 2) {
      Alert.alert('Lingua', t('matchMinTwoWords'));
      return;
    }
    const deck = learnedItems.map((it) => ({
      word: it.learningWord,
      meaning: it.nativeWord || it.learningWord,
      learningWord: it.learningWord,
      nativeWord: it.nativeWord || it.learningWord,
      enWord: it.enWord || it.learningWord,
      sourceLang: it.sourceLang || effectiveLearningLang || 'en',
    }));
    onClose?.();
    navigate(targetScreen, {
      customWords: deck,
      practiceSource: 'learned',
    });
  };

  const [expandedExamples, setExpandedExamples] = React.useState({});
  const [examplesMap, setExamplesMap] = React.useState({});
  const [loadingExampleKey, setLoadingExampleKey] = React.useState(null);

  const handleToggleExamples = async (exKey, wordText, meaningText) => {
    if (!isPro) {
      onClose?.();
      navigate('Pro');
      return;
    }
    const nextOpen = !expandedExamples[exKey];
    setExpandedExamples((prev) => ({ ...prev, [exKey]: nextOpen }));
    if (nextOpen && !examplesMap[exKey]) {
      setLoadingExampleKey(exKey);
      try {
        const res = await AIService.getWordExamples({
          word: wordText,
          meaning: meaningText,
          targetLang: nativeLang || 'tr',
          username: user?.username || '',
        });
        if (res?.ok && Array.isArray(res.examples) && res.examples.length > 0) {
          setExamplesMap((prev) => ({ ...prev, [exKey]: res.examples }));
        } else {
          setExamplesMap((prev) => ({
            ...prev,
            [exKey]: ['Could not fetch example sentences. Check your connection or AI key.'],
          }));
        }
      } finally {
        setLoadingExampleKey((cur) => (cur === exKey ? null : cur));
      }
    }
  };

  const handleRandomPractice = () => {
    if (learnedItems.length === 0) return;
    const useMatch = learnedItems.length >= 2 && Math.random() < 0.5;
    startPractice(useMatch ? 'WordMatch' : 'WordQuiz');
  };

  const isDesktop = useIsDesktop(); // [web] a page section (inline) or a window
  if (isDesktop) {
    return (
      <LearnedWords
        {...{ inline, onClose, isPro, isFavorite, toggleFavorite, expandedExamples, examplesMap, loadingExampleKey }}
        open={visible} words={learnedItems} total={knownWords} onPractice={startPractice} onExamples={handleToggleExamples}
        onSpeak={(item) => speakWord(item.learningWord, item.sourceLang || effectiveLearningLang || 'en')}
        onRemove={(item) => dismissLearnedWord(item.enWord || item.learningWord || item.word)}
        onStart={() => { onClose?.(); navigate('WordQuiz'); }}
      />
    );
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={[styles.sheet, { backgroundColor: theme.surfaceSolid, borderColor: theme.borderStrong }]}>
          <View style={styles.headerRow}>
            <View style={styles.titleGroup}>
              <View style={[styles.iconBadge, { backgroundColor: theme.accentSoft }]}>
                <Ionicons name="trophy-outline" size={18} color={theme.accentStrong} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.title, { color: theme.textPrimary }]}>{t('learnedWordsTitle')}</Text>
                <Text style={[styles.subtitle, { color: theme.accentStrong }]}>
                  {knownWords} {t('wordsUnit')}
                </Text>
              </View>
            </View>
            <TouchableOpacity style={[styles.closeBtn, { backgroundColor: theme.surfaceVariant }]} onPress={onClose} activeOpacity={0.75}>
              <Ionicons name="close" size={20} color={theme.textPrimary} />
            </TouchableOpacity>
          </View>

          {knownWords > learnedItems.length && learnedItems.length > 0 && (
            <View style={[styles.legacyNoteBox, { backgroundColor: theme.accentSoft, borderColor: theme.border }]}>
              <Ionicons name="information-circle-outline" size={15} color={theme.accentStrong} />
              <Text style={[styles.legacyNoteText, { color: theme.textPrimary }]}>{t('learnedLegacyCountNote')}</Text>
            </View>
          )}

          {learnedItems.length === 0 ? (
            <View style={styles.emptyWrap}>
              <Ionicons name="school-outline" size={44} color={theme.textMuted} />
              <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
                {knownWords > 0 ? t('learnedAllDismissedText') : t('learnedWordsEmpty')}
              </Text>
              <TouchableOpacity
                style={[styles.startBtn, { backgroundColor: theme.accent }]}
                onPress={() => {
                  onClose?.();
                  navigate('WordQuiz');
                }}
                activeOpacity={0.85}
              >
                <Text style={[styles.startBtnText, { color: theme.onAccent }]}>{t('learnedWordsStartBtn')}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              <View style={[styles.practiceBar, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <TouchableOpacity
                  style={[styles.practiceMainBtn, { backgroundColor: theme.accent }]}
                  onPress={handleRandomPractice}
                  activeOpacity={0.85}
                >
                  <Ionicons name="shuffle" size={17} color={theme.onAccent} />
                  <Text style={[styles.practiceMainBtnText, { color: theme.onAccent }]}>{t('practiceRandomBtn')}</Text>
                </TouchableOpacity>
                <View style={styles.practiceSubRow}>
                  <TouchableOpacity
                    style={[styles.practiceSubBtn, { backgroundColor: theme.surfaceVariant, borderColor: theme.border }]}
                    onPress={() => startPractice('WordQuiz')}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="help-circle-outline" size={15} color={theme.accentStrong} />
                    <Text style={[styles.practiceSubBtnText, { color: theme.textPrimary }]}>{t('quizShort')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.practiceSubBtn, { backgroundColor: theme.surfaceVariant, borderColor: theme.border }]}
                    onPress={() => startPractice('WordMatch')}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="git-compare-outline" size={15} color={theme.accentStrong} />
                    <Text style={[styles.practiceSubBtnText, { color: theme.textPrimary }]}>{t('matchShort')}</Text>
                  </TouchableOpacity>
                </View>
              </View>

              <FlatList
                data={learnedItems}
                keyExtractor={(item, idx) => `${item.enWord || item.word}_${idx}`}
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.listContent}
                renderItem={({ item }) => {
                  const saved = isFavorite(item.learningWord) || isFavorite(item.word);
                  const exKey = String(item.enWord || item.learningWord || item.word).toLowerCase();
                  const isExOpen = Boolean(expandedExamples[exKey]);
                  const isExLoading = loadingExampleKey === exKey;
                  const exampleList = examplesMap[exKey] || [];
                  return (
                    <View style={[styles.wordCard, { backgroundColor: theme.surface, borderColor: theme.border, flexDirection: 'column', alignItems: 'stretch' }]}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                        <View style={styles.wordInfo}>
                          <Text style={[styles.wordText, { color: theme.textPrimary }]}>{item.learningWord}</Text>
                          <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 2 }}>
                            <Text style={[styles.meaningText, { color: theme.accentStrong, marginTop: 0 }]} numberOfLines={2}>
                              {item.nativeWord || '—'}
                            </Text>
                            <TouchableOpacity
                              onPress={() => handleToggleExamples(exKey, item.learningWord, item.nativeWord)}
                              activeOpacity={0.75}
                              style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 4,
                                paddingHorizontal: 8,
                                paddingVertical: 3,
                                borderRadius: 999,
                                backgroundColor: !isPro
                                  ? theme.warningSoft
                                  : theme.infoSoft,
                                borderWidth: 1,
                                borderColor: !isPro ? theme.warning : theme.info,
                              }}
                            >
                              <Ionicons
                                name={!isPro ? 'lock-closed' : isExOpen ? 'chevron-up' : 'chatbox-ellipses-outline'}
                                size={10.5}
                                color={!isPro ? theme.warningStrong : theme.infoStrong}
                              />
                              <Text style={{ fontSize: 10.5, fontWeight: '800', color: !isPro ? theme.warningStrong : theme.infoStrong }}>
                                {t('exampleSentences')}
                              </Text>
                              {!isPro && (
                                <Text style={{ fontSize: 8.5, fontWeight: '900', color: theme.warningStrong, marginLeft: 1 }}>
                                  PRO
                                </Text>
                              )}
                            </TouchableOpacity>
                          </View>
                        </View>
                        <View style={styles.cardActions}>
                          <TouchableOpacity
                            style={[styles.actionBtn, { backgroundColor: theme.accentSoft }]}
                            onPress={() =>
                              speakWord(item.learningWord, item.sourceLang || effectiveLearningLang || 'en')
                            }
                            activeOpacity={0.75}
                          >
                            <Ionicons name="volume-high-outline" size={18} color={theme.accent} />
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={styles.actionBtn}
                            onPress={() => toggleFavorite(item)}
                            activeOpacity={0.75}
                          >
                            <Ionicons
                              name={saved ? 'bookmark' : 'bookmark-outline'}
                              size={17}
                              color={saved ? '#fbbf24' : '#94a3b8'}
                            />
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[styles.actionBtn, styles.removeActionBtn]}
                            onPress={() =>
                              dismissLearnedWord(item.enWord || item.learningWord || item.word)
                            }
                            activeOpacity={0.75}
                          >
                            <Ionicons name="trash-outline" size={16} color="#f87171" />
                          </TouchableOpacity>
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
                              <Text key={`lm_ex_${eIdx}`} style={{ fontSize: 12, color: '#cbd5e1', lineHeight: 17 }}>
                                • {ex}
                              </Text>
                            ))
                          )}
                        </View>
                      )}
                    </View>
                  );
                }}
              />
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.78)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#0b1222',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 24,
    maxHeight: '86%',
    minHeight: '52%',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  titleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  iconBadge: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: '#ffffff',
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '600',
    color: '#34d399',
    marginTop: 1,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(148, 163, 184, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  legacyNoteBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(56, 189, 248, 0.1)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.25)',
    marginBottom: 12,
  },
  legacyNoteText: {
    fontSize: 11.5,
    color: '#bae6fd',
    flex: 1,
    lineHeight: 16,
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 34,
    paddingHorizontal: 16,
    gap: 12,
  },
  emptyText: {
    fontSize: 13.5,
    color: '#94a3b8',
    textAlign: 'center',
    lineHeight: 20,
  },
  startBtn: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 14,
    marginTop: 4,
  },
  startBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#ffffff',
  },
  practiceBar: {
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.22)',
    gap: 8,
    marginBottom: 14,
  },
  practiceMainBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
    borderRadius: 12,
  },
  practiceMainBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#050811',
  },
  practiceSubRow: {
    flexDirection: 'row',
    gap: 8,
  },
  practiceSubBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: 'rgba(30, 41, 59, 0.8)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.2)',
  },
  practiceSubBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#e2e8f0',
  },
  listContent: {
    gap: 8,
    paddingBottom: 16,
  },
  wordCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(19, 28, 46, 0.88)',
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.16)',
    gap: 10,
  },
  wordInfo: {
    flex: 1,
  },
  wordText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#ffffff',
  },
  meaningText: {
    fontSize: 12.5,
    color: '#38bdf8',
    marginTop: 2,
    fontWeight: '500',
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  actionBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeActionBtn: {
    backgroundColor: 'rgba(248, 113, 113, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.28)',
  },
});
