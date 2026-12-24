// src/screens/MentorScreen.js - Dedicated Free-Chat AI English Mentor Screen
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Modal,
  ActivityIndicator,
  Alert,
  Keyboard
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { useNav } from '../context/NavigationContext';
import { useIsDesktop } from '../hooks/useWebLayout';
import MentorPage from '../web/pages/MentorPage';
import Header from '../components/Header';
import PracticeTrialBanner from '../components/PracticeTrialBanner';
import PracticeAccessModal from '../components/PracticeAccessModal';
import { SpotlightOverlay, measureRectInWindow } from '../components/SpotlightTour';
import ProBadge from '../components/ProBadge';
import ProAuraBackground from '../components/ProAuraBackground';
import TappableText from '../components/TappableText';
import WordLookupModal from '../components/WordLookupModal';
import { speakWord } from '../services/speech';
import Api from '../services/api';
import Storage from '../services/storage';
import AIService from '../services/aiService';
import { AiRetry, QuietNote, SupportNote } from '../components/AiRetry';
import { aiFailedText, retryLabel, farewellMore, farewellText, laterLabel, laterText, supportLink, supportText } from '../services/aiNotes';
import GentleEnd from '../components/GentleEnd';
import useSupport from '../hooks/useSupport';

const QUICK_PROMPTS = [
  'What is the word of the day? Explain & give an example',
  'Can you check my sentence grammar?',
  'Explain the difference between make and do',
  'Tell me a cool idiom for daily English',
  'Give me 3 advanced vocabulary words for today'
];

function renderFormattedText(content, baseStyle) {
  const raw = String(content || '');
  const lines = raw.split('\n');
  return (
    <Text style={baseStyle}>
      {lines.map((line, lineIdx) => {
        const tokens = line.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
        return (
          <Text key={`ln_${lineIdx}`}>
            {tokens.map((tok, tokIdx) => {
              if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
                return (
                  <Text key={`tk_${lineIdx}_${tokIdx}`} style={styles.formattedBold}>
                    {tok.slice(2, -2)}
                  </Text>
                );
              }
              if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
                return (
                  <Text key={`tk_${lineIdx}_${tokIdx}`} style={styles.formattedItalic}>
                    {tok.slice(1, -1)}
                  </Text>
                );
              }
              return <Text key={`tk_${lineIdx}_${tokIdx}`}>{tok}</Text>;
            })}
            {lineIdx < lines.length - 1 ? '\n' : ''}
          </Text>
        );
      })}
    </Text>
  );
}

