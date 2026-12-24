// src/components/WordLookupModal.js - Compact Pop-Up Dictionary & One-Tap Vocabulary Saver
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { useNav } from '../context/NavigationContext';
import { useIsDesktop } from '../hooks/useWebLayout';
import { LookupDialog } from '../web/dialogs';
import AIService from '../services/aiService';
import FsrsService from '../services/fsrsService';
import Storage from '../services/storage';
import { speakWord, detectSpeechLanguage } from '../services/speech';

const FREE_DAILY_SAVE_LIMIT = 5;
const DAILY_SAVE_STORAGE_KEY = 'lingua_daily_word_saves_v1';

function getTodayDateKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function WordLookupModal({
  visible,
  word,
  contextSentence = '',
  fallbackMeaning = '',
  saveOnlyMode = false,
  useInline = false,
  apiKey = '',
  onClose,
}) {
  const { user, isPro, isSavedWord, toggleSavedWord } = useAuth();
  const { nativeLang, learningLang, t } = useLanguage();
  const { getPageTheme } = useTheme();
  const { currentScreen, navigate } = useNav();
  const theme = getPageTheme(currentScreen);

  const [loading, setLoading] = useState(false);
  const [savingSilent, setSavingSilent] = useState(false);
  const [result, setResult] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [dailyUsed, setDailyUsed] = useState(0);

  const remainingSaves = Math.max(0, FREE_DAILY_SAVE_LIMIT - dailyUsed);

  useEffect(() => {
    if (!visible || isPro) return;
    let active = true;
    const today = getTodayDateKey();
    Storage.get(DAILY_SAVE_STORAGE_KEY, null)
      .then((rec) => {
        if (!active) return;
        setDailyUsed(rec && rec.date === today ? Number(rec.count || 0) : 0);
      })
      .catch(() => {
        if (active) setDailyUsed(0);
      });
    return () => {
      active = false;
    };
  }, [visible, isPro]);

  const cleanWord = String(word || '').trim();
  const saved = cleanWord ? isSavedWord(cleanWord) : false;
  const preferredLearnLang = nativeLang === 'en' ? 'tr' : 'en';
  const detectedLangFallback = detectSpeechLanguage(
    contextSentence || cleanWord,
    learningLang === nativeLang ? preferredLearnLang : learningLang || preferredLearnLang
  );

  useEffect(() => {
    if (!visible || !cleanWord) return undefined;
    if (saveOnlyMode) {
      setLoading(false);
      setResult(null);
      setErrorMsg('');
      return undefined;
    }
    let active = true;
    setLoading(true);
    setResult(null);
    setErrorMsg('');

    AIService.lookupWord({
      word: cleanWord,
      contextSentence,
      targetLang: nativeLang || 'tr',
      learningLang: preferredLearnLang,
      apiKey,
    })
      .then((res) => {
        if (!active) return;
        if (res?.ok) {
          setResult(res);
        } else if (fallbackMeaning) {
          setResult({
            ok: true,
            word: cleanWord,
            meaning: fallbackMeaning,
            partOfSpeech: '',
            note: '',
            sourceLang: detectedLangFallback,
          });
        } else {
          setErrorMsg(res?.error || t('lookupNotFound'));
        }
      })
      .catch(() => {
        if (!active) return;
        if (fallbackMeaning) {
          setResult({
            ok: true,
            word: cleanWord,
            meaning: fallbackMeaning,
            partOfSpeech: '',
            note: '',
            sourceLang: detectedLangFallback,
          });
        } else {
          setErrorMsg(t('lookupNotFound'));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [visible, cleanWord, nativeLang, fallbackMeaning, saveOnlyMode]);

  const detectedLang =
    result?.sourceLang ||
    detectSpeechLanguage(contextSentence || cleanWord, learningLang === nativeLang ? preferredLearnLang : learningLang || preferredLearnLang);

  const handleToggleSave = async () => {
    if (!cleanWord || savingSilent) return;
    if (!saved && !isPro && remainingSaves <= 0) {
      if (onClose) onClose();
      navigate('Pro');
      return;
    }
    let meaningText = result?.meaning || fallbackMeaning || '';
    let savedExamples = Array.isArray(result?.examples)
      ? result.examples.map((ex) => (ex?.en ? (ex.tr ? `${ex.en} (${ex.tr})` : ex.en) : '')).filter(Boolean)
      : [];
    if (!saved && !meaningText) {
      setSavingSilent(true);
      try {
        const silentRes = await AIService.lookupWord({
          word: cleanWord,
          contextSentence,
          targetLang: nativeLang || 'tr',
          learningLang: preferredLearnLang,
          apiKey,
        });
        if (silentRes?.ok && silentRes.meaning) {
          meaningText = silentRes.meaning;
          if (!saveOnlyMode) setResult(silentRes);
          if (Array.isArray(silentRes.examples)) {
            savedExamples = silentRes.examples
              .map((ex) => (ex?.en ? (ex.tr ? `${ex.en} (${ex.tr})` : ex.en) : ''))
              .filter(Boolean);
          }
        }
      } catch (_) {
      } finally {
        setSavingSilent(false);
      }
    }
    const saveLang = result?.sourceLang || (nativeLang === 'en' ? 'tr' : detectedLang);
    await toggleSavedWord({
      word: cleanWord,
      meaning: meaningText || (nativeLang === 'tr' ? 'Kaydedilen ifade' : 'Saved phrase'),
      learningWord: cleanWord,
      nativeWord: meaningText || (nativeLang === 'tr' ? 'Kaydedilen ifade' : 'Saved phrase'),
      enWord: saveLang === 'tr' ? (meaningText || cleanWord) : cleanWord,
      examples: savedExamples,
      sourceLang: saveLang,
    });
    if (!saved && !isPro) {
      const today = getTodayDateKey();
      const nextCount = dailyUsed + 1;
      setDailyUsed(nextCount);
      Storage.set(DAILY_SAVE_STORAGE_KEY, { date: today, count: nextCount }).catch(() => {});
    }
    FsrsService.enqueueCard(user?.username, {
      term: cleanWord,
      meaning: meaningText || (nativeLang === 'tr' ? 'Kaydedilen ifade' : 'Saved phrase'),
      example: savedExamples[0] || contextSentence || '',
      source: 'neon',
    }).catch(() => {});
  };

  const isDesktop = useIsDesktop(); // [web]
  if (isDesktop) {
    return (
      <LookupDialog
        {...{ open: visible, onClose, word: cleanWord, result, loading, errorMsg, saveOnlyMode, saved, isPro, remainingSaves, saving: savingSilent, onSave: handleToggleSave }}
        limit={FREE_DAILY_SAVE_LIMIT} onSpeak={() => speakWord(cleanWord, detectedLang)}
      />
    );
  }

  const content = (
    <View style={[styles.overlay, theme.isLight && { backgroundColor: 'rgba(15, 23, 42, 0.45)' }]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
      <View style={[styles.card, theme.isLight && { backgroundColor: theme.modalSurface, borderColor: theme.borderStrong }]}>
              <View style={styles.headerRow}>
                <View style={styles.wordTitleWrap}>
                  <Text style={[styles.wordTitle, { color: theme.textPrimary }]}>{cleanWord}</Text>
                  {!saveOnlyMode && !!result?.partOfSpeech && (
                    <View style={[styles.posPill, theme.isLight && { backgroundColor: theme.surfaceTint2, borderColor: theme.borderTint }]}>
                      <Text style={[styles.posPillText, { color: theme.accentStrong }]}>{result.partOfSpeech}</Text>
                    </View>
                  )}
                </View>

                <View style={styles.headerActions}>
                  <TouchableOpacity
                    style={[styles.iconBtn, theme.isLight && { backgroundColor: theme.surfaceTint2 }]}
                    onPress={() => speakWord(cleanWord, detectedLang)}
                    activeOpacity={0.75}
                  >
                    <Ionicons name="volume-high" size={18} color={theme.isLight ? theme.accentStrong : '#38bdf8'} />
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.iconBtn, theme.isLight && { backgroundColor: theme.surfaceTint2 }]}
                    onPress={onClose}
                    activeOpacity={0.75}
                  >
                    <Ionicons name="close" size={18} color={theme.textSecondary} />
                  </TouchableOpacity>
                </View>
              </View>

              <View style={[styles.bodyBox, theme.isLight && { backgroundColor: theme.surfaceTint1, borderColor: theme.borderTint }]}>
                {saveOnlyMode ? (
                  <View style={styles.loadingRow}>
                    <Ionicons name="shield-checkmark-outline" size={18} color={theme.isLight ? theme.warningStrong : '#fbbf24'} />
                    <Text style={[styles.noteText, { marginTop: 0, flex: 1, color: theme.textSecondary }]}>
                      {t('quizSaveOnlyNote')}
                    </Text>
                  </View>
                ) : loading ? (
                  <View style={styles.loadingRow}>
                    <ActivityIndicator size="small" color={theme.accentStrong} />
                    <Text style={[styles.loadingText, { color: theme.textSecondary }]}>{t('lookupLoading')}</Text>
                  </View>
                ) : result?.meaning ? (
                  <>
                    <Text style={[styles.meaningText, { color: theme.isLight ? theme.successStrong : '#34d399' }]}>{result.meaning}</Text>
                    {!!result.note && <Text style={[styles.noteText, { color: theme.textSecondary }]}>{result.note}</Text>}
                    {Array.isArray(result.examples) && result.examples.length > 0 && (
                      <View style={{ marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: theme.borderTint || 'rgba(148,163,184,0.2)', gap: 5 }}>
                        <Text style={{ fontSize: 10.5, fontWeight: '800', color: theme.accentStrong, textTransform: 'uppercase', letterSpacing: 0.4 }}>
                          {nativeLang === 'tr' ? 'Örnek Kullanımlar' : 'Usage Examples'}
                        </Text>
                        {result.examples.map((ex, i) => (
                          <View key={`lex_${i}`} style={{ gap: 1 }}>
                            <Text style={{ fontSize: 12, fontWeight: '600', color: theme.textPrimary, lineHeight: 17 }}>
                              • {ex.en}
                            </Text>
                            {!!ex.tr && (
                              <Text style={{ fontSize: 11, color: theme.textSecondary, paddingLeft: 9 }}>
                                {ex.tr}
                              </Text>
                            )}
                          </View>
                        ))}
                      </View>
                    )}
                  </>
                ) : (
                  <Text style={[styles.errorText, { color: theme.textSecondary }]}>{errorMsg || t('lookupNotFound')}</Text>
                )}
              </View>

              <TouchableOpacity
                style={[
                  styles.saveBtn,
                  { backgroundColor: theme.accent },
                  saved && (theme.isLight ? { backgroundColor: theme.successSoft, borderWidth: 1, borderColor: theme.success } : styles.saveBtnActive),
                ]}
                onPress={handleToggleSave}
                disabled={savingSilent}
                activeOpacity={0.85}
              >
                {savingSilent ? (
                  <ActivityIndicator size="small" color={theme.onAccent} />
                ) : (
                  <Ionicons
                    name={saved ? 'bookmark' : 'bookmark-outline'}
                    size={17}
                    color={saved ? (theme.isLight ? theme.successStrong : '#051910') : theme.onAccent}
                  />
                )}
                <Text
                  style={[
                    styles.saveBtnText,
                    { color: saved ? (theme.isLight ? theme.successStrong : '#051910') : theme.onAccent },
                  ]}
                >
                  {saved
                    ? t('lookupSavedBtn')
                    : !isPro && remainingSaves <= 0
                    ? nativeLang === 'tr'
                      ? 'Günlük hak doldu, Pro’ya bak'
                      : 'Daily limit reached, see Pro'
                    : t('lookupSaveBtn')}
                </Text>
              </TouchableOpacity>

              {!isPro && (
                <View style={styles.quotaRow}>
                  <Text style={[styles.quotaText, { color: theme.textSecondary }]}>
                    {nativeLang === 'tr'
                      ? `Günlük kaydetme hakkı: ${remainingSaves}/${FREE_DAILY_SAVE_LIMIT}`
                      : `Daily saves left: ${remainingSaves}/${FREE_DAILY_SAVE_LIMIT}`}
                  </Text>
                  <TouchableOpacity
                    style={[
                      styles.quotaProPill,
                      theme.isLight
                        ? { backgroundColor: 'rgba(139, 92, 246, 0.12)', borderColor: 'rgba(139, 92, 246, 0.35)' }
                        : { backgroundColor: 'rgba(167, 139, 250, 0.14)', borderColor: 'rgba(167, 139, 250, 0.38)' },
                    ]}
                    onPress={() => {
                      if (onClose) onClose();
                      navigate('Pro');
                    }}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.quotaProText, { color: theme.isLight ? '#6d28d9' : '#c4b5fd' }]}>
                      ∞ PRO
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
      </View>
    </View>
  );

  if (useInline) {
    if (!visible) return null;
    return <View style={[StyleSheet.absoluteFillObject, { zIndex: 9999 }]}>{content}</View>;
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {content}
    </Modal>
  );
}

const styles = StyleSheet.create({
  quotaRow: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  quotaText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  quotaProPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  quotaProText: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#0f172a',
    borderRadius: 22,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.35)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.45,
    shadowRadius: 24,
    elevation: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  wordTitleWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  wordTitle: {
    fontSize: 21,
    fontWeight: '800',
    color: '#ffffff',
  },
  posPill: {
    backgroundColor: 'rgba(56, 189, 248, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.35)',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  posPillText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#7dd3fc',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bodyBox: {
    marginTop: 12,
    marginBottom: 16,
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(30, 41, 59, 0.65)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.14)',
    minHeight: 56,
    justifyContent: 'center',
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
    color: '#94a3b8',
  },
  meaningText: {
    fontSize: 17,
    fontWeight: '700',
    color: '#34d399',
  },
  noteText: {
    fontSize: 12.5,
    color: '#cbd5e1',
    marginTop: 6,
    lineHeight: 18,
  },
  errorText: {
    fontSize: 12.5,
    color: '#94a3b8',
    fontStyle: 'italic',
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#2563eb',
    borderRadius: 14,
    paddingVertical: 12,
  },
  saveBtnActive: {
    backgroundColor: '#34d399',
  },
  saveBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#ffffff',
  },
  saveBtnTextActive: {
    color: '#051910',
  },
});
