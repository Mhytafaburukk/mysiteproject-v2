// src/screens/ChatScreen.js - English Mentor & User Chat Screen
import React, { useState, useEffect, useRef } from 'react';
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
  ActivityIndicator
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { useNav } from '../context/NavigationContext';
import { useTheme } from '../context/ThemeContext';
import Header from '../components/Header';
import TappableText from '../components/TappableText';
import WordLookupModal from '../components/WordLookupModal';
import { speakWord } from '../services/speech';
import Api from '../services/api';

const QUICK_PROMPTS = [
  'Can you check my sentence grammar?',
  'Explain the difference between make and do',
  "Let's practice a job interview conversation",
  'Give me 3 advanced vocabulary words for today'
];

export default function ChatScreen() {
  const { user } = useAuth();
  const { screenParams, currentScreen } = useNav();
  const { getPageTheme } = useTheme();
  const theme = getPageTheme(currentScreen || 'Chat');
  const partner = screenParams?.partner || 'English_Mentor';
  const [lookupState, setLookupState] = useState({ visible: false, word: '', context: '' });
  const isAI = partner === 'English_Mentor' || partner === 'English_AI';

  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [settingsModal, setSettingsModal] = useState(false);
  const [selectedModel, setSelectedModel] = useState('built-in');
  const [focusMode, setFocusMode] = useState('general');
  const [apiKey, setApiKey] = useState('');

  const flatListRef = useRef();
  const isNearBottomRef = useRef(true);
  const didInitialScrollRef = useRef(false);
  const prevMsgCountRef = useRef(0);
  const forceScrollNextRef = useRef(false);

  useEffect(() => {
    didInitialScrollRef.current = false;
    isNearBottomRef.current = true;
    prevMsgCountRef.current = 0;
    forceScrollNextRef.current = false;
    loadChatMessages();
  }, [partner]);

  useEffect(() => {
    const count = messages.length;
    if (count === 0) {
      prevMsgCountRef.current = 0;
      didInitialScrollRef.current = false;
      isNearBottomRef.current = true;
      return;
    }
    if (!didInitialScrollRef.current) {
      didInitialScrollRef.current = true;
      prevMsgCountRef.current = count;
      setTimeout(() => flatListRef.current?.scrollToEnd({ animated: false }), 80);
      return;
    }
    if (count > prevMsgCountRef.current && (forceScrollNextRef.current || isNearBottomRef.current)) {
      forceScrollNextRef.current = false;
      setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 60);
    }
    prevMsgCountRef.current = count;
  }, [messages.length]);

  const loadChatMessages = async () => {
    if (!user) return;
    try {
      const history = await Api.getMessages(user.username, partner);
      setMessages(history);
    } catch (e) {
      console.warn('Chat load error:', e);
    }
  };

  const handleSend = async (textToSend) => {
    const text = (textToSend || inputText).trim();
    if (!text) return;

    const senderName = user?.username || 'User';

    setInputText('');
    const tempMsg = {
      id: Date.now().toString(),
      sender: senderName,
      receiver: partner,
      content: text,
      created_at: new Date().toISOString()
    };

    forceScrollNextRef.current = true;
    isNearBottomRef.current = true;
    setMessages(prev => [...prev, tempMsg]);
    setLoading(true);

    try {
      await Api.sendMessage(senderName, partner, text, {
        apiKey,
        model: selectedModel,
        focusMode
      });
      // reload latest messages
      const updated = await Api.getMessages(senderName, partner);
      if (updated && updated.length > 0) {
        setMessages(updated);
      }
    } catch (err) {
      console.warn('Message send error:', err);
    } finally {
      setLoading(false);
    }
  };

  const renderMessage = ({ item }) => {
    const isMe = item.sender === user?.username;

    return (
      <View style={[styles.bubbleWrap, isMe ? styles.bubbleWrapMe : styles.bubbleWrapPartner]}>
        {!isMe && (
          <View style={styles.partnerAvatar}>
            <Ionicons name="sparkles" size={14} color="#ffffff" />
          </View>
        )}

        <View
          style={[
            styles.bubble,
            isMe
              ? [styles.bubbleMe, { backgroundColor: theme.accent }]
              : [styles.bubblePartner, { backgroundColor: theme.surfaceTint1, borderColor: theme.borderTint || theme.border, borderWidth: 1 }],
          ]}
        >
          <TappableText
            text={item.content}
            baseStyle={[styles.bubbleText, { color: isMe ? theme.onAccent : theme.textPrimary }]}
            neonColor={isMe ? '#ffffff' : (theme.accentStrong || '#38bdf8')}
            onWordPress={(word, ctx) => setLookupState({ visible: true, word, context: ctx })}
          />

          <View style={styles.bubbleFooter}>
            <Text style={[styles.bubbleTime, { color: isMe ? theme.onAccent : theme.textSecondary, opacity: isMe ? 0.84 : 1 }]}>
              {new Date(item.created_at || Date.now()).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit'
              })}
            </Text>

            {!isMe && (
              <TouchableOpacity
                style={styles.speakBtn}
                onPress={() => speakWord(item.content, 'en')}
              >
                <Ionicons name="volume-high" size={14} color={theme.accentStrong} />
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>
    );
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.container, { backgroundColor: theme.background }]}
    >
      <Header
        title={partner === 'English_Mentor' ? 'English Mentor' : partner}
        subtitle={isAI ? 'Yapay Zeka Dil Koçu • Çevrimiçi' : 'Kullanıcı Sohbeti'}
        rightElement={
          isAI ? (
            <TouchableOpacity style={styles.settingsIconBtn} onPress={() => setSettingsModal(true)}>
              <Ionicons name="options-outline" size={20} color="#ffffff" />
            </TouchableOpacity>
          ) : null
        }
      />

      {/* Quick Prompts Carousel for AI */}
      {isAI && (
        <View style={[styles.quickPromptsWrap, { borderBottomColor: theme.borderTint || theme.border }]}>
          <FlatList
            horizontal
            showsHorizontalScrollIndicator={false}
            data={QUICK_PROMPTS}
            keyExtractor={(p, i) => `prompt_${i}`}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={[styles.promptChip, { backgroundColor: theme.surfaceTint2, borderColor: theme.borderTint || theme.border }]}
                onPress={() => handleSend(item)}
              >
                <Text style={[styles.promptChipText, { color: theme.accentStrong }]}>{item}</Text>
              </TouchableOpacity>
            )}
            contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}
          />
        </View>
      )}

      {/* Messages List */}
      <FlatList
        ref={flatListRef}
        data={messages}
        keyExtractor={(item, index) => `${item.id}_${index}`}
        renderItem={renderMessage}
        contentContainerStyle={styles.messagesList}
        scrollEventThrottle={16}
        onScroll={(e) => {
          const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
          isNearBottomRef.current =
            layoutMeasurement.height + contentOffset.y >= contentSize.height - 100;
        }}
      />

      {loading && (
        <View style={styles.typingIndicator}>
          <ActivityIndicator size="small" color={theme.accentStrong} />
          <Text style={[styles.typingText, { color: theme.textSecondary }]}>Mentor yanıt hazırlıyor...</Text>
        </View>
      )}

      {/* Message Input Bar */}
      <View style={[styles.inputBar, { backgroundColor: theme.surfaceTint2, borderTopColor: theme.borderTint || theme.border }]}>
        <TextInput
          style={[styles.textInput, { backgroundColor: theme.inputBg, borderColor: theme.borderTint || theme.border, borderWidth: 1, color: theme.textPrimary }]}
          placeholder="İngilizce bir cümle yaz veya soru sor..."
          placeholderTextColor={theme.textMuted}
          value={inputText}
          onChangeText={setInputText}
          multiline
        />

        <TouchableOpacity
          style={[
            styles.sendBtn,
            { backgroundColor: inputText.trim() ? theme.accent : theme.surfaceDisabled },
          ]}
          onPress={() => handleSend()}
          disabled={!inputText.trim()}
        >
          <Ionicons name="send" size={18} color={inputText.trim() ? theme.onAccent : theme.textDisabled} />
        </TouchableOpacity>
      </View>

      {/* AI Settings Modal */}
      <Modal visible={settingsModal} transparent animationType="slide">
        <View style={[styles.modalOverlay, theme?.isLight && { backgroundColor: 'rgba(15, 23, 42, 0.45)' }]}>
          <View style={[styles.modalSheet, { backgroundColor: theme.modalSurface, borderColor: theme.borderStrong || theme.borderTint }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>AI Mentor Yapılandırması</Text>
              <TouchableOpacity onPress={() => setSettingsModal(false)}>
                <Ionicons name="close" size={22} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>

            <Text style={[styles.modalSub, { color: theme.textSecondary }]}>
              Canlı LLM motorunu veya dahili akıllı simülatörü yapılandırın.
            </Text>

            {/* Model Selector */}
            <Text style={[styles.settingLabel, { color: theme.textPrimary }]}>Yapay Zeka Modeli:</Text>
            <View style={styles.optionsWrap}>
              {[
                { id: 'built-in', name: 'Dahili Akıllı Motor (Ücretsiz / Hızlı)' },
                { id: 'groq/llama-3.3-70b', name: 'Groq LLaMA 3.3 (Ultra Hızlı)' },
                { id: 'google/gemini-2.5-flash', name: 'Google Gemini Flash' }
              ].map(m => (
                <TouchableOpacity
                  key={m.id}
                  style={[
                    styles.optionItem,
                    { backgroundColor: theme.surfaceTint1, borderColor: theme.borderTint || theme.border },
                    selectedModel === m.id && { backgroundColor: theme.surfaceTint2, borderColor: theme.accent },
                  ]}
                  onPress={() => setSelectedModel(m.id)}
                >
                  <Text
                    style={[
                      styles.optionItemText,
                      { color: theme.textPrimary },
                      selectedModel === m.id && { color: theme.accentStrong, fontWeight: '800' },
                    ]}
                  >
                    {m.name}
                  </Text>
                  {selectedModel === m.id && <Ionicons name="checkmark" size={16} color={theme.accentStrong} />}
                </TouchableOpacity>
              ))}
            </View>

            {/* API Key */}
            <Text style={[styles.settingLabel, { marginTop: 14, color: theme.textPrimary }]}>Özel API Anahtarı (Opsiyonel):</Text>
            <TextInput
              style={[styles.apiKeyInput, { backgroundColor: theme.inputBg, borderColor: theme.borderTint || theme.border, color: theme.textPrimary }]}
              placeholder="gsk_... veya AIzaSy..."
              placeholderTextColor={theme.textMuted}
              value={apiKey}
              onChangeText={setApiKey}
              secureTextEntry
            />

            <TouchableOpacity
              style={[styles.saveSettingsBtn, { backgroundColor: theme.accent }]}
              onPress={() => setSettingsModal(false)}
            >
              <Text style={[styles.saveSettingsBtnText, { color: theme.onAccent }]}>Kaydet & Kapat</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <WordLookupModal
        visible={lookupState.visible}
        word={lookupState.word}
        contextSentence={lookupState.context}
        onClose={() => setLookupState({ visible: false, word: '', context: '' })}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#090d16',
  },
  settingsIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickPromptsWrap: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.06)',
  },
  promptChip: {
    backgroundColor: 'rgba(30, 41, 59, 0.8)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
  },
  promptChipText: {
    color: '#38bdf8',
    fontSize: 12,
    fontWeight: '500',
  },
  messagesList: {
    padding: 16,
    gap: 12,
  },
  bubbleWrap: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    maxWidth: '85%',
  },
  bubbleWrapMe: {
    alignSelf: 'flex-end',
  },
  bubbleWrapPartner: {
    alignSelf: 'flex-start',
  },
  partnerAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#4f46e5',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  bubble: {
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  bubbleMe: {
    backgroundColor: '#4338ca',
    borderBottomRightRadius: 4,
  },
  bubblePartner: {
    backgroundColor: 'rgba(30, 41, 59, 0.9)',
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  bubbleText: {
    fontSize: 14,
    lineHeight: 20,
  },
  bubbleTextMe: {
    color: '#ffffff',
  },
  bubbleTextPartner: {
    color: '#f8fafc',
  },
  bubbleFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
    marginTop: 4,
  },
  bubbleTime: {
    fontSize: 10,
    color: 'rgba(255, 255, 255, 0.5)',
  },
  speakBtn: {
    padding: 2,
  },
  typingIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  typingText: {
    fontSize: 12,
    color: '#94a3b8',
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    backgroundColor: 'rgba(15, 23, 42, 0.95)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    gap: 10,
  },
  textInput: {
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
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#4f46e5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    opacity: 0.5,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#0f172a',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 20,
    paddingBottom: 36,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#ffffff',
  },
  modalSub: {
    fontSize: 12,
    color: '#94a3b8',
    marginBottom: 16,
  },
  settingLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#cbd5e1',
    marginBottom: 8,
  },
  optionsWrap: {
    gap: 8,
  },
  optionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(30, 41, 59, 0.7)',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  optionItemActive: {
    borderColor: '#38bdf8',
    backgroundColor: 'rgba(56, 189, 248, 0.15)',
  },
  optionItemText: {
    fontSize: 13,
    color: '#94a3b8',
    fontWeight: '500',
  },
  optionItemTextActive: {
    color: '#ffffff',
    fontWeight: '700',
  },
  apiKeyInput: {
    backgroundColor: 'rgba(30, 41, 59, 0.7)',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: '#ffffff',
    fontSize: 13,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  saveSettingsBtn: {
    backgroundColor: '#4f46e5',
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 20,
  },
  saveSettingsBtnText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 14,
  },
});