const MentorMessageBubble = React.memo(function MentorMessageBubble({
  item,
  isMe,
  isPro,
  isTrOpen,
  isTranslating,
  trError,
  theme,
  translateLabel,
  hideLabel,
  translatingLabel,
  translateFailedLabel,
  onWordTap,
  onToggleTranslation,
  corrections,
  plain, // [web] a serious moment: only the words
}) {
  const timeText = useMemo(
    () =>
      new Date(item.created_at || item.createdAt || Date.now()).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      }),
    [item.created_at, item.createdAt]
  );

  return (
    <View style={[styles.bubbleWrap, isMe ? styles.bubbleWrapMe : styles.bubbleWrapPartner]}>
      {!isMe && (
        <View style={styles.mentorAvatar}>
          <Ionicons name="sparkles" size={14} color="#ffffff" />
        </View>
      )}

      <View
        style={[
          styles.bubble,
          isMe
            ? [styles.bubbleMe, { backgroundColor: theme.accent }]
            : [styles.bubblePartner, { borderColor: theme.border, backgroundColor: theme.card }],
        ]}
      >
        {isMe ? (
          <TappableText
            text={item.content}
            baseStyle={[styles.bubbleText, { color: theme.onAccent }]}
            onWordPress={onWordTap}
          />
        ) : (
          <TappableText
            text={item.content}
            baseStyle={[styles.bubbleText, { color: theme.textPrimary }]}
            boldStyle={[styles.formattedBold, { color: theme.textPrimary }]}
            italicStyle={[styles.formattedItalic, { color: theme.textSecondary }]}
            onWordPress={onWordTap}
          />
        )}

        {/* [web] Corrections stay apart from the conversation. */}
        {isMe && corrections?.map((m, i) => (
          <View key={i} style={{ marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.3)' }}>
            <Text style={{ color: theme.onAccent, fontSize: 12.5, fontWeight: '700' }}>{m.corrected}</Text>
            {!!m.explanation && <Text style={{ color: theme.onAccent, fontSize: 11.5, opacity: 0.9 }}>{m.explanation}</Text>}
          </View>
        ))}

        {!isMe && isTrOpen && (
          <View style={[styles.translationBox, { borderTopColor: theme.border }]}>
            {isTranslating ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <ActivityIndicator size="small" color={theme.accentStrong} />
                <Text style={[styles.translationErrorText, { color: theme.textSecondary }]}>
                  {translatingLabel}
                </Text>
              </View>
            ) : item.translation ? (
              renderFormattedText(item.translation, [styles.translationText, { color: theme.textPrimary }])
            ) : (
              <Text style={[styles.translationErrorText, { color: theme.dangerStrong }]}>
                {trError || translateFailedLabel}
              </Text>
            )}
          </View>
        )}

        <View style={styles.bubbleFooter}>
          <Text
            style={[
              styles.bubbleTime,
              { color: isMe ? theme.onAccent : theme.textSecondary, opacity: isMe ? 0.84 : 1 },
            ]}
          >
            {timeText}
          </Text>

          {!isMe && !plain && (
            <View style={styles.footerActions}>
              <TouchableOpacity
                style={[
                  styles.translatePillBtn,
                  { borderColor: theme.accent, backgroundColor: theme.accentSoft },
                  isTrOpen && { backgroundColor: theme.accent, borderColor: theme.accent },
                ]}
                onPress={() => onToggleTranslation(item)}
                activeOpacity={0.75}
              >
                <Ionicons
                  name="language-outline"
                  size={12}
                  color={isTrOpen ? theme.onAccent : theme.accentStrong}
                />
                <Text
                  style={[
                    styles.translatePillText,
                    { color: isTrOpen ? theme.onAccent : theme.accentStrong },
                  ]}
                >
                  {isTrOpen ? hideLabel : translateLabel}
                </Text>
                {!isPro && (
                  <View style={{ backgroundColor: 'rgba(167,139,250,0.22)', borderRadius: 4, paddingHorizontal: 4, paddingVertical: 1, marginLeft: 3 }}>
                    <Text style={{ fontSize: 8.5, fontWeight: '800', color: '#c4b5fd', letterSpacing: 0.3 }}>PRO</Text>
                  </View>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.speakBtn}
                onPress={() => speakWord(item.content, 'auto')}
              >
                <Ionicons name="volume-high" size={15} color={theme.accentStrong} />
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>
    </View>
  );
});

export default function MentorScreen() {
  const {
    user,
    isPro,
    userCefr = 'B1',
    nextCefr = 'B2',
    mentorRemaining,
    FREE_LIMITS,
    consumeMentorQuota,
    recordStreakActivity,
    practiceTrialRemaining = 4,
    practiceTrialLimit = 4,
    consumePracticeTrial,
    syncPracticeTrialFromPayload,
    refreshPracticeTrialStatus,
  } = useAuth();
  const { nativeLang, t, effectiveUiLang } = useLanguage();
  const { getPageTheme } = useTheme();
  const theme = getPageTheme('Mentor');
  const { navigate, goBack } = useNav();
  const insets = useSafeAreaInsets();
  const isDesktop = useIsDesktop(); // [web]

  const levelQuickPrompts = [
    `Give me 3 ${nextCefr}-level vocabulary words suitable for my ${userCefr} level`,
    `Help me upgrade a ${userCefr} sentence to sound like ${nextCefr}`,
    `What grammar structure should I master to move from ${userCefr} to ${nextCefr}?`,
    'Can you check my sentence grammar and suggest a natural alternative?',
    `Teach me a practical ${nextCefr} everyday expression with an example`,
  ];

  const [groqChecked, setGroqChecked] = useState(false);
  const [hasValidGroqKey, setHasValidGroqKey] = useState(false);
  const [accessModal, setAccessModal] = useState(false);
  const [accessDirectKey, setAccessDirectKey] = useState(false);
  const mentorKeyBtnRef = useRef(null);
  const [keyHintSpotSteps, setKeyHintSpotSteps] = useState([]);
  const [keyHintSpotVisible, setKeyHintSpotVisible] = useState(false);
  const [sessionMsgCount, setSessionMsgCount] = useState(0);

  const [messages, setMessages] = useState([]);
  const [visibleCount, setVisibleCount] = useState(25);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const loadingOlderRef = useRef(false);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [settingsModal, setSettingsModal] = useState(false);
  const [unanswered, setUnanswered] = useState(null); // [web] { id, text } the AI did not answer
  const support = useSupport();
  const [corrections, setCorrections] = useState({}); // [web] my text -> corrections, shown apart from the chat
  const [selectedModel, setSelectedModel] = useState('openai/gpt-oss-120b');
  const [apiKey, setApiKey] = useState('');

  // Mesaj içi sessiz çeviri ve kelime pop-up durumu
  const [openTranslationIds, setOpenTranslationIds] = useState({});
  const [translatingMsgIds, setTranslatingMsgIds] = useState({});
  const [translationErrors, setTranslationErrors] = useState({});
  const [lookupTarget, setLookupTarget] = useState(null);

  const handleWordTap = useCallback((word, contextSentence) => {
    if (word) {
      setLookupTarget({ word, contextSentence });
    }
  }, []);

  // Klavye görünürlüğü (Android native IME insets ile hizalanır)
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);

  const flatListRef = useRef(null);

  useEffect(() => {
    setHasValidGroqKey(false);
    setGroqChecked(false);
    setApiKey('');
    setMessages([]);
    setVisibleCount(25);
    loadStoredSettings();
  }, [user?.username]);

  useEffect(() => {
    const showEv = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEv = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const s1 = Keyboard.addListener(showEv, () => {
      setIsKeyboardVisible(true);
    });
    const s2 = Keyboard.addListener(hideEv, () => {
      setIsKeyboardVisible(false);
    });
    return () => {
      s1.remove();
      s2.remove();
    };
  }, []);

  useEffect(() => {
    if (groqChecked) {
      loadChatMessages();
      if (!isPro && !hasValidGroqKey && refreshPracticeTrialStatus) {
        refreshPracticeTrialStatus().catch(() => {});
      }
    }
  }, [groqChecked, hasValidGroqKey, isPro, user?.username]);

  const loadStoredSettings = async () => {
    try {
      const savedKey = await Storage.getUserGroqApiKey(user?.username);
      const trimmed = (savedKey || '').trim();
      setApiKey(trimmed);
      setSelectedModel('openai/gpt-oss-120b');
      setHasValidGroqKey(trimmed.startsWith('gsk_'));
    } finally {
      setGroqChecked(true);
    }
  };

  const saveSettings = async () => {
    const trimmed = apiKey.trim();
    if (!trimmed) {
      await Storage.setUserGroqApiKey(user?.username, '');
      setApiKey('');
      setHasValidGroqKey(false);
      setSettingsModal(false);
      return;
    }

    const check = await AIService.testGroqApiKey(trimmed);
    if (!check.ok) {
      Alert.alert(
        t('invalidGroqAlertTitle'),
        check.message || t('groqPastePrompt')
      );
      return;
    }

    await Storage.setUserGroqApiKey(user?.username, trimmed);
    await Storage.set(Storage.KEYS.AI_MODEL, 'openai/gpt-oss-120b');
    setSelectedModel('openai/gpt-oss-120b');
    setHasValidGroqKey(true);
    setSettingsModal(false);
  };

  const loadChatMessages = async () => {
    const myName = user?.username || 'User';
    try {
      const history = await Api.getMessages(myName, 'English_Mentor');
      if (history && history.length > 0) {
        setMessages(history);
      } else {
        setLoading(true);
        const opening = AIService.generateProactiveOpening({
          learningLang: nativeLang === 'en' ? 'tr' : 'en',
        });
        const initialMsg = {
          id: Date.now().toString(),
          sender: 'English_Mentor',
          receiver: myName,
          content: opening,
          created_at: new Date().toISOString()
        };
        setMessages([initialMsg]);
      }
    } catch (e) {
      console.warn('Mentor chat load error:', e);
    } finally {
      setLoading(false);
    }
  };

  const handleToggleTranslation = useCallback(async (msg) => {
    if (!isPro) {
      navigate('Pro');
      return;
    }
    const msgKey = String(msg.id);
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
        targetLang: nativeLang || 'tr',
        apiKey,
      });
      if (res?.ok && res.translation) {
        setMessages((prev) =>
          prev.map((m) => (String(m.id) === msgKey ? { ...m, translation: res.translation } : m))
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
  }, [openTranslationIds, translatingMsgIds, nativeLang, apiKey, t]);

  // [web] A hard talk is not interrupted: corrections wait, and the end of the free messages is one quiet line.
  const [later, setLater] = useState([]);
  const [laterOpen, setLaterOpen] = useState(false);
  const farewellOver = !isPro && !hasValidGroqKey && practiceTrialRemaining <= 0 && support.farewell === 0 && !support.serious;
  const quietNote = farewellOver ? { text: farewellText(effectiveUiLang), label: farewellMore(effectiveUiLang), onPress: () => { setAccessDirectKey(false); setAccessModal(true); } }
    : later.length > 0 && !support.quiet ? { text: laterText(effectiveUiLang, later.length), label: laterLabel(effectiveUiLang), onPress: () => setLaterOpen(true) } : null;

  const handleSend = async (textToSend, retryId = null) => {
    const text = (textToSend || inputText).trim();
    if (!text || loading) return;

    const showTrialUi = !isPro && !hasValidGroqKey;
    const care = support.before(text); // [web]
    if (farewellOver && !care) return;
    if (showTrialUi && practiceTrialRemaining <= 0 && !care && !support.farewell) {
      setAccessDirectKey(false);
      setAccessModal(true);
      return;
    }

    const myName = user?.username || 'User';

    if (!retryId) setInputText('');
    setUnanswered(null);
    const tempMsg = {
      id: `local_${Date.now()}`,
      sender: myName,
      receiver: 'English_Mentor',
      content: text,
      created_at: new Date().toISOString()
    };

    setMessages(prev => [...prev.filter((m) => m.id !== retryId), tempMsg]);
    flatListRef.current?.scrollToOffset({ offset: 0, animated: true });
    setLoading(true);

    try {
      const sendRes = await Api.sendMessage(myName, 'English_Mentor', text, {
        mode: 'casual_chat',
        scenario: null,
        completedTaskIds: [],
        apiKey,
        cefrLevel: userCefr,
        nativeLang,
        learningLang: nativeLang === 'en' ? 'tr' : 'en',
        isPro,
        care,
        mood: support.mood(),
      });
      const gentle = support.after(sendRes);

      if (!support.careful() && (sendRes?.trialExhausted || sendRes?.quotaExceeded)) {
        setMessages((prev) => prev.filter((m) => m.id !== tempMsg.id));
        setInputText(text);
        if (support.quiet) support.endFarewell(); // no offer in the middle of a hard talk
        else if (sendRes?.trialExhausted) {
          syncPracticeTrialFromPayload?.(sendRes.practiceTrial || { used: practiceTrialLimit }).catch(() => {});
          setAccessDirectKey(false);
          setAccessModal(true);
        } else {
          Alert.alert(t('trialTitle'), sendRes?.detail || t('trialExhaustedSub'));
        }
        return;
      }

      if (!sendRes?.reply) {
        // [web] The message stays on the page; nothing was stored or counted.
        setUnanswered({ id: tempMsg.id, text });
        return;
      }
      if (gentle) setLater((prev) => [...prev, ...(sendRes.userMistakes || [])]);
      else if (sendRes.userMistakes?.length) setCorrections((prev) => ({ ...prev, [text]: sendRes.userMistakes }));

      if (showTrialUi && consumePracticeTrial && !sendRes.needsSupport && (sendRes.practiceTrial || sendRes.farewell === undefined)) {
        consumePracticeTrial(sendRes?.practiceTrial).catch(() => {});
      }

      const updated = await Api.getMessages(myName, 'English_Mentor');
      if (updated && updated.length > 0) {
        setMessages(updated);
      }
      if (sendRes.needsSupport || gentle) return; // [web] no streak, statistics or report from such a message

      const nextCount = sessionMsgCount + 1;
      setSessionMsgCount(nextCount);
      const todayKey = new Date().toISOString().slice(0, 10);
      const allUserMsgs = [...(updated || messages), { sender: myName, content: text }]
        .filter((m) => m.sender === myName)
        .map((m) => String(m.content || '').trim())
        .filter(Boolean);
      const recentTranscript = (updated || messages).slice(-8).map((m) => ({
        sender: m.sender === myName ? 'You' : 'AI Mentor',
        text: String(m.content || '').trim(),
      }));
      Storage.recordAiTelemetry(user?.username, {
        userSentence: text,
        source: 'AI Mentor Chat',
        incrementMentorCount: true,
        scoreReason: `AI Mentor active English conversation (message #${nextCount})`,
        reportEntry: {
          id: `rep_mentor_${todayKey}`,
          activityType: 'mentor',
          scenarioTitle: 'AI Mentor Chat Practice',
          role: 'Personal AI Mentor',
          level: `${userCefr} → ${nextCefr}`,
          createdAt: new Date().toISOString(),
          turnsCount: allUserMsgs.length,
          tasksDone: `${allUserMsgs.length} messages`,
          fluencyScore: Math.min(95, 62 + allUserMsgs.length * 4),
          grammarScore: Math.min(95, 65 + allUserMsgs.length * 3),
          idiomScore: Math.min(92, 58 + allUserMsgs.length * 3),
          toneScore: Math.min(95, 68 + allUserMsgs.length * 3),
          aiCoachNote: `Logged ${allUserMsgs.length} English messages with AI Mentor coaching feedback.`,
          strengths: [`${allUserMsgs.length} active English messages`, 'Consistent practice with real-time AI corrections'],
          transcript: recentTranscript,
          mistakes: [],
          sampleUserSentences: allUserMsgs.slice(-5),
        },
      }).catch(() => {});
      if (nextCount >= 3 && recordStreakActivity) {
        recordStreakActivity('mentor');
      }
      sendRes.userMistakes?.forEach((m) => {
        Storage.recordAiTelemetry(user?.username, { scenarioMistake: { ...m, scenarioTitle: 'AI Mentör' }, source: 'AI Mentör' }).catch(() => {});
      });
    } catch (err) {
      console.warn('Mentor message send error:', err?.message);
      setUnanswered({ id: tempMsg.id, text });
    } finally {
      setLoading(false);
    }
  };

  const retryUnanswered = () => { if (unanswered) handleSend(unanswered.text, unanswered.id); };

  const displayedMessages = useMemo(() => {
    return messages.slice(-visibleCount).reverse();
  }, [messages, visibleCount]);

  const handleLoadOlder = useCallback(() => {
    if (visibleCount >= messages.length || loadingOlderRef.current) return;
    loadingOlderRef.current = true;
    setLoadingOlder(true);
    setTimeout(() => {
      setVisibleCount((prev) => Math.min(messages.length, prev + 25));
      setLoadingOlder(false);
      loadingOlderRef.current = false;
    }, 220);
  }, [visibleCount, messages.length]);

  const translateLabel = t('translateBtn');
  const hideLabel = t('hideTranslateBtn');
  const translatingLabel = t('translatingText');
  const translateFailedLabel = t('translateFailedText');
  const currentUsername = user?.username || 'User';

  const renderMessage = useCallback(
    ({ item }) => {
      const msgKey = String(item.id);
      return (
        <MentorMessageBubble
          item={item}
          isMe={item.sender === currentUsername}
          corrections={item.sender === currentUsername ? corrections[item.content] : undefined}
          isPro={isPro}
          plain={support.quiet && !isPro}
          isTrOpen={Boolean(openTranslationIds[msgKey])}
          isTranslating={Boolean(translatingMsgIds[msgKey])}
          trError={translationErrors[msgKey]}
          theme={theme}
          translateLabel={translateLabel}
          hideLabel={hideLabel}
          translatingLabel={translatingLabel}
          translateFailedLabel={translateFailedLabel}
          onWordTap={handleWordTap}
          onToggleTranslation={handleToggleTranslation}
        />
      );
    },
    [
      corrections,
      support.quiet,
      isPro,
      currentUsername,
      openTranslationIds,
      translatingMsgIds,
      translationErrors,
      theme,
      translateLabel,
      hideLabel,
      translatingLabel,
      translateFailedLabel,
      handleWordTap,
      handleToggleTranslation,
    ]
  );

  const keyExtractor = useCallback((item, index) => String(item?.id || `msg_${index}`), []);

  if (!groqChecked) {
    if (isDesktop) return <div className="loading"><span className="spinner" /></div>;
    return (
      <LinearGradient
        colors={theme.bg}
        style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}
      >
        <ActivityIndicator size="large" color={theme.accent} />
      </LinearGradient>
    );
  }

  const windows = (
    <>
      <WordLookupModal
        visible={Boolean(lookupTarget)}
        word={lookupTarget?.word || ''}
        contextSentence={lookupTarget?.contextSentence || ''}
        apiKey={apiKey}
        onClose={() => setLookupTarget(null)}
      />
      <GentleEnd visible={laterOpen} open fixes={later} lang={effectiveUiLang} theme={theme} onClose={() => { setLaterOpen(false); setLater([]); }} />
      <PracticeAccessModal
        visible={accessModal}
        exhausted={!isPro && !hasValidGroqKey && practiceTrialRemaining === 0}
        initialShowKey={accessDirectKey}
        title={nativeLang === 'en' ? 'Turkish Mentor' : 'English Mentor'}
        subtitle={t('groqSetupSubMentor')}
        theme={theme}
        t={t}
        onClose={async (completedAction) => {
          setAccessModal(false);
          if (!completedAction && !isPro && !hasValidGroqKey && practiceTrialRemaining === 0) {
            const done = await Storage.get('@lingua_key_after_exhausted_done_v1', false).catch(() => false);
            if (done) return;
            setTimeout(async () => {
              const rect = await measureRectInWindow(mentorKeyBtnRef.current);
              if (!rect) return;
              await Storage.set('@lingua_key_after_exhausted_done_v1', true).catch(() => {});
              setKeyHintSpotSteps([
                {
                  key: 'mentor_api_key_after_trial',
                  icon: 'key-outline',
                  label: t('spotApiKeyLabel'),
                  tip: t('spotApiKeyTip'),
                  accent: '#fbbf24',
                  rect,
                  placement: 'below',
                },
              ]);
              setKeyHintSpotVisible(true);
            }, 300);
          }
        }}
        onUpgradePro={() => navigate('Pro')}
        onVerified={(validKey) => {
          setApiKey(validKey);
          setSelectedModel('openai/gpt-oss-120b');
          setHasValidGroqKey(true);
          Storage.remove('@lingua_key_after_exhausted_pending_v1').catch(() => {});
        }}
      />
    </>
  );

  if (isDesktop) {
    const shown = messages.slice(-visibleCount);
    return (
      <>
        <MentorPage
          title={nativeLang === 'en' ? 'Turkish Mentor' : 'English Mentor'} isPro={isPro} cefr={userCefr} prompts={levelQuickPrompts} hasKey={hasValidGroqKey} thinking={loading}
          messages={shown.map((m, i) => { const id = String(m.id); return { key: id || `m${i}`, id: m.id, content: m.content, mine: m.sender === currentUsername, text: m.content, mistakes: m.sender === currentUsername ? corrections[m.content] : undefined, at: m.created_at || m.createdAt, translation: m.translation, open: openTranslationIds[id], translating: translatingMsgIds[id], error: translationErrors[id] }; })}
          older={{ hasOlder: visibleCount < messages.length, onOlder: () => setVisibleCount((n) => Math.min(messages.length, n + 25)) }}
          text={inputText} onText={setInputText} onSend={() => handleSend()} onWord={handleWordTap} onTranslate={handleToggleTranslation}
          trial={!isPro && !hasValidGroqKey && !support.quiet ? { remaining: practiceTrialRemaining, limit: practiceTrialLimit } : null}
          onKey={() => { setAccessDirectKey(true); setAccessModal(true); }}
          failed={unanswered && { text: aiFailedText(effectiveUiLang), label: retryLabel(effectiveUiLang), onRetry: retryUnanswered }} support={support.shown && supportText(effectiveUiLang)} serious={support.quiet} quiet={quietNote}
        />
        {windows}
      </>
    );
  }

  const inputBottomPad = isKeyboardVisible
    ? 12
    : Math.max(insets.bottom, 16) + 8;

  return (
    <LinearGradient
      colors={theme.bg}
      locations={[0, 0.4, 1]}
      style={styles.container}
    >
      <ProAuraBackground active={isPro || Boolean(theme?.animated)} theme={theme} />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <Header
          title="AI Mentor"
          showProBadge={!support.quiet} // [web]
          gradientColors={theme.header}
          accentColor={theme.accent}
          rightElement={
            !isPro && !support.quiet ? (
              <View ref={mentorKeyBtnRef} collapsable={false}>
              <TouchableOpacity
                onPress={() => {
                  setAccessDirectKey(true);
                  setAccessModal(true);
                }}
                activeOpacity={0.8}
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 15,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: hasValidGroqKey ? 'rgba(16, 185, 129, 0.16)' : 'rgba(245, 158, 11, 0.16)',
                  borderWidth: 1,
                  borderColor: hasValidGroqKey ? 'rgba(52, 211, 153, 0.5)' : 'rgba(251, 191, 36, 0.55)',
                }}
              >
                <Ionicons name="key-outline" size={14} color={hasValidGroqKey ? '#34d399' : '#fbbf24'} />
              </TouchableOpacity>
              </View>
            ) : null
          }
        />

        {/* Messages List (inverted = natively anchored at bottom, zero jump on open/reply) */}
        <FlatList
          ref={flatListRef}
          data={displayedMessages}
          inverted
          keyExtractor={keyExtractor}
          renderItem={renderMessage}
          ListFooterComponent={
            <View style={{ alignItems: 'center', marginBottom: 4, paddingVertical: 6 }}>
              {visibleCount < messages.length && loadingOlder && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 }}>
                  <ActivityIndicator size="small" color={theme.accentStrong} />
                  <Text style={{ fontSize: 11.5, color: theme.textSecondary, fontWeight: '700' }}>
                    Eski mesajlar yükleniyor...
                  </Text>
                </View>
              )}
              <Text style={{ fontSize: 11, color: theme.textSecondary, textAlign: 'center' }}>
                {t('tapWordHint')}
              </Text>
            </View>
          }
          contentContainerStyle={styles.messagesList}
          keyboardShouldPersistTaps="handled"
          onEndReached={handleLoadOlder}
          onEndReachedThreshold={0.25}
          initialNumToRender={14}
          maxToRenderPerBatch={8}
          windowSize={7}
          removeClippedSubviews={Platform.OS === 'android'}
        />

        {/* Mentor Typing Indicator */}
        {loading && (
          <View style={styles.typingIndicator}>
            <ActivityIndicator size="small" color={theme.accent} />
            <Text style={[styles.typingText, { color: theme.accent }]}>{t('mentorTypingText')}</Text>
          </View>
        )}

        {unanswered && !loading && <AiRetry theme={theme} text={aiFailedText(effectiveUiLang)} label={retryLabel(effectiveUiLang)} onPress={retryUnanswered} />}
        {support.shown && <SupportNote theme={theme} text={supportText(effectiveUiLang)} link={supportLink(effectiveUiLang)} />}
        {quietNote && <QuietNote theme={theme} {...quietNote} />}

        {/* Shared 4-Turn Free Practice Trial Bar */}
        {!isPro && !hasValidGroqKey && !support.quiet && (
          <PracticeTrialBanner
            variant="bar"
            remaining={practiceTrialRemaining}
            limit={practiceTrialLimit}
            onPress={() => {
              setAccessDirectKey(false);
              setAccessModal(true);
            }}
            theme={theme}
            t={t}
          />
        )}

        {/* Message Input Bar */}
        <View style={[styles.inputBar, { paddingBottom: inputBottomPad, backgroundColor: theme.surfaceTint2, borderTopColor: theme.borderTint || theme.border }]}>
          <TextInput
            style={[styles.textInput, { backgroundColor: theme.inputBg, borderColor: theme.borderTint || theme.border, color: theme.textPrimary }]}
            placeholder={t('mentorInputPlaceholder')}
            placeholderTextColor={theme.textMuted}
            value={inputText}
            onChangeText={setInputText}
            multiline
          />

          <TouchableOpacity
            style={[styles.sendBtn, { backgroundColor: theme.accent }, !inputText.trim() && styles.sendBtnDisabled]}
            onPress={() => handleSend()}
            disabled={!inputText.trim()}
          >
            <Ionicons name="send" size={18} color={theme.onAccent} />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      {/* AI Settings Modal */}
      <Modal visible={settingsModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{t('mentorSettingsTitle')}</Text>
              <TouchableOpacity onPress={() => setSettingsModal(false)}>
                <Ionicons name="close" size={22} color="#ffffff" />
              </TouchableOpacity>
            </View>

            <Text style={styles.modalSub}>
              {t('mentorSettingsSub')}
            </Text>

            <View style={styles.modelOptionsGroup}>
              <View style={[styles.modelOption, styles.modelOptionActive]}>
                <Ionicons name="radio-button-on" size={18} color="#38bdf8" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.modelOptionTitle}>{t('mentorGroqActiveTitle')}</Text>
                  <Text style={styles.modelOptionDesc}>{t('mentorGroqActiveDesc')}</Text>
                </View>
              </View>
            </View>

            {/* API Key Input */}
            <Text style={styles.inputLabel}>{t('groqInputLabel')}</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="gsk_..."
              placeholderTextColor="#64748b"
              value={apiKey}
              onChangeText={setApiKey}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Text style={styles.helperText}>
              {t('mentorSettingsHelper')}
            </Text>

            <TouchableOpacity style={styles.saveBtn} onPress={saveSettings}>
              <Text style={styles.saveBtnText}>{t('verifyAndSaveBtn')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {windows}
      <SpotlightOverlay
        visible={keyHintSpotVisible}
        useModal
        steps={keyHintSpotSteps}
        topInset={insets.top}
        bottomInset={insets.bottom}
        onFinish={() => setKeyHintSpotVisible(false)}
      />
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#090d16',
  },
  modeTabBar: {
    flexDirection: 'row',
    backgroundColor: 'rgba(30, 41, 59, 0.6)',
    marginHorizontal: 16,
    marginTop: 8,
    borderRadius: 14,
    padding: 4,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  modeTabItem: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
  modeTabItemActive: {
    backgroundColor: '#4f46e5',
    shadowColor: '#4f46e5',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.4,
    shadowRadius: 4,
    elevation: 2,
  },
  modeTabLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#94a3b8',
  },
  modeTabLabelActive: {
    color: '#ffffff',
    fontWeight: '700',
  },
  scenarioBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(56, 189, 248, 0.1)',
    marginHorizontal: 16,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.25)',
  },
  scenarioBannerTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#38bdf8',
  },
  scenarioBannerRole: {
    fontSize: 11,
    color: '#cbd5e1',
    marginTop: 1,
  },
  scenarioVideoPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0284c7',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
  },
  scenarioVideoPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#ffffff',
  },
  settingsIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0284c7',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 16,
  },
  videoHeaderBtnText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
  quickPromptsWrap: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.06)',
  },
  quotaStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 7,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.06)',
  },
  quotaStripText: {
    fontSize: 11.5,
    color: '#cbd5e1',
    fontWeight: '700',
  },
  quotaUpgradeText: {
    fontSize: 11.5,
    color: '#34d399',
    fontWeight: '800',
  },
  promptPill: {
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.28)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 18,
    marginRight: 8,
  },
  promptPillText: {
    color: '#bae6fd',
    fontSize: 12,
    fontWeight: '500',
  },
  messagesList: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },
  bubbleWrap: {
    flexDirection: 'row',
    maxWidth: '85%',
    alignItems: 'flex-end',
    gap: 8,
  },
  bubbleWrapMe: {
    alignSelf: 'flex-end',
  },
  bubbleWrapPartner: {
    alignSelf: 'flex-start',
  },
  mentorAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#4f46e5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bubble: {
    flexShrink: 1, // [web] CSS rows do not shrink children to the row's maxWidth otherwise
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  bubbleMe: {
    backgroundColor: '#3b82f6',
    borderBottomRightRadius: 4,
  },
  bubblePartner: {
    backgroundColor: 'rgba(30, 41, 59, 0.95)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    borderBottomLeftRadius: 4,
  },
  bubbleText: {
    fontSize: 14,
    lineHeight: 20,
  },
  bubbleTextMe: {
    color: '#ffffff',
  },
  bubbleTextPartner: {
    color: '#f1f5f9',
  },
  formattedBold: {
    fontWeight: '800',
    color: '#ffffff',
  },
  formattedItalic: {
    fontStyle: 'italic',
    color: '#bae6fd',
  },
  bubbleFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    gap: 8,
  },
  bubbleTime: {
    fontSize: 10,
    color: '#94a3b8',
  },
  footerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  translatePillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    borderWidth: 1,
  },
  translatePillText: {
    fontSize: 10,
    fontWeight: '700',
  },
  translationBox: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
  },
  translationText: {
    fontSize: 13,
    lineHeight: 19,
    color: '#bae6fd',
    fontWeight: '500',
  },
  translationErrorText: {
    fontSize: 11.5,
    color: '#94a3b8',
    fontStyle: 'italic',
  },
  speakBtn: {
    padding: 2,
  },
  typingIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 6,
  },
  typingText: {
    fontSize: 12,
    color: '#38bdf8',
    fontStyle: 'italic',
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    backgroundColor: 'rgba(15, 23, 42, 0.95)',
    gap: 8,
  },
  textInput: {
    flex: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
    color: '#ffffff',
    fontSize: 14,
    maxHeight: 100,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#0284c7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    opacity: 0.4,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#0f172a',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.12)',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#ffffff',
  },
  modalSub: {
    fontSize: 13,
    color: '#94a3b8',
    marginBottom: 16,
  },
  modelOptionsGroup: {
    gap: 8,
    marginBottom: 16,
  },
  modelOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  modelOptionActive: {
    borderColor: '#38bdf8',
    backgroundColor: 'rgba(56, 189, 248, 0.08)',
  },
  modelOptionTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#f8fafc',
  },
  modelOptionDesc: {
    fontSize: 11,
    color: '#94a3b8',
    marginTop: 2,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#38bdf8',
    marginBottom: 6,
  },
  modalInput: {
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: '#ffffff',
    fontSize: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  helperText: {
    fontSize: 11,
    color: '#64748b',
    marginTop: 4,
    marginBottom: 18,
  },
  saveBtn: {
    backgroundColor: '#0284c7',
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: 'center',
  },
  saveBtnText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 15,
  },
  levelGroupHeader: {
    fontSize: 13,
    fontWeight: '800',
    color: '#10b981',
    marginBottom: 8,
    letterSpacing: 0.3,
  },
  scenarioPickCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(30, 41, 59, 0.75)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    marginBottom: 8,
  },
  scenarioPickCardActive: {
    borderColor: '#38bdf8',
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
  },
  scenarioPickAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
  },
  scenarioPickTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 3,
  },
  levelBadgeBasic: {
    backgroundColor: 'rgba(16, 185, 129, 0.2)',
    borderWidth: 1,
    borderColor: '#10b981',
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: 6,
  },
  levelBadgeBasicText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#34d399',
  },
  levelBadgeAdvanced: {
    backgroundColor: 'rgba(245, 158, 11, 0.2)',
    borderWidth: 1,
    borderColor: '#f59e0b',
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: 6,
  },
  levelBadgeAdvancedText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#fbbf24',
  },
  scenarioPickTaskCount: {
    fontSize: 10,
    color: '#94a3b8',
    fontWeight: '600',
  },
  scenarioPickTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#ffffff',
  },
  scenarioPickRole: {
    fontSize: 11,
    color: '#94a3b8',
    marginTop: 2,
  },
  scenarioDirectVideoBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#0284c7',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

