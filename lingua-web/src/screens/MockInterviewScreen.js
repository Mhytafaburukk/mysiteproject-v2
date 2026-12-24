// src/screens/MockInterviewScreen.js - Technical SWE / ML Mock Interview Simulator
import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  ActivityIndicator,
  FlatList,
  Modal
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import Header from '../components/Header';
import LinguaMascot from '../components/LinguaMascot';
import TappableText from '../components/TappableText';
import WordLookupModal from '../components/WordLookupModal';
import { speakWord } from '../services/speech';
import { INTERVIEW_MODES } from '../data/mockInterviews';
import Api from '../services/api';
import AIService from '../services/aiService';
import PracticeAccessModal from '../components/PracticeAccessModal';
import { useNav } from '../context/NavigationContext';
import { useLanguage } from '../context/LanguageContext';
import { useIsDesktop } from '../hooks/useWebLayout';
import { AiRetry, SupportNote } from '../components/AiRetry';
import { retryLabel, supportLink, supportText } from '../services/aiNotes';
import useSupport from '../hooks/useSupport';
import InterviewPage from '../web/pages/InterviewPage';

export default function MockInterviewScreen() {
  const { user, isPro, consumePracticeTrial, syncPracticeTrialFromPayload } = useAuth();
  const { screenParams, navigate } = useNav();
  const { t, nativeLang, effectiveUiLang } = useLanguage();
  const isDesktop = useIsDesktop(); // [web]
  const [error, setError] = useState('');
  const [failed, setFailed] = useState(''); // [web] 'answer' | 'debrief' that can be tried again
  const [accessOpen, setAccessOpen] = useState(false);
  const support = useSupport(); // [web]
  const [translations, setTranslations] = useState({}); // message id -> { open, busy, text, error }
  const { getPageTheme } = useTheme();
  const theme = getPageTheme('MockInterview');
  const [selectedMode, setSelectedMode] = useState(null);
  const [sessionActive, setSessionActive] = useState(false);
  const [conversation, setConversation] = useState([]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [debriefModalVisible, setDebriefModalVisible] = useState(false);
  const [debriefData, setDebriefData] = useState(null);
  const [lookupState, setLookupState] = useState({ visible: false, word: '', context: '' });

  const flatListRef = useRef();

  const handleStartSession = (mode) => {
    setSelectedMode(mode);
    setSessionActive(true);
    support.reset();
    setConversation([
      {
        id: 1,
        sender: 'interviewer',
        content: mode.initialMessage
      }
    ]);
  };

  // [web] /mulakat/<topic> opens that interview directly.
  useEffect(() => {
    const mode = INTERVIEW_MODES.find((m) => m.id === screenParams?.mode);
    if (mode) handleStartSession(mode);
  }, []);

  // [web] No answer from the AI service: say so instead of showing a prepared text.
  const accept = async (res) => {
    if (res?.reply) {
      if (!isPro && !res.needsSupport && res.practiceTrial) consumePracticeTrial?.(res.practiceTrial).catch(() => {});
      return true;
    }
    if (support.careful() && res) res = { ...res, quotaExceeded: false };
    if (res?.practiceTrial) syncPracticeTrialFromPayload?.(res.practiceTrial).catch(() => {});
    if (res?.quotaExceeded) { setAccessOpen(true); setFailed(''); }
    setError(res?.quotaExceeded ? t('trialExhaustedSub') : effectiveUiLang === 'tr' ? 'Yanıt alınamadı. Mesaj hakkın düşmedi.' : 'No answer came back. This did not use up a message.');
    return false;
  };

  const handleTranslate = async (message) => {
    if (!isPro) { navigate('Pro'); return; }
    const now = translations[message.key];
    setTranslations((p) => ({ ...p, [message.key]: { ...now, open: !now?.open, busy: !now?.open && !now?.text } }));
    if (now?.open || now?.text) return;
    const res = await AIService.translateText({ text: message.text, targetLang: nativeLang || 'tr' }).catch(() => null);
    setTranslations((p) => ({ ...p, [message.key]: { open: true, busy: false, text: res?.translation, error: res?.error } }));
  };

  const handleSendMessage = async () => {
    const text = inputText.trim();
    if (!text || loading) return;
    setError('');
    const care = support.before(text);

    setInputText('');
    const userMsg = {
      id: Date.now(),
      sender: 'user',
      content: text
    };

    const nextHistory = [...conversation, userMsg];
    setConversation(nextHistory);
    setLoading(true);

    try {
      const historyPayload = nextHistory.map(m => ({
        role: m.sender === 'user' ? 'user' : 'assistant',
        content: m.content
      }));

      const res = await Api.interviewChat({
        mode: selectedMode.fullName,
        message: text,
        history: historyPayload,
        isPro,
        care,
      });
      support.after(res);

      setFailed('answer');
      if (!(await accept(res))) {
        setConversation(conversation);
        setInputText(text);
      } else {
        setConversation(prev => [
          ...prev,
          {
            id: Date.now() + 1,
            sender: 'interviewer',
            content: res.reply
          }
        ]);
      }
    } catch (e) {
      console.warn('Interview chat error:', e);
    } finally {
      setLoading(false);
    }
  };

  const handleEndAndDebrief = async () => {
    setError('');
    setLoading(true);
    try {
      const historyPayload = conversation.map(m => ({
        role: m.sender === 'user' ? 'user' : 'assistant',
        content: m.content
      }));

      const res = await Api.interviewChat({
        mode: selectedMode?.fullName,
        message: 'End session and generate full evaluation score debrief.',
        history: historyPayload,
        isDebrief: true,
        isPro,
      });
      setFailed('debrief');
      if (!(await accept(res))) return;

      setDebriefData(res.reply);
      setDebriefModalVisible(true);
    } catch (e) {
      console.warn('Debrief error:', e);
    } finally {
      setLoading(false);
    }
  };

  const retry = () => (failed === 'debrief' ? handleEndAndDebrief() : handleSendMessage());

  const accessWindow = (
    <PracticeAccessModal
      visible={accessOpen} exhausted theme={theme} t={t} title="AI" onClose={() => setAccessOpen(false)} onUpgradePro={() => navigate('Pro')}
      onVerified={() => setError('')}
    />
  );
  const lookupWindow = (
    <WordLookupModal
      visible={lookupState.visible}
      word={lookupState.word}
      contextSentence={lookupState.context}
      onClose={() => setLookupState({ visible: false, word: '', context: '' })}
    />
  );

  if (isDesktop) {
    return (
      <>
        <InterviewPage
          mode={sessionActive ? selectedMode : null} busy={loading} error={error} onRetry={failed && retry} isPro={isPro} support={support.shown && supportText(effectiveUiLang)} serious={support.serious} debrief={debriefModalVisible ? debriefData : null}
          messages={conversation.map((m) => ({ key: String(m.id), mine: m.sender === 'user', text: m.content, open: translations[m.id]?.open, translating: translations[m.id]?.busy, translation: translations[m.id]?.text, error: translations[m.id]?.error }))}
          text={inputText} onText={setInputText} onSend={handleSendMessage} onFinish={handleEndAndDebrief} onTranslate={handleTranslate} onKey={() => setAccessOpen(true)}
          onWord={(word, context) => setLookupState({ visible: true, word, context })}
          onStart={(mode) => navigate('MockInterview', { mode: mode.id })} onQuit={() => navigate('MockInterview')}
        />
        {accessWindow}
        {lookupWindow}
      </>
    );
  }

  return (
    <View style={styles.container}>
      <Header
        title="Mock Interviewer"
        subtitle={
          sessionActive
            ? `${selectedMode?.title} • Tur: ${conversation.length}`
            : 'Teknik SWE & ML Mülakat Simülasyonu'
        }
        rightElement={
          sessionActive && !support.shown ? (
            <TouchableOpacity style={styles.endBtn} onPress={handleEndAndDebrief}>
              <Text style={styles.endBtnText}>Bitir & Değerlendir</Text>
            </TouchableOpacity>
          ) : null
        }
      />

      {!sessionActive ? (
        /* Mode Selection Screen */
        <ScrollView contentContainerStyle={styles.modeSelectionContent}>
          <View style={styles.heroBox}>
            <LinearGradient
              colors={['#065f46', '#064e3b']}
              style={styles.heroGradient}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                <Ionicons name="briefcase-outline" size={13} color="#34d399" />
                <Text style={[styles.heroBadge, { marginBottom: 0 }]}>Remote ML / SWE Pozisyonu</Text>
              </View>
              <Text style={styles.heroTitle}>AI Teknik Mülakat Koçu</Text>
              <Text style={styles.heroDesc}>
                Gerçek Silicon Valley mülakat soruları, mimari tasarım, kod sorgulama ve İngilizce akıcılık analizi.
              </Text>
            </LinearGradient>
          </View>

          <Text style={styles.sectionHeader}>Mülakat Formatı Seçin:</Text>

          <View style={styles.modesList}>
            {INTERVIEW_MODES.map(mode => (
              <TouchableOpacity
                key={mode.id}
                style={[styles.modeCard, { borderLeftColor: mode.color }]}
                onPress={() => handleStartSession(mode)}
                activeOpacity={0.8}
              >
                <View style={styles.modeCardHeader}>
                  <View style={[styles.modeBadge, { backgroundColor: mode.color + '25' }]}>
                    <Text style={[styles.modeBadgeText, { color: mode.color }]}>
                      {mode.badge}
                    </Text>
                  </View>
                  <Ionicons name="arrow-forward" size={18} color="#94a3b8" />
                </View>

                <Text style={styles.modeTitle}>{mode.title}</Text>
                <Text style={styles.modeDesc}>{mode.description}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </ScrollView>
      ) : (
        /* Active Interview Chat */
        <View style={{ flex: 1 }}>
          <FlatList
            ref={flatListRef}
            data={conversation}
            keyExtractor={(item, index) => `${item.id}_${index}`}
            renderItem={({ item }) => {
              const isCandidate = item.sender === 'user';
              return (
                <View
                  style={[
                    styles.chatRow,
                    isCandidate ? styles.chatRowCandidate : styles.chatRowInterviewer
                  ]}
                >
                  <View
                    style={[
                      styles.chatBubble,
                      isCandidate
                        ? [styles.chatBubbleCandidate, { backgroundColor: theme.accent }]
                        : [styles.chatBubbleInterviewer, { backgroundColor: theme.surfaceTint1, borderColor: theme.borderTint || theme.border, borderWidth: 1 }],
                    ]}
                  >
                    <Text style={[styles.senderLabel, { color: isCandidate ? theme.onAccent : theme.accentStrong, opacity: isCandidate ? 0.85 : 1 }]}>
                      {isCandidate ? 'Aday (Sen)' : 'Teknik Mülakatçı (Lead)'}
                    </Text>
                    <TappableText
                      text={item.content}
                      baseStyle={[
                        styles.chatText,
                        { color: isCandidate ? theme.onAccent : theme.textPrimary },
                      ]}
                      neonColor={isCandidate ? '#ffffff' : (theme.accentStrong || '#38bdf8')}
                      onWordPress={(word, ctx) => setLookupState({ visible: true, word, context: ctx })}
                    />

                    {!isCandidate && (
                      <TouchableOpacity
                        style={[styles.speakQuestionBtn, { backgroundColor: theme.surfaceTint2 }]}
                        onPress={() => speakWord(item.content, 'en')}
                      >
                        <Ionicons name="volume-high" size={16} color={theme.accentStrong} />
                        <Text style={[styles.speakQuestionText, { color: theme.accentStrong }]}>Dinle</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              );
            }}
            contentContainerStyle={styles.conversationList}
            onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
          />

          {loading && (
            <View style={styles.loadingRow}>
              <ActivityIndicator color={theme.successStrong} size="small" />
              <Text style={[styles.loadingText, { color: theme.textSecondary }]}>Mülakatçı cevabınızı analiz ediyor...</Text>
            </View>
          )}

          {support.shown && <SupportNote theme={theme} text={supportText(effectiveUiLang)} link={supportLink(effectiveUiLang)} />}
          {!!error && (failed ? <AiRetry theme={theme} text={error} label={retryLabel(effectiveUiLang)} onPress={retry} /> : <Text style={{ color: theme.dangerStrong, paddingHorizontal: 16, paddingBottom: 8 }}>{error}</Text>)}

          {/* Input */}
          <View style={[styles.inputArea, { backgroundColor: theme.surfaceTint2, borderTopColor: theme.borderTint || theme.border }]}>
            <TextInput
              style={[styles.inputField, { backgroundColor: theme.inputBg, borderColor: theme.borderTint || theme.border, borderWidth: 1, color: theme.textPrimary }]}
              placeholder="İngilizce teknik cevabınızı yazınız..."
              placeholderTextColor={theme.textMuted}
              value={inputText}
              onChangeText={setInputText}
              multiline
            />
            <TouchableOpacity
              style={[styles.sendButton, { backgroundColor: theme.accent }, !inputText.trim() && { opacity: 0.5 }]}
              onPress={handleSendMessage}
              disabled={!inputText.trim()}
            >
              <Ionicons name="send" size={18} color={theme.onAccent} />
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Debrief & Evaluation Result Modal */}
      <Modal visible={debriefModalVisible} transparent animationType="slide">
        <View style={[styles.modalOverlay, theme?.isLight && { backgroundColor: 'rgba(15, 23, 42, 0.45)' }]}>
          <View style={[styles.debriefSheet, { backgroundColor: theme.modalSurface, borderColor: theme.borderStrong || theme.borderTint }]}>
            {debriefModalVisible && (
              <LinguaMascot
                variant="random"
                entrance="dropIn"
                size={118}
                proAura={isPro}
                style={{ alignSelf: 'center', marginBottom: 6 }}
              />
            )}
            <View style={styles.debriefHeader}>
              <Text style={[styles.debriefTitle, { color: theme.textPrimary }]}>Mülakat Değerlendirme Raporu</Text>
              <TouchableOpacity
                onPress={() => {
                  setDebriefModalVisible(false);
                  setSessionActive(false);
                }}
              >
                <Ionicons name="close" size={22} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.debriefBody}>
              <Text style={styles.debriefContentText}>{debriefData}</Text>
            </ScrollView>

            <TouchableOpacity
              style={styles.closeDebriefBtn}
              onPress={() => {
                setDebriefModalVisible(false);
                setSessionActive(false);
              }}
            >
              <Text style={styles.closeDebriefBtnText}>Tamamla & Çıkış</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {accessWindow}
      {lookupWindow}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#090d16',
  },
  endBtn: {
    backgroundColor: '#ef4444',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  endBtnText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
  modeSelectionContent: {
    padding: 16,
    paddingBottom: 40,
  },
  heroBox: {
    borderRadius: 20,
    overflow: 'hidden',
    marginBottom: 20,
  },
  heroGradient: {
    padding: 20,
  },
  heroBadge: {
    color: '#34d399',
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  heroTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#ffffff',
    marginBottom: 6,
  },
  heroDesc: {
    fontSize: 13,
    color: '#d1fae5',
    lineHeight: 18,
  },
  sectionHeader: {
    fontSize: 16,
    fontWeight: '700',
    color: '#ffffff',
    marginBottom: 12,
  },
  modesList: {
    gap: 12,
  },
  modeCard: {
    backgroundColor: 'rgba(30, 41, 59, 0.7)',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    borderLeftWidth: 4,
  },
  modeCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  modeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  modeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  modeTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#ffffff',
  },
  modeDesc: {
    fontSize: 12,
    color: '#94a3b8',
    marginTop: 4,
    lineHeight: 16,
  },
  conversationList: {
    padding: 16,
    gap: 14,
  },
  chatRow: {
    flexDirection: 'row',
    maxWidth: '90%',
  },
  chatRowCandidate: {
    alignSelf: 'flex-end',
  },
  chatRowInterviewer: {
    alignSelf: 'flex-start',
  },
  chatBubble: {
    borderRadius: 18,
    padding: 14,
  },
  chatBubbleCandidate: {
    backgroundColor: '#065f46',
    borderBottomRightRadius: 4,
  },
  chatBubbleInterviewer: {
    backgroundColor: 'rgba(30, 41, 59, 0.95)',
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  senderLabel: {
    fontSize: 10,
    color: 'rgba(255, 255, 255, 0.6)',
    fontWeight: '700',
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  chatText: {
    fontSize: 14,
    lineHeight: 20,
  },
  chatTextCandidate: {
    color: '#ffffff',
  },
  chatTextInterviewer: {
    color: '#f8fafc',
  },
  speakQuestionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 8,
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
  },
  speakQuestionText: {
    color: '#38bdf8',
    fontSize: 11,
    fontWeight: '600',
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  loadingText: {
    fontSize: 12,
    color: '#34d399',
  },
  inputArea: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    backgroundColor: 'rgba(15, 23, 42, 0.95)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    gap: 10,
  },
  inputField: {
    flex: 1,
    backgroundColor: 'rgba(30, 41, 59, 0.8)',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    color: '#ffffff',
    fontSize: 14,
    maxHeight: 100,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  sendButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#10b981',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'flex-end',
  },
  debriefSheet: {
    backgroundColor: '#0f172a',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 20,
    paddingBottom: 36,
    maxHeight: '85%',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  debriefHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  debriefTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#ffffff',
  },
  debriefBody: {
    marginBottom: 16,
  },
  debriefContentText: {
    color: '#f8fafc',
    fontSize: 14,
    lineHeight: 22,
  },
  closeDebriefBtn: {
    backgroundColor: '#10b981',
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: 'center',
  },
  closeDebriefBtnText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 14,
  },
});

