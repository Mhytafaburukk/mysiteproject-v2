// src/screens/DailyReviewScreen.js - FSRS Spaced Repetition Daily Review Flashcard Screen
import React, { useEffect, useState, useCallback } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useNav } from '../context/NavigationContext';
import { useIsDesktop } from '../hooks/useWebLayout';
import ReviewPage from '../web/pages/ReviewPage';
import Header from '../components/Header';
import FsrsService from '../services/fsrsService';
import { speakWord } from '../services/speech';

const SOURCE_LABELS = {
  neon: { label: 'Neon Kayıt', icon: 'sparkles', color: '#38bdf8' },
  favorite: { label: 'Favori', icon: 'star', color: '#fbbf24' },
  drill_wrong: { label: 'Drill Hatası', icon: 'refresh-circle', color: '#fb7185' },
};

export default function DailyReviewScreen() {
  const { user, recordStreakActivity } = useAuth();
  const { getPageTheme } = useTheme();
  const theme = getPageTheme('WordList');
  const { navigate, goBack } = useNav();
  const isDesktop = useIsDesktop();

  const [loading, setLoading] = useState(true);
  const [dueCards, setDueCards] = useState([]);
  const [totalCards, setTotalCards] = useState(0);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    try {
      const summary = await FsrsService.getDeckSummary(user?.username, { syncCloud: true });
      setDueCards(summary.dueCards || []);
      setTotalCards(summary.totalCards || 0);
      setShowAnswer(false);
    } finally {
      setLoading(false);
    }
  }, [user?.username]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  const currentCard = dueCards[0] || null;
  const intervals = currentCard ? FsrsService.previewIntervals(currentCard) : null;

  const handleRate = async (ratingKey) => {
    if (!currentCard || busy) return;
    setBusy(true);
    try {
      await FsrsService.reviewCard(user?.username, currentCard.id, ratingKey);
      const nextCount = reviewedCount + 1;
      setReviewedCount(nextCount);
      if (nextCount >= 3 && recordStreakActivity) {
        recordStreakActivity('daily_review');
      }
      setShowAnswer(false);
      // If user pressed Again, keep it at the end of today's session; otherwise remove from due list
      if (ratingKey === 'again') {
        setDueCards((prev) => [...prev.slice(1), prev[0]]);
      } else {
        setDueCards((prev) => prev.slice(1));
      }
    } finally {
      setBusy(false);
    }
  };

  const sourceMeta = currentCard
    ? SOURCE_LABELS[currentCard.source] || SOURCE_LABELS.neon
    : SOURCE_LABELS.neon;

  if (isDesktop) {
    return (
      <ReviewPage
        loading={loading} card={currentCard} left={dueCards.length} total={totalCards} reviewed={reviewedCount}
        open={showAnswer} onOpen={() => setShowAnswer(true)} intervals={intervals} busy={busy} onRate={handleRate}
      />
    );
  }

  return (
    <LinearGradient colors={theme.bg} style={styles.container}>
      <Header
        title="Günlük Tekrar"
        subtitle={
          dueCards.length > 0
            ? `Bugün ${dueCards.length} kartın var`
            : `Toplam ${totalCards} kayıtlı kart`
        }
        gradientColors={theme.header}
        accentColor={theme.accent}
      />

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={theme.accent} />
          <Text style={[styles.helperText, { color: theme.textSecondary }]}>
            FSRS tekrar kuyruğu hazırlanıyor...
          </Text>
        </View>
      ) : !currentCard ? (
        <ScrollView contentContainerStyle={styles.emptyWrap}>
          <View
            style={[
              styles.doneCard,
              {
                backgroundColor: theme.surfaceTint1,
                borderColor: theme.borderTint || theme.border,
              },
            ]}
          >
            <View style={[styles.doneIcon, { backgroundColor: theme.accentSoft }]}>
              <Ionicons name="checkmark-done-circle" size={44} color={theme.accentStrong} />
            </View>
            <Text style={[styles.doneTitle, { color: theme.textPrimary }]}>
              {reviewedCount > 0
                ? 'Harika! Bugünkü tekrarını tamamladın'
                : totalCards > 0
                ? 'Bugün için bekleyen kartın yok'
                : 'Henüz tekrar kartın yok'}
            </Text>
            <Text style={[styles.doneSub, { color: theme.textSecondary }]}>
              {reviewedCount > 0
                ? `Bugün ${reviewedCount} kartı FSRS algoritmasıyla planladın. Yarın sırası gelen kartlar için bildirim göndereceğiz.`
                : 'Sohbetlerde neon ile kaydettiğin kelimeler, favorilerin ve Daily Drill yanlışların otomatik olarak bu Günlük Tekrar kuyruğuna eklenir.'}
            </Text>

            <View style={styles.doneActions}>
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: theme.accent }]}
                onPress={() => navigate('VideoCall')}
                activeOpacity={0.85}
              >
                <Ionicons name="mic-outline" size={18} color={theme.onAccent} />
                <Text style={[styles.primaryBtnText, { color: theme.onAccent }]}>
                  Sesli Pratik Yap
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.secondaryBtn,
                  {
                    backgroundColor: theme.surfaceTint2,
                    borderColor: theme.borderTint || theme.border,
                  },
                ]}
                onPress={() => goBack()}
                activeOpacity={0.85}
              >
                <Text style={[styles.secondaryBtnText, { color: theme.textPrimary }]}>
                  Ana Sayfaya Dön
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {/* Progress Pill */}
          <View style={styles.progressRow}>
            <Text style={[styles.progressText, { color: theme.textSecondary }]}>
              Kalan: <Text style={{ color: theme.textPrimary, fontWeight: '800' }}>{dueCards.length}</Text> kart
            </Text>
            <Text style={[styles.progressText, { color: theme.textSecondary }]}>
              Tamamlanan: <Text style={{ color: theme.accentStrong, fontWeight: '800' }}>{reviewedCount}</Text>
            </Text>
          </View>

          {/* Flashcard */}
          <View
            style={[
              styles.flashcard,
              {
                backgroundColor: theme.surfaceTint1,
                borderColor: theme.borderTint || theme.border,
              },
            ]}
          >
            <View style={styles.cardTopRow}>
              <View style={[styles.sourceBadge, { borderColor: sourceMeta.color }]}>
                <Ionicons name={sourceMeta.icon} size={13} color={sourceMeta.color} />
                <Text style={[styles.sourceText, { color: sourceMeta.color }]}>
                  {sourceMeta.label}
                </Text>
              </View>

              <TouchableOpacity
                style={[styles.audioBtn, { backgroundColor: theme.accentSoft }]}
                onPress={() => speakWord(currentCard.term, 'en')}
                activeOpacity={0.75}
              >
                <Ionicons name="volume-high" size={18} color={theme.accentStrong} />
              </TouchableOpacity>
            </View>

            <Text style={[styles.termText, { color: theme.textPrimary }]}>
              {currentCard.term}
            </Text>

            {showAnswer ? (
              <View style={[styles.answerSection, { borderTopColor: theme.borderTint || theme.border }]}>
                <Text style={[styles.meaningLabel, { color: theme.textSecondary }]}>ANLAMI</Text>
                <Text style={[styles.meaningText, { color: theme.accentStrong }]}>
                  {currentCard.meaning || 'Anlam kaydedilmemiş — bağlamdan hatırla'}
                </Text>
                {!!currentCard.example && (
                  <View
                    style={[
                      styles.exampleBox,
                      {
                        backgroundColor: theme.surfaceTint2,
                        borderColor: theme.borderTint || theme.border,
                      },
                    ]}
                  >
                    <Text style={[styles.exampleText, { color: theme.textPrimary }]}>
                      “{currentCard.example}”
                    </Text>
                  </View>
                )}
              </View>
            ) : (
              <TouchableOpacity
                style={[styles.revealBtn, { backgroundColor: theme.accent }]}
                onPress={() => setShowAnswer(true)}
                activeOpacity={0.85}
              >
                <Ionicons name="eye-outline" size={18} color={theme.onAccent} />
                <Text style={[styles.revealBtnText, { color: theme.onAccent }]}>
                  Anlamı Göster
                </Text>
              </TouchableOpacity>
            )}
          </View>

          {/* 4 FSRS Rating Buttons */}
          {showAnswer && intervals && (
            <View style={styles.ratingSection}>
              <Text style={[styles.ratingPrompt, { color: theme.textSecondary }]}>
                Ne kadar kolay hatırladın?
              </Text>
              <View style={styles.ratingRow}>
                {[
                  { key: 'again', label: 'Tekrar', color: '#f43f5e', hint: intervals.again },
                  { key: 'hard', label: 'Zor', color: '#f59e0b', hint: intervals.hard },
                  { key: 'good', label: 'İyi', color: '#10b981', hint: intervals.good },
                  { key: 'easy', label: 'Kolay', color: '#38bdf8', hint: intervals.easy },
                ].map((opt) => (
                  <TouchableOpacity
                    key={opt.key}
                    style={[
                      styles.rateBtn,
                      {
                        backgroundColor: theme.surfaceTint2,
                        borderColor: opt.color,
                      },
                    ]}
                    onPress={() => handleRate(opt.key)}
                    disabled={busy}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.rateLabel, { color: opt.color }]}>{opt.label}</Text>
                    <Text style={[styles.rateHint, { color: theme.textSecondary }]}>{opt.hint}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}
        </ScrollView>
      )}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centerBox: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
  helperText: { fontSize: 13, fontWeight: '600' },
  content: { padding: 18, paddingBottom: 42 },
  emptyWrap: { flexGrow: 1, justifyContent: 'center', padding: 20 },
  progressRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 14,
    paddingHorizontal: 4,
  },
  progressText: { fontSize: 13, fontWeight: '600' },
  flashcard: {
    borderRadius: 24,
    padding: 22,
    borderWidth: 1,
    minHeight: 260,
    justifyContent: 'space-between',
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sourceBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  sourceText: { fontSize: 11, fontWeight: '800' },
  audioBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  termText: {
    fontSize: 28,
    fontWeight: '900',
    textAlign: 'center',
    marginVertical: 28,
  },
  revealBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 14,
  },
  revealBtnText: { fontSize: 15, fontWeight: '800' },
  answerSection: {
    borderTopWidth: 1,
    paddingTop: 16,
    gap: 8,
  },
  meaningLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  meaningText: { fontSize: 20, fontWeight: '800' },
  exampleBox: {
    marginTop: 6,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  exampleText: { fontSize: 13.5, lineHeight: 20, fontStyle: 'italic' },
  ratingSection: { marginTop: 18, gap: 10 },
  ratingPrompt: { fontSize: 13, fontWeight: '700', textAlign: 'center' },
  ratingRow: { flexDirection: 'row', gap: 8 },
  rateBtn: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 4,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    gap: 3,
  },
  rateLabel: { fontSize: 13, fontWeight: '800' },
  rateHint: { fontSize: 11, fontWeight: '600' },
  doneCard: {
    borderRadius: 24,
    padding: 24,
    borderWidth: 1,
    alignItems: 'center',
    gap: 12,
  },
  doneIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneTitle: { fontSize: 20, fontWeight: '900', textAlign: 'center' },
  doneSub: { fontSize: 13.5, lineHeight: 20, textAlign: 'center' },
  doneActions: { width: '100%', gap: 10, marginTop: 8 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 14,
  },
  primaryBtnText: { fontSize: 14.5, fontWeight: '800' },
  secondaryBtn: {
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
  },
  secondaryBtnText: { fontSize: 14, fontWeight: '700' },
});
