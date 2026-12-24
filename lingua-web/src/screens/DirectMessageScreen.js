// src/screens/DirectMessageScreen.js - 1-on-1 Human Chat (Profile Tap, Report Icon, Large Photo Support, Modern Alerts)
import React, { useState, useEffect, useRef } from 'react';
import {
  Alert,
  AppState,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Image,
  Keyboard,
  Modal,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import {
  useAudioRecorder,
  useAudioRecorderState,
  createAudioPlayer,
  setAudioModeAsync,
  RecordingPresets,
  requestRecordingPermissionsAsync
} from 'expo-audio';
import * as FileSystem from 'expo-file-system/legacy';
import { useAuth } from '../context/AuthContext';
import { useNav } from '../context/NavigationContext';
import Api from '../services/api';
import FirebaseService, { getCachedUserInfoSync, checkDmSignal } from '../services/firebaseService';
import Storage from '../services/storage';
import AIService from '../services/aiService';
import { speakWord } from '../services/speech';
import { checkVoiceboxAvailable } from '../services/voiceConsent';
import ProBadge from '../components/ProBadge';
import ProAuraBackground from '../components/ProAuraBackground';
import ModernAlertModal from '../components/ModernAlertModal';
import LanguageToggle from '../components/LanguageToggle';
import TappableText from '../components/TappableText';
import WordLookupModal from '../components/WordLookupModal';
import ListeningVoicePicker from '../components/ListeningVoicePicker';
import { SpotlightOverlay, measureRectInWindow } from '../components/SpotlightTour';
import { getUserAvatar, setCachedUserAvatar } from '../utils/avatar';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';

const formatAudioDuration = (sec = 0) => {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem < 10 ? '0' : ''}${rem}`;
};

import { useIsDesktop } from '../hooks/useWebLayout';
import CameraDialog from '../web/CameraDialog';
import ConversationPane from '../web/pages/ConversationPane';

const REPORT_REASONS = [
  { id: 'spam', label: 'Spam veya istenmeyen reklam' },
  { id: 'harassment', label: 'Taciz veya hakaret içeren dil' },
  { id: 'hate_speech', label: 'Nefret söylemi veya ayrımcılık' },
  { id: 'sexual_content', label: 'Uygunsuz / müstehcen içerik' },
  { id: 'scam', label: 'Dolandırıcılık veya şüpheli bağlantı' },
  { id: 'impersonation', label: 'Sahte profil veya taklit' },
  { id: 'inappropriate', label: 'Topluluk kurallarına aykırı davranış' },
  { id: 'other', label: 'Diğer' },
];

export default function DirectMessageScreen({ onLatest } = {}) {
  const { user, isPro } = useAuth();
  const { t, nativeLang, effectiveUiLang } = useLanguage();
  const { getPageTheme } = useTheme();
  const theme = getPageTheme('DirectMessage');
  const isLightTheme = Boolean(theme?.isLight);
  const { screenParams, navigate, goBack } = useNav();
  const insets = useSafeAreaInsets();
  const partner = screenParams?.partner || 'User';
  const isDesktop = useIsDesktop(); // [web]
  const [cameraOpen, setCameraOpen] = useState(false);

  const [messages, setMessages] = useState([]);
  const [visibleCount, setVisibleCount] = useState(25);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const loadingOlderRef = useRef(false);
  const [partnerInfo, setPartnerInfo] = useState(null);
  const [partnerPresence, setPartnerPresence] = useState({ rawOnline: false, lastActiveAt: 0 });
  const [nowTick, setNowTick] = useState(Date.now());
  const [inputText, setInputText] = useState('');
  const [lookupState, setLookupState] = useState({ visible: false, word: '', context: '' });
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  const [previewImageUri, setPreviewImageUri] = useState(null);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [playingMsgId, setPlayingMsgId] = useState(null);
  const [supportModeType, setSupportModeType] = useState('off'); // 'off' | 'ai' | 'clone'
  const normalizePilotHandle = (v) =>
    String(v || '')
      .trim()
      .replace(/İ/g, 'I')
      .replace(/ı/g, 'i')
      .toLowerCase()
      .replace(/[\s_.-]+/g, '');
  const isVoiceClonePilotPair =
    [normalizePilotHandle(user?.username), normalizePilotHandle(partner)]
      .sort()
      .join(':') === 'elifece:mustafa';
  const supportMode = supportModeType !== 'off';
  const cloneVoiceActive = isVoiceClonePilotPair && supportModeType === 'clone';
  const [supportBusy, setSupportBusy] = useState(false);
  const [supportPopupVisible, setSupportPopupVisible] = useState(false);
  const [voiceboxAvailable, setVoiceboxAvailable] = useState(null); // null = unknown, true/false

  const refreshVoiceboxAvailability = async (forceRefresh = false) => {
    if (!isPro || !isVoiceClonePilotPair) return;
    try {
      const res = await checkVoiceboxAvailable(forceRefresh);
      setVoiceboxAvailable(Boolean(res?.available));
      if (!res?.available && supportModeType === 'clone') {
        setSupportModeType('ai');
      }
    } catch (_) {
      setVoiceboxAvailable(false);
    }
  };

  useEffect(() => {
    if (isPro && isVoiceClonePilotPair) {
      refreshVoiceboxAvailability(false);
    } else {
      setVoiceboxAvailable(null);
    }
  }, [isPro, isVoiceClonePilotPair, partner]);

  useEffect(() => {
    if (supportPopupVisible && isPro && isVoiceClonePilotPair) {
      refreshVoiceboxAvailability(true);
    }
  }, [supportPopupVisible, isPro, isVoiceClonePilotPair]);
  const [translatedMap, setTranslatedMap] = useState({});
  const [translatingId, setTranslatingId] = useState(null);
  const [audioTranscriptMap, setAudioTranscriptMap] = useState({});
  const [transcribingAudioId, setTranscribingAudioId] = useState(null);
  const [audioTranslatedMap, setAudioTranslatedMap] = useState({});
  const [translatingAudioId, setTranslatingAudioId] = useState(null);

  // Modern Modals: Photo Source Picker, Report User Modal, Generic Alert
  const [photoSourceModal, setPhotoSourceModal] = useState(false);
  const [reportModalVisible, setReportModalVisible] = useState(false);
  const [selectedReportReason, setSelectedReportReason] = useState(REPORT_REASONS[0].id);
  const [reportNote, setReportNote] = useState('');
  const [reportingBusy, setReportingBusy] = useState(false);
  const [isPartnerBlocked, setIsPartnerBlocked] = useState(false);
  const [alertModal, setAlertModal] = useState({
    visible: false,
    title: '',
    message: '',
    icon: 'information-circle-outline',
    iconColor: '#38bdf8',
  });

  const showModernAlert = (title, message, icon = 'information-circle-outline', iconColor = '#38bdf8') => {
    setAlertModal({ visible: true, title, message, icon, iconColor });
  };

  const flatListRef = useRef();
  const isNearBottomRef = useRef(true);
  const didInitialScrollRef = useRef(false);
  const prevMsgCountRef = useRef(0);
  const lastSyncedAtRef = useRef(0);
  const lastSafetySyncRef = useRef(0);
  const forceScrollNextRef = useRef(false);
  const mediaLoadingIdsRef = useRef(new Set());

  const ensureMessageMedia = async (item) => {
    if (!item) return null;
    if (item.mediaData) return item.mediaData;
    const msgId = String(item.id || '').trim();
    if (!msgId || mediaLoadingIdsRef.current.has(msgId)) return null;
    mediaLoadingIdsRef.current.add(msgId);
    try {
      const myName = user?.username || 'User';
      const pairId = item.pairId || [myName, partner].sort().join('___');
      const fetched = await FirebaseService.fetchMessageMedia(msgId, pairId, item.sender, item.receiver);
      if (fetched) {
        setMessages((prev) => prev.map((m) => (String(m.id) === msgId ? { ...m, mediaData: fetched } : m)));
        return fetched;
      }
      return null;
    } finally {
      mediaLoadingIdsRef.current.delete(msgId);
    }
  };

  // [web] The list beside the chat shows the newest message without another database read.
  useEffect(() => {
    const newest = messages[messages.length - 1];
    if (newest && !loading) onLatest?.(partner, newest);
  }, [messages, loading]);

  const hydrateRecentMedia = (list = []) => {
    const missing = (list || [])
      .filter((m) => m?.id && !m?.mediaData && (m.messageType === 'image' || m.messageType === 'audio'))
      .slice(-6)
      .reverse();
    if (missing.length === 0) return;
    (async () => {
      for (const m of missing) {
        await ensureMessageMedia(m);
      }
    })();
  };
  const playbackPlayerRef = useRef(null);
  const playbackSubRef = useRef(null);
  const voiceTimerRef = useRef(null);
  const voiceBusyRef = useRef(false);
  const diamondBtnRef = useRef(null);
  const [dmSpotSteps, setDmSpotSteps] = useState([]);
  const [dmSpotVisible, setDmSpotVisible] = useState(false);

  useEffect(() => {
    let active = true;
    Storage.get('@lingua_dm_spotlight_done_v1', false)
      .then((done) => {
        if (!active || done) return;
        setTimeout(async () => {
          if (!active) return;
          const rect = await measureRectInWindow(diamondBtnRef.current);
          if (!active || !rect) return;
          setDmSpotSteps([
            {
              key: 'dm_diamond',
              icon: 'diamond',
              label: t('spotDiamondLabel'),
              tip: t('spotDiamondTip'),
              accent: theme.accentStrong || '#38bdf8',
              rect,
              placement: 'above',
            },
          ]);
          setDmSpotVisible(true);
        }, 550);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const recorder = useAudioRecorder({
    ...RecordingPresets.HIGH_QUALITY,
    sampleRate: 16000,
    numberOfChannels: 1,
    bitRate: 24000,
    isMeteringEnabled: false,
  });
  const recorderState = useAudioRecorderState(recorder, 200);

  const markConversationSeen = async (msgList = messages) => {
    try {
      const myName = (user?.username || 'User').trim().toLowerCase();
      const pairId = [user?.username || 'User', partner].sort().join('___');
      const incoming = (msgList || []).filter(
        (m) => String(m.sender || '').toLowerCase() === partner.toLowerCase()
      );
      const lastIncoming = incoming[incoming.length - 1];
      const seenMapKey = `@dm_seen_${myName}`;
      const seenMap = (await Storage.get(seenMapKey, {})) || {};
      seenMap[pairId] = {
        seenAt: new Date().toISOString(),
        seenCount: incoming.length,
        lastMsgId: lastIncoming?.id || lastIncoming?.createdAt || '',
      };
      await Storage.set(seenMapKey, seenMap);
    } catch (_) {}
  };

  const stopActivePlayback = () => {
    try {
      if (playbackSubRef.current) {
        playbackSubRef.current.remove();
        playbackSubRef.current = null;
      }
    } catch (_) { }
    try {
      if (playbackPlayerRef.current) {
        playbackPlayerRef.current.remove();
        playbackPlayerRef.current = null;
      }
    } catch (_) { }
    setPlayingMsgId(null);
  };

  useEffect(() => {
    return () => {
      stopActivePlayback();
      if (voiceTimerRef.current) clearInterval(voiceTimerRef.current);
      try {
        recorder.stop();
      } catch (_) { }
    };
  }, []);

  useEffect(() => {
    const showSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      () => setIsKeyboardVisible(true)
    );
    const hideSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => setIsKeyboardVisible(false)
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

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

  useEffect(() => {
    didInitialScrollRef.current = false;
    isNearBottomRef.current = true;
    prevMsgCountRef.current = 0;
    forceScrollNextRef.current = false;
    loadingOlderRef.current = false;
    setLoadingOlder(false);
    setVisibleCount(25);
    stopActivePlayback();
    loadChatMessages();

    const interval = setInterval(() => {
      if (AppState.currentState === 'active') {
        syncMessagesSilently();
      }
    }, 18000);

    const unsubscribePresence = Api.subscribeUserPresence(partner, (p) => {
      setPartnerPresence({
        rawOnline: Boolean(p.rawOnline),
        lastActiveAt: p.lastActiveAt || 0,
      });
      if (p.userData) {
        setPartnerInfo((prev) => ({ ...(prev || {}), ...p.userData }));
      }
    });

    const presenceTick = setInterval(() => {
      setNowTick(Date.now());
    }, 15000);

    return () => {
      clearInterval(interval);
      clearInterval(presenceTick);
      if (unsubscribePresence) unsubscribePresence();
    };
  }, [partner]);

  const loadChatMessages = async () => {
    const myName = user?.username || 'User';
    let cachedPartner = null;
    try {
      cachedPartner = typeof getCachedUserInfoSync === 'function' ? getCachedUserInfoSync(partner) : null;
    } catch (_) {}
    if (cachedPartner) {
      setPartnerInfo((prev) => prev || cachedPartner);
    }
    let showedCache = false;
    try {
      const cachedMsgs = await FirebaseService.getCachedMessages(myName, partner);
      const cleanCached = (cachedMsgs || []).filter(
        (m) =>
          m.id !== 'welcome' &&
          !String(m.content || '').includes('Welcome to our English learning session')
      );
      if (cleanCached.length > 0) {
        setMessages(cleanCached);
        setLoading(false);
        showedCache = true;
      }
    } catch (_) {}
    if (!showedCache) setLoading(true);
    try {
      const [history, pInfo, blockedInfo] = await Promise.all([
        Api.getMessages(myName, partner),
        Api.getUserInfo(partner),
        Api.getBlockedUsers(),
      ]);
      const blockedNow = Boolean(
        blockedInfo?.usernames?.has(String(partner || '').toLowerCase()) ||
          (pInfo?.firebaseUid && blockedInfo?.uids?.has(String(pInfo.firebaseUid)))
      );
      setIsPartnerBlocked(blockedNow);
      const partnerHidden = Boolean(pInfo?.contentHidden);
      if (pInfo) {
        if (pInfo.profilePic) {
          setCachedUserAvatar(partner, pInfo.profilePic);
        }
        setPartnerInfo(pInfo);
      }
      const cleanHistory = (history || []).filter(
        (m) =>
          m.id !== 'welcome' &&
          !String(m.content || '').includes('Welcome to our English learning session') &&
          (!(blockedNow || partnerHidden) || String(m.sender || '').toLowerCase() === myName.toLowerCase())
      );
      if (cleanHistory.length > 0) {
        cleanHistory.forEach(m => {
          if (m.senderPic && m.sender) {
            setCachedUserAvatar(m.sender, m.senderPic);
          }
        });
      }
      if (cleanHistory.length > 0 || blockedNow || partnerHidden || !showedCache) {
        setMessages(cleanHistory);
        hydrateRecentMedia(cleanHistory);
      }
      const nowSync = Date.now();
      lastSyncedAtRef.current = nowSync;
      lastSafetySyncRef.current = nowSync;
      if (cleanHistory.length > 0) {
        await markConversationSeen(cleanHistory);
      }
    } catch (e) {
      console.warn('DirectMessage load error:', e);
    } finally {
      setLoading(false);
    }
  };

  const syncMessagesSilently = async () => {
    const myName = user?.username || 'User';
    try {
      const pairId = [myName, partner].sort().join('___');
      const sig = await checkDmSignal({ pairId });
      if (
        sig?.ok &&
        sig.pairTs <= lastSyncedAtRef.current &&
        Date.now() - lastSafetySyncRef.current < 150000
      ) {
        return;
      }
      const history = await Api.getMessages(myName, partner, { silent: true });
      const nowSync = Date.now();
      lastSyncedAtRef.current = nowSync;
      lastSafetySyncRef.current = nowSync;
      const blockedNow = isPartnerBlocked;
      const partnerHidden = Boolean(partnerInfo?.contentHidden);
      const cleanHistory = (history || []).filter(
        (m) =>
          m.id !== 'welcome' &&
          !String(m.content || '').includes('Welcome to our English learning session') &&
          (!(blockedNow || partnerHidden) || String(m.sender || '').toLowerCase() === myName.toLowerCase())
      );
      if (cleanHistory.length > 0 || blockedNow || partnerHidden) {
        setMessages(cleanHistory);
        hydrateRecentMedia(cleanHistory);
      }
      if (cleanHistory.length > 0) {
        await markConversationSeen(cleanHistory);
      }
    } catch (e) {
      // silent
    }
  };

  const handleSend = async () => {
    const rawText = inputText.trim();
    if (!rawText || sending || supportBusy) return;

    const myName = user?.username || 'User';
    setInputText('');

    let finalText = rawText;
    const supportTargetLang = nativeLang === 'en' ? 'tr' : 'en';
    if (isPro && supportMode) {
      setSupportBusy(true);
      try {
        finalText = await AIService.convertToNaturalEnglish(rawText, supportTargetLang);
      } catch (_) {
        finalText = rawText;
      } finally {
        setSupportBusy(false);
      }
    }

    const tempMsg = {
      id: Date.now().toString(),
      sender: myName,
      receiver: partner,
      messageType: 'text',
      content: finalText,
      createdAt: new Date().toISOString()
    };

    forceScrollNextRef.current = true;
    isNearBottomRef.current = true;
    setMessages(prev => [...prev, tempMsg]);
    setSending(true);

    try {
      await Api.sendMessage(myName, partner, finalText);
      const updated = await Api.getMessages(myName, partner);
      if (updated && updated.length > 0) {
        const clean = updated.filter(
          (m) =>
            m.id !== 'welcome' &&
            !String(m.content || '').includes('Welcome to our English learning session')
        );
        setMessages(clean);
        await markConversationSeen(clean);
      }
    } catch (err) {
      console.warn('Direct message send error:', err);
    } finally {
      setSending(false);
    }
  };

  const sendImageBase64 = async (asset) => {
    let b64 = asset?.base64 || '';
    if (!b64 && asset?.uri) {
      try {
        b64 = await FileSystem.readAsStringAsync(asset.uri, {
          encoding: FileSystem.EncodingType?.Base64 || 'base64',
        });
      } catch (_) {}
    }
    if (!b64) return;

    // Allow high-resolution gallery photos up to ~6MB base64; if larger, still send safely via local/compressed stream
    const myName = user?.username || 'User';
    const dataUri = `data:image/jpeg;base64,${b64}`;
    const label = t('photoMessageLabel');
    const tempMsg = {
      id: Date.now().toString(),
      sender: myName,
      receiver: partner,
      messageType: 'image',
      content: label,
      mediaData: dataUri,
      createdAt: new Date().toISOString()
    };
    forceScrollNextRef.current = true;
    isNearBottomRef.current = true;
    setMessages(prev => [...prev, tempMsg]);
    setSending(true);
    try {
      await Api.sendMessage(myName, partner, label, {
        messageType: 'image',
        mediaData: dataUri,
      });
      const updated = await Api.getMessages(myName, partner);
      if (updated && updated.length > 0) {
        setMessages(
          updated.filter(
            (m) =>
              m.id !== 'welcome' &&
              !String(m.content || '').includes('Welcome to our English learning session')
          )
        );
      }
    } catch (err) {
      console.warn('Photo send error:', err);
    } finally {
      setSending(false);
    }
  };

  const handleLaunchCamera = async () => {
    setPhotoSourceModal(false);
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      showModernAlert('Camera Permission', t('cameraPermDenied'), 'camera-outline', '#f59e0b');
      return;
    }
    const res = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.22,
      base64: true,
    });
    if (!res.canceled && res.assets?.[0]) {
      await sendImageBase64(res.assets[0]);
    }
  };

  const handleLaunchGallery = async () => {
    setPhotoSourceModal(false);
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      showModernAlert('Gallery Permission', t('galleryPermDenied'), 'images-outline', '#f59e0b');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.22,
      base64: true,
    });
    if (!res.canceled && res.assets?.[0]) {
      await sendImageBase64(res.assets[0]);
    }
  };

  const handlePickPhoto = () => {
    if (sending || isRecordingVoice) return;
    setPhotoSourceModal(true);
  };

  const handleSubmitReport = async () => {
    setReportingBusy(true);
    try {
      const myName = user?.username || 'User';
      const pairId = [myName, partner].sort().join('___');
      const lastPartnerMsg = [...messages]
        .reverse()
        .find((m) => String(m.sender || '').toLowerCase() === String(partner || '').toLowerCase());

      const res = await Api.reportUser({
        reporter: myName,
        targetUsername: partner,
        reportedUid: partnerInfo?.firebaseUid || '',
        chatId: pairId,
        messageId: lastPartnerMsg?.id || null,
        reason: selectedReportReason,
        note: reportNote.trim(),
      });
      setReportModalVisible(false);
      setReportNote('');

      if (res?.success) {
        if (res.autoHidden) {
          setPartnerInfo((prev) => ({ ...(prev || {}), contentHidden: true }));
          setMessages((prev) =>
            prev.filter((m) => String(m.sender || '').toLowerCase() === myName.toLowerCase())
          );
        }
        showModernAlert(
          'Şikayet Alındı',
          res.message || 'Şikayetin alındı, inceleyeceğiz.',
          'shield-checkmark-outline',
          '#34d399'
        );
      } else if (res?.duplicate) {
        showModernAlert(
          'Zaten Şikayet Edildi',
          res.error || 'Bu kullanıcıyı zaten şikayet ettiniz. Şikayetiniz inceleme sırasındadır.',
          'information-circle-outline',
          '#f59e0b'
        );
      } else {
        showModernAlert(
          'Şikayet Gönderilemedi',
          res?.error || 'Şikayet gönderilirken bir sorun oluştu. Lütfen tekrar deneyin.',
          'alert-circle-outline',
          '#fb7185'
        );
      }
    } finally {
      setReportingBusy(false);
    }
  };

  const handleToggleBlockPartner = async () => {
    const myName = user?.username || 'User';
    if (isPartnerBlocked) {
      await Api.unblockUser({
        blockedUid: partnerInfo?.firebaseUid || '',
        blockedUsername: partner,
      });
      setIsPartnerBlocked(false);
      setReportModalVisible(false);
      loadChatMessages();
      showModernAlert(
        'Engel Kaldırıldı',
        `@${partner} kullanıcısının engeli kaldırıldı.`,
        'checkmark-circle-outline',
        '#34d399'
      );
    } else {
      await Api.blockUser({
        blockedUid: partnerInfo?.firebaseUid || '',
        blockedUsername: partner,
      });
      setIsPartnerBlocked(true);
      setReportModalVisible(false);
      setMessages((prev) =>
        prev.filter((m) => String(m.sender || '').toLowerCase() === myName.toLowerCase())
      );
      showModernAlert(
        'Kullanıcı Engellendi',
        `@${partner} engellendi. Bu kullanıcının mesajları artık gösterilmeyecek.`,
        'ban-outline',
        '#fb7185'
      );
    }
  };

  const handleStartVoice = async () => {
    if (voiceBusyRef.current || isRecordingVoice || sending) return;
    voiceBusyRef.current = true;
    try {
      stopActivePlayback();
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        showModernAlert('Microphone Permission', t('micPermissionDenied'), 'mic-off-outline', '#f59e0b');
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setRecordingSeconds(0);
      setIsRecordingVoice(true);
      if (voiceTimerRef.current) clearInterval(voiceTimerRef.current);
      voiceTimerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => {
          const next = prev + 1;
          if (next >= 60) {
            handleSendVoice(next);
          }
          return next;
        });
      }, 1000);
    } catch (err) {
      console.warn('DM voice start error:', err);
    } finally {
      voiceBusyRef.current = false;
    }
  };

  const handleCancelVoice = async () => {
    if (voiceTimerRef.current) clearInterval(voiceTimerRef.current);
    setIsRecordingVoice(false);
    setRecordingSeconds(0);
    try {
      if (recorderState.isRecording) await recorder.stop();
    } catch (_) { }
  };

  const handleSendVoice = async (forcedSec = null) => {
    if (voiceBusyRef.current) return;
    voiceBusyRef.current = true;
    if (voiceTimerRef.current) clearInterval(voiceTimerRef.current);
    const dur = Math.max(1, Number(forcedSec ?? recordingSeconds) || 1);
    setIsRecordingVoice(false);
    setRecordingSeconds(0);

    try {
      await recorder.stop();
      await new Promise((r) => setTimeout(r, 150));
      const audioUri = recorder.uri;
      if (!audioUri) return;

      const myName = user?.username || 'User';
      if (isPro && supportMode) {
        if (cloneVoiceActive) {
          const vb = await checkVoiceboxAvailable(true);
          setVoiceboxAvailable(Boolean(vb?.available));
          if (!vb?.available) {
            Alert.alert(
              effectiveUiLang === 'tr' ? 'Ses Klonu Not Available' : 'Voice Clone Not Available',
              effectiveUiLang === 'tr'
                ? 'Mac terminalindeki Voicebox servisi şu an açık değil. Ses klonlama için Mac terminalinde Voicebox ve tüneli başlatın (veya AI Ses modunu seçin).'
                : 'Voicebox is currently offline in the Mac terminal. Start Voicebox and tunnel on your Mac or switch to AI Voice.'
            );
            return;
          }
        }
        setSupportBusy(true);
        try {
          const inferredMime = String(audioUri).toLowerCase().endsWith('.m4a')
            ? 'audio/m4a'
            : String(audioUri).toLowerCase().endsWith('.3gp')
            ? 'audio/3gpp'
            : 'audio/mp4';
          const conv = await AIService.convertVoiceToEnglishAudio(
            audioUri,
            inferredMime,
            'auto',
            {
              voiceMode: cloneVoiceActive ? 'clone' : 'ai',
              speakerUsername: myName,
              partnerUsername: partner,
            }
          );
          if (conv?.ok && conv?.audioBase64) {
            if (cloneVoiceActive && conv.cloned === false && conv.cloneError) {
              const lowerErr = String(conv.cloneError).toLowerCase();
              const isAudioSampleErr =
                lowerErr.includes('quiet') ||
                lowerErr.includes('silent') ||
                lowerErr.includes('short') ||
                lowerErr.includes('minimum');
              Alert.alert(
                effectiveUiLang === 'tr' ? 'Ses Klonu Yedek Moda Geçti' : 'Voice Clone Fallback',
                isAudioSampleErr
                  ? effectiveUiLang === 'tr'
                    ? 'Ses kaydı klonlama için çok kısık/sessiz veya kısa algılandı (mikrofona yakın en az 3 sn net konuşun). Mesaj yapay zeka sesiyle gönderildi.'
                    : 'Audio recording was too quiet or short to clone (speak clearly near the mic for 3+ seconds). Sent with AI voice.'
                  : effectiveUiLang === 'tr'
                  ? `Voicebox yanıt vermedi (${conv.cloneError}), mesaj yapay zeka sesiyle gönderildi.`
                  : `Voicebox was unavailable (${conv.cloneError}); sent with AI voice.`
              );
            }
            const label = t('voiceMessageLabel');
            const tempMsg = {
              id: Date.now().toString(),
              sender: myName,
              receiver: partner,
              messageType: 'audio',
              content: label,
              mediaData: conv.audioBase64,
              audioDurationSec: dur,
              createdAt: new Date().toISOString()
            };
            forceScrollNextRef.current = true;
            isNearBottomRef.current = true;
            setMessages(prev => [...prev, tempMsg]);
            setSending(true);
            await Api.sendMessage(myName, partner, label, {
              messageType: 'audio',
              mediaData: conv.audioBase64,
              audioDurationSec: dur,
            });
            const updated = await Api.getMessages(myName, partner);
            if (updated && updated.length > 0) {
              setMessages(
                updated.filter(
                  (m) =>
                    m.id !== 'welcome' &&
                    !String(m.content || '').includes('Welcome to our English learning session')
                )
              );
            }
            return;
          } else if (conv?.ok && conv?.englishText) {
            forceScrollNextRef.current = true;
            isNearBottomRef.current = true;
            setMessages(prev => [...prev, {
              id: Date.now().toString(),
              sender: myName,
              receiver: partner,
              messageType: 'text',
              content: conv.englishText,
              createdAt: new Date().toISOString()
            }]);
            setSending(true);
            await Api.sendMessage(myName, partner, conv.englishText);
            return;
          } else {
            Alert.alert(
              effectiveUiLang === 'tr' ? 'Ses Çevrilemedi' : 'Voice Translation Failed',
              effectiveUiLang === 'tr'
                ? 'Ses kaydı algılanamadı veya İngilizceye çevrilemedi. Lütfen mikrofona daha net konuşup tekrar deneyin.'
                : 'Could not transcribe or translate your voice message. Please speak clearly and try again.'
            );
            return;
          }
        } finally {
          setSupportBusy(false);
        }
      }

      const base64Audio = await FileSystem.readAsStringAsync(audioUri, {
        encoding: FileSystem.EncodingType?.Base64 || 'base64',
      });
      if (!base64Audio) return;

      const label = t('voiceMessageLabel');
      const tempMsg = {
        id: Date.now().toString(),
        sender: myName,
        receiver: partner,
        messageType: 'audio',
        content: label,
        mediaData: base64Audio,
        audioDurationSec: dur,
        createdAt: new Date().toISOString()
      };
      forceScrollNextRef.current = true;
      isNearBottomRef.current = true;
      setMessages(prev => [...prev, tempMsg]);
      setSending(true);
      await Api.sendMessage(myName, partner, label, {
        messageType: 'audio',
        mediaData: base64Audio,
        audioDurationSec: dur,
      });
      const updated = await Api.getMessages(myName, partner);
      if (updated && updated.length > 0) {
        setMessages(
          updated.filter(
            (m) =>
              m.id !== 'welcome' &&
              !String(m.content || '').includes('Welcome to our English learning session')
          )
        );
      }
    } catch (err) {
      console.warn('DM voice send error:', err);
    } finally {
      setSending(false);
      voiceBusyRef.current = false;
    }
  };

  const handlePlayAudioMsg = async (item) => {
    const msgId = item.id || `${item.createdAt}_${item.sender}`;
    if (playingMsgId === msgId) {
      stopActivePlayback();
      return;
    }
    stopActivePlayback();
    const resolvedMedia = item.mediaData || (await ensureMessageMedia(item));
    if (!resolvedMedia) return;

    try {
      const baseDir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
      if (!baseDir) return;
      const safeId = String(msgId).replace(/[^a-zA-Z0-9_-]/g, '');
      const rawMedia = String(resolvedMedia);
      const isWav =
        rawMedia.startsWith('data:audio/wav') ||
        rawMedia.replace(/^data:audio\/[^;]+;base64,/, '').startsWith('UklGR');
      const isMp3 =
        rawMedia.startsWith('data:audio/mpeg') ||
        rawMedia.startsWith('data:audio/mp3');
      const cleanBase64 = rawMedia.replace(/^data:audio\/[^;]+;base64,/, '');
      const fileUri = `${baseDir}dm_audio_${safeId}.${isWav ? 'wav' : isMp3 ? 'mp3' : 'm4a'}`;
      await FileSystem.writeAsStringAsync(fileUri, cleanBase64, {
        encoding: FileSystem.EncodingType?.Base64 || 'base64',
      });
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      const player = createAudioPlayer({ uri: fileUri });
      playbackPlayerRef.current = player;
      setPlayingMsgId(msgId);
      playbackSubRef.current = player.addListener('playbackStatusUpdate', (status) => {
        if (status?.didJustFinish) {
          stopActivePlayback();
        }
      });
      player.play();
    } catch (err) {
      console.warn('DM audio playback error:', err);
      stopActivePlayback();
    }
  };

  const openPartnerProfile = () => {
    navigate('OtherProfile', { targetUsername: partner });
  };

  const handleTranscribeAudio = async (item, msgId) => {
    if (audioTranscriptMap[msgId] || transcribingAudioId === msgId) return;
    setTranscribingAudioId(msgId);
    try {
      const mediaUri = item.mediaData || (await ensureMessageMedia(item));
      if (!mediaUri) return;
      const res = await AIService.transcribeAudio(mediaUri);
      if (res?.ok && res?.transcript) setAudioTranscriptMap((p) => ({ ...p, [msgId]: res.transcript }));
    } catch (_) {
    } finally {
      setTranscribingAudioId(null);
    }
  };

  const handleTranslateAudio = async (item, msgId) => {
    if (audioTranslatedMap[msgId] || translatingAudioId === msgId) return;
    setTranslatingAudioId(msgId);
    try {
      let sourceText = audioTranscriptMap[msgId];
      if (!sourceText) {
        const mediaUri = item.mediaData || (await ensureMessageMedia(item));
        if (!mediaUri) return;
        const stt = await AIService.transcribeAudio(mediaUri);
        if (stt?.ok && stt?.transcript) {
          sourceText = stt.transcript;
          setAudioTranscriptMap((p) => ({ ...p, [msgId]: sourceText }));
        }
      }
      if (sourceText) {
        const trRes = await AIService.translateText({ text: sourceText, targetLang: nativeLang || 'tr' });
        if (trRes?.ok && trRes?.translation) setAudioTranslatedMap((p) => ({ ...p, [msgId]: trRes.translation }));
      }
    } catch (_) {
    } finally {
      setTranslatingAudioId(null);
    }
  };

  const handleTranslateText = async (item, msgId) => {
    if (translatedMap[msgId] || translatingId === msgId) return;
    setTranslatingId(msgId);
    try {
      const res = await AIService.translateText({ text: item.content, targetLang: nativeLang || 'tr' });
      if (res?.ok && res?.translation) setTranslatedMap((p) => ({ ...p, [msgId]: res.translation }));
    } catch (_) {
    } finally {
      setTranslatingId(null);
    }
  };

  const renderMessage = ({ item }) => {
    const myName = user?.username || 'User';
    const isMe = item.sender === myName;
    const avatarUri = isMe
      ? getUserAvatar(user)
      : (item.senderPic || getUserAvatar(partnerInfo || item.sender));
    const msgId = item.id || `${item.createdAt}_${item.sender}`;
    const isImageMsg = item.messageType === 'image';
    const isAudioMsg = item.messageType === 'audio';
    const isPlayingThis = playingMsgId === msgId;

    return (
      <View style={[styles.bubbleWrap, isMe ? styles.bubbleWrapMe : styles.bubbleWrapPartner]}>
        {!isMe && (
          <TouchableOpacity
            style={styles.partnerAvatar}
            onPress={openPartnerProfile}
            activeOpacity={0.8}
          >
            <Image
              source={{ uri: avatarUri }}
              style={{ width: '100%', height: '100%', borderRadius: 13 }}
            />
          </TouchableOpacity>
        )}

        <View
          style={[
            styles.bubble,
            isMe
              ? [styles.bubbleMe, isLightTheme && { backgroundColor: theme.accent }]
              : [
                  styles.bubblePartner,
                  { backgroundColor: theme.surfaceTint1, borderColor: theme.borderTint || theme.border },
                ],
            isImageMsg && { padding: 6 },
          ]}
        >
          {isImageMsg ? (
            <TouchableOpacity
              activeOpacity={0.9}
              onPress={async () => {
                const uri = item.mediaData || (await ensureMessageMedia(item));
                if (uri) setPreviewImageUri(uri);
              }}
            >
              {item.mediaData ? (
                <Image
                  source={{ uri: item.mediaData }}
                  style={styles.chatImageThumb}
                  resizeMode="cover"
                />
              ) : (
                <View style={[styles.chatImageThumb, { alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(15, 23, 42, 0.35)' }]}>
                  <Ionicons name="image-outline" size={26} color={theme.textSecondary} />
                </View>
              )}
            </TouchableOpacity>
          ) : isAudioMsg ? (
            <View style={{ gap: 6 }}>
              <TouchableOpacity
                style={styles.audioBubbleRow}
                onPress={() => handlePlayAudioMsg(item)}
                activeOpacity={0.8}
              >
                <View style={[styles.audioPlayBtn, { backgroundColor: isMe ? (theme.onAccent === '#ffffff' ? 'rgba(255,255,255,0.22)' : 'rgba(15,23,42,0.18)') : theme.accentSoft }, isPlayingThis && styles.audioPlayBtnActive]}>
                  <Ionicons
                    name={isPlayingThis ? 'pause' : 'play'}
                    size={16}
                    color={isMe ? theme.onAccent : theme.accentStrong}
                    style={!isPlayingThis ? { marginLeft: 2 } : null}
                  />
                </View>
                <View style={styles.waveformBarsRow}>
                  {[8, 16, 11, 20, 14, 18, 10, 16, 12, 9].map((h, idx) => (
                    <View
                      key={`bar_${idx}`}
                      style={[
                        styles.waveBar,
                        {
                          height: h,
                          backgroundColor: isPlayingThis
                            ? theme.success
                            : isMe
                              ? theme.onAccent
                              : theme.accentStrong,
                        },
                      ]}
                    />
                  ))}
                </View>
                <Text style={[styles.audioDurationText, { color: isMe ? theme.onAccent : theme.textSecondary }]}>
                  {formatAudioDuration(item.audioDurationSec || 1)}
                </Text>
              </TouchableOpacity>
              {isPro ? (
                <View style={{ gap: 6, marginTop: 2 }}>
                  {!!audioTranscriptMap[msgId] && (
                    <View style={[styles.aiResultCard, { backgroundColor: isMe ? 'rgba(15, 23, 42, 0.22)' : theme.surfaceVariant, borderColor: theme.border }]}>
                      <Text style={[styles.aiResultLabel, { color: isMe ? theme.onAccent : theme.accentStrong }]}>
                        {effectiveUiLang === 'tr' ? 'Transkript' : 'Transcript'}
                      </Text>
                      <TappableText
                        text={audioTranscriptMap[msgId]}
                        baseStyle={[styles.aiResultText, { color: isMe ? theme.onAccent : theme.textPrimary }]}
                        neonColor={isMe ? '#ffffff' : (theme.accentStrong || '#38bdf8')}
                        onWordPress={(word, ctx) => setLookupState({ visible: true, word, context: ctx })}
                      />
                    </View>
                  )}
                  {!!audioTranslatedMap[msgId] && (
                    <View style={[styles.aiResultCard, styles.aiResultCardTranslated, { backgroundColor: isMe ? 'rgba(15, 23, 42, 0.26)' : theme.successSoft, borderColor: theme.success }]}>
                      <Text style={[styles.aiResultLabel, { color: isMe ? theme.onAccent : theme.successStrong }]}>
                        {effectiveUiLang === 'tr' ? 'Çeviri' : 'Translation'}
                      </Text>
                      <Text style={[styles.aiResultText, { color: isMe ? theme.onAccent : theme.textPrimary }]}>
                        {audioTranslatedMap[msgId]}
                      </Text>
                    </View>
                  )}
                  <View style={styles.compactFooterActionRow}>
                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={() => handleTranscribeAudio(item, msgId)}
                      style={[
                        styles.subtleActionChip,
                        isMe
                          ? {
                              backgroundColor: theme.onAccent === '#ffffff' ? 'rgba(255,255,255,0.18)' : 'rgba(15,23,42,0.14)',
                              borderColor: theme.onAccent === '#ffffff' ? 'rgba(255,255,255,0.32)' : 'rgba(15,23,42,0.28)',
                            }
                          : {
                              backgroundColor: theme.surfaceVariant,
                              borderColor: theme.borderStrong,
                            },
                      ]}
                    >
                      <Ionicons name="text-outline" size={11} color={isMe ? theme.onAccent : theme.textPrimary} />
                      <Text style={[styles.subtleActionChipText, { color: isMe ? theme.onAccent : theme.textPrimary }]}>
                        {transcribingAudioId === msgId
                          ? '...'
                          : (effectiveUiLang === 'tr' ? 'Transkript' : 'Transcript')}
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={() => handleTranslateAudio(item, msgId)}
                      style={[
                        styles.subtleActionChip,
                        isMe
                          ? {
                              backgroundColor: theme.onAccent === '#ffffff' ? 'rgba(255,255,255,0.18)' : 'rgba(15,23,42,0.14)',
                              borderColor: theme.onAccent === '#ffffff' ? 'rgba(255,255,255,0.32)' : 'rgba(15,23,42,0.28)',
                            }
                          : {
                              backgroundColor: theme.surfaceVariant,
                              borderColor: theme.borderStrong,
                            },
                      ]}
                    >
                      <Ionicons name="language-outline" size={11} color={isMe ? theme.onAccent : theme.accentStrong} />
                      <Text style={[styles.subtleActionChipText, { color: isMe ? theme.onAccent : theme.textPrimary }]}>
                        {translatingAudioId === msgId
                          ? '...'
                          : (effectiveUiLang === 'tr' ? 'Çevir' : 'Translate')}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <View style={styles.blurredWrap}>
                  <TouchableOpacity
                    activeOpacity={0.88}
                    onPress={() => navigate('Pro')}
                    style={styles.blurredTextBlock}
                  >
                    <Text style={[styles.blurredLine, { color: isMe ? theme.onAccent : theme.textSecondary }]} numberOfLines={2}>
                      {"Hey, I just finished practicing my English speaking\nand wanted to share a quick voice note with you."}
                    </Text>
                  </TouchableOpacity>
                  <View style={styles.compactFooterActionRow}>
                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={() => navigate('Pro')}
                      style={styles.compactTranscriptLink}
                    >
                      <Text style={[styles.compactTranscriptText, { color: isMe ? theme.onAccent : theme.accentStrong }]}>
                        {effectiveUiLang === 'tr' ? 'Transkripti gör' : 'View transcript'}
                      </Text>
                      <ProBadge small style={{ transform: [{ scale: 0.56 }], opacity: 0.85, marginLeft: -8 }} />
                    </TouchableOpacity>

                    <TouchableOpacity
                      activeOpacity={0.85}
                      onPress={() => navigate('Pro')}
                      style={[
                        styles.subtleActionChip,
                        isMe
                          ? {
                              backgroundColor: theme.onAccent === '#ffffff' ? 'rgba(255,255,255,0.18)' : 'rgba(15,23,42,0.14)',
                              borderColor: theme.onAccent === '#ffffff' ? 'rgba(255,255,255,0.32)' : 'rgba(15,23,42,0.28)',
                            }
                          : {
                              backgroundColor: theme.surfaceVariant,
                              borderColor: theme.borderStrong,
                            },
                      ]}
                    >
                      <Ionicons name="language-outline" size={11} color={isMe ? theme.onAccent : theme.accentStrong} />
                      <Text style={[styles.subtleActionChipText, { color: isMe ? theme.onAccent : theme.textPrimary }]}>
                        {effectiveUiLang === 'tr' ? 'Çevir' : 'Translate'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </View>
          ) : (
            <View style={{ gap: 6 }}>
              <TappableText
                text={item.content}
                baseStyle={[
                  styles.bubbleText,
                  isMe ? { color: theme.onAccent } : { color: theme.textPrimary },
                ]}
                neonColor={isMe ? '#ffffff' : (theme.accentStrong || '#38bdf8')}
                onWordPress={(word, ctx) => setLookupState({ visible: true, word, context: ctx })}
              />
              {!isMe && !!item.content && (
                isPro ? (
                  <>
                    {!!translatedMap[msgId] && (
                      <View style={[styles.aiResultCard, styles.aiResultCardTranslated, { backgroundColor: theme.successSoft, borderColor: theme.success, flexDirection: 'row', alignItems: 'center', gap: 8 }]}>
                        <Text style={[styles.aiResultText, { color: theme.textPrimary, flex: 1 }]}>
                          {translatedMap[msgId]}
                        </Text>
                        <TouchableOpacity
                          onPress={() => speakWord(translatedMap[msgId], nativeLang || 'tr')}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          style={{ padding: 4 }}
                        >
                          <Ionicons name="volume-high-outline" size={16} color={theme.successStrong || '#34d399'} />
                        </TouchableOpacity>
                      </View>
                    )}
                    <View style={styles.compactFooterActionRow}>
                      <TouchableOpacity
                        activeOpacity={0.8}
                        onPress={() => handleTranslateText(item, msgId)}
                        style={styles.subtleInlineAction}
                      >
                        <Ionicons name="language-outline" size={11} color={theme.textSecondary} />
                        <Text style={[styles.subtleInlineActionText, { color: theme.textSecondary }]}>
                          {translatingId === msgId
                            ? '...'
                            : (effectiveUiLang === 'tr' ? 'Çevir' : 'Translate')}
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        activeOpacity={0.8}
                        onPress={() => speakWord(item.content, 'auto')}
                        style={styles.subtleInlineAction}
                      >
                        <Ionicons name="volume-medium-outline" size={11} color={theme.textSecondary} />
                        <Text style={[styles.subtleInlineActionText, { color: theme.textSecondary }]}>
                          {effectiveUiLang === 'tr' ? 'Dinle' : 'Listen'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </>
                ) : (
                  <View style={styles.compactFooterActionRow}>
                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={() => navigate('Pro')}
                      style={styles.subtleInlineAction}
                    >
                      <Ionicons name="language-outline" size={11} color={theme.textSecondary} />
                      <Text style={[styles.subtleInlineActionText, { color: theme.textSecondary }]}>
                        {effectiveUiLang === 'tr' ? 'Çevir' : 'Translate'}
                      </Text>
                      <ProBadge small style={{ transform: [{ scale: 0.54 }], opacity: 0.82, marginLeft: -8 }} />
                    </TouchableOpacity>

                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={() => speakWord(item.content, 'auto')}
                      style={styles.subtleInlineAction}
                    >
                      <Ionicons name="volume-medium-outline" size={11} color={theme.textSecondary} />
                      <Text style={[styles.subtleInlineActionText, { color: theme.textSecondary }]}>
                        {effectiveUiLang === 'tr' ? 'Dinle' : 'Listen'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                )
              )}
            </View>
          )}

          <View style={[styles.bubbleFooter, isImageMsg && { paddingHorizontal: 6, paddingBottom: 2 }]}>
            <Text style={[styles.bubbleTime, { color: isMe ? theme.onAccent : theme.textSecondary, opacity: isMe ? 0.84 : 1 }]}>
              {new Date(item.createdAt || item.created_at || Date.now()).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit'
              })}
            </Text>
            {isMe && (
              <Ionicons name="checkmark-done" size={13} color={theme.onAccent} style={{ opacity: 0.86 }} />
            )}
          </View>
        </View>

        {isMe && (
          <View style={[styles.partnerAvatar, { marginLeft: 6, marginRight: 0 }]}>
            <Image
              source={{ uri: avatarUri }}
              style={{ width: '100%', height: '100%', borderRadius: 13 }}
            />
          </View>
        )}
      </View>
    );
  };

  const kavBehavior = Platform.OS === 'ios' ? 'padding' : undefined;

  const bottomPad = isKeyboardVisible
    ? (Platform.OS === 'ios' ? 8 : 10)
    : (Platform.OS === 'android'
      ? Math.max(insets.bottom, 48) + 10
      : Math.max(insets.bottom, 16) + 4);

  const isPartnerOnline = Boolean(
    partnerPresence.rawOnline &&
    partnerPresence.lastActiveAt > 0 &&
    nowTick - partnerPresence.lastActiveAt < 90000
  );

  const alertWindow = (
    <ModernAlertModal
      visible={alertModal.visible}
      title={alertModal.title}
      message={alertModal.message}
      icon={alertModal.icon}
      iconColor={alertModal.iconColor}
      confirmText="OK"
      onConfirm={() => setAlertModal((s) => ({ ...s, visible: false }))}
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
    const sendFile = async (file) => { if (!sending && !isPartnerBlocked) await sendImageBase64(await ImagePicker.imageFromFile(file)); };
    return (
      <>
        <ConversationPane
          {...{ partner, partnerInfo, messages, visibleCount, loading, sending, isPro, nativeLang }}
          me={user?.username || 'User'} online={isPartnerOnline} onReload={loadChatMessages} onOlder={() => setVisibleCount((n) => Math.min(messages.length, n + 25))}
          text={inputText} onText={setInputText} onSend={handleSend} onLookup={(word, context) => setLookupState({ visible: true, word, context })}
          photo={previewImageUri} onPhotoClose={() => setPreviewImageUri(null)} onGallery={handleLaunchGallery} onCamera={() => setCameraOpen(true)} onPhotoFile={sendFile}
          onPhotoOpen={async (item) => { const uri = item.mediaData || (await ensureMessageMedia(item)); if (uri) setPreviewImageUri(uri); }}
          playingId={playingMsgId} onPlay={handlePlayAudioMsg} transcripts={audioTranscriptMap} audioTranslations={audioTranslatedMap} translations={translatedMap}
          transcribingId={transcribingAudioId} translatingAudioId={translatingAudioId} translatingId={translatingId}
          onTranscribe={handleTranscribeAudio} onTranslateAudio={handleTranslateAudio} onTranslate={handleTranslateText}
          recording={isRecordingVoice} seconds={recordingSeconds} onVoiceStart={handleStartVoice} onVoiceCancel={handleCancelVoice} onVoiceSend={() => handleSendVoice()}
          support={{ mode: supportModeType, onMode: setSupportModeType, busy: supportBusy, canClone: isVoiceClonePilotPair, cloneReady: voiceboxAvailable, onOpen: () => refreshVoiceboxAvailability(true) }}
          blocked={isPartnerBlocked} onBlock={handleToggleBlockPartner}
          report={{ onOpen: () => setReportModalVisible(true), form: { open: reportModalVisible, reasons: REPORT_REASONS, reason: selectedReportReason, onReason: setSelectedReportReason, note: reportNote, onNote: setReportNote, busy: reportingBusy, onSubmit: handleSubmitReport, onClose: () => setReportModalVisible(false) } }}
          voicePicker={isPro && isVoiceClonePilotPair ? <ListeningVoicePicker partnerUsername={partner} variant="chip" /> : null}
        />
        <CameraDialog open={cameraOpen} onClose={() => setCameraOpen(false)} onPhoto={sendFile} />
        {lookupWindow}
        {alertWindow}
      </>
    );
  }

  return (
    <LinearGradient colors={theme.bg} style={styles.container}>
      <ProAuraBackground active={Boolean(theme?.animated)} theme={theme} />
      <KeyboardAvoidingView
        behavior={kavBehavior}
        style={{ flex: 1 }}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 10 : 0}
      >
        {/* Header: Tapping Avatar or Name navigates to Partner Profile; Report icon on top right */}
        <LinearGradient
          colors={theme.header}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.header, { borderBottomColor: theme.border }]}
        >
          <TouchableOpacity
            style={[
              styles.backBtn,
              isLightTheme && { backgroundColor: 'rgba(15, 23, 42, 0.07)' },
            ]}
            onPress={() => (goBack ? goBack() : navigate('Sohbetler'))}
          >
            <Ionicons name="arrow-back" size={22} color={isLightTheme ? '#0f172a' : '#ffffff'} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.partnerProfileTouch}
            onPress={openPartnerProfile}
            activeOpacity={0.78}
          >
            <View style={styles.headerAvatarWrap}>
              <View style={[styles.headerAvatar, { borderColor: theme.border }]}>
                <Image
                  source={{ uri: getUserAvatar(partnerInfo || partner) }}
                  style={{ width: '100%', height: '100%', borderRadius: 19 }}
                />
              </View>
              {isPartnerOnline && <View style={styles.onlineAvatarDot} />}
            </View>

            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <Text
                  style={[styles.headerTitle, isLightTheme && { color: '#0f172a' }]}
                  numberOfLines={1}
                >
                  {partner}
                </Text>
                <Ionicons
                  name="chevron-forward"
                  size={14}
                  color={isLightTheme ? '#64748b' : '#94a3b8'}
                />
              </View>
              {isPartnerOnline ? (
                <View style={styles.onlineStatusRow}>
                  <View style={styles.onlineDot} />
                  <Text style={styles.headerSubOnline}>Online • Tap to view profile</Text>
                </View>
              ) : (
                <Text style={[styles.headerSub, isLightTheme && { color: '#64748b' }]}>
                  Tap to view profile
                </Text>
              )}
            </View>
          </TouchableOpacity>

          <LanguageToggle accentColor={theme.accent} />

          <TouchableOpacity
            style={styles.reportHeaderBtn}
            onPress={() => setReportModalVisible(true)}
            activeOpacity={0.8}
          >
            <Ionicons name="flag-outline" size={17} color="#fb7185" />
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.refreshBtn,
              isLightTheme && { backgroundColor: 'rgba(15, 23, 42, 0.06)' },
            ]}
            onPress={loadChatMessages}
          >
            <Ionicons name="refresh" size={18} color={isLightTheme ? '#475569' : '#94a3b8'} />
          </TouchableOpacity>
        </LinearGradient>

      {isPro && isVoiceClonePilotPair && (
        <View style={{ paddingHorizontal: 14, paddingTop: 6, paddingBottom: 2, alignItems: 'flex-end' }}>
          <ListeningVoicePicker partnerUsername={partner} variant="chip" />
        </View>
      )}

      {/* Messages List */}
      {loading ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator size="large" color="#4f46e5" />
          <Text style={{ color: '#94a3b8', marginTop: 10, fontSize: 13 }}>{t('loadingMessages')}</Text>
        </View>
      ) : messages.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Ionicons name="chatbubbles-outline" size={48} color="#475569" />
          <Text style={styles.emptyTitle}>{t('noMessagesYet')}</Text>
          <Text style={styles.emptyDesc}>
            {t('noMessagesWithPartner').replace('{partner}', partner)}
          </Text>
        </View>
      ) : (
        <FlatList
          ref={flatListRef}
          data={messages.slice(-visibleCount)}
          keyExtractor={(item, index) => String(item?.id || `dm_${index}`)}
          renderItem={renderMessage}
          initialNumToRender={14}
          maxToRenderPerBatch={8}
          windowSize={7}
          updateCellsBatchingPeriod={40}
          removeClippedSubviews={Platform.OS === 'android'}
          ListHeaderComponent={
            visibleCount < messages.length ? (
              <View style={{ paddingVertical: 12, alignItems: 'center', justifyContent: 'center' }}>
                {loadingOlder ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <ActivityIndicator size="small" color="#38bdf8" />
                    <Text style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: '700' }}>
                      Loading older messages...
                    </Text>
                  </View>
                ) : (
                  <View style={{ height: 6 }} />
                )}
              </View>
            ) : null
          }
          contentContainerStyle={styles.messagesList}
          onContentSizeChange={() => {
            if ((!didInitialScrollRef.current || isNearBottomRef.current) && !loadingOlderRef.current) {
              flatListRef.current?.scrollToEnd({ animated: false });
            }
          }}
          scrollEventThrottle={16}
          onScroll={(e) => {
            const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
            isNearBottomRef.current =
              layoutMeasurement.height + contentOffset.y >= contentSize.height - 100;

            // Upward infinite scroll: when user scrolls to top of current 25-message window, spin & load 25 older messages
            if (
              contentOffset.y <= 32 &&
              didInitialScrollRef.current &&
              visibleCount < messages.length &&
              !loadingOlderRef.current
            ) {
              loadingOlderRef.current = true;
              setLoadingOlder(true);
              setTimeout(() => {
                setVisibleCount((prev) => Math.min(messages.length, prev + 25));
                setLoadingOlder(false);
                setTimeout(() => {
                  loadingOlderRef.current = false;
                }, 350);
              }, 520);
            }
          }}
          style={{ flex: 1 }}
        />
      )}

      {sending && (
        <View style={styles.sendingIndicator}>
          <Text style={styles.sendingText}>{t('sendingMsg')}</Text>
        </View>
      )}

      {/* Active Auto-Translation Pill above Input Bar */}
      {isPro && supportMode && !isRecordingVoice && (
        <View style={styles.autoTranslateStrip}>
          <View
            style={[
              styles.autoTranslatePill,
              cloneVoiceActive && styles.autoTranslatePillClone,
            ]}
          >
            <View
              style={[
                styles.autoTranslateDot,
                cloneVoiceActive && styles.autoTranslateDotClone,
              ]}
            />
            <Ionicons
              name={cloneVoiceActive ? 'mic-circle' : 'diamond'}
              size={12}
              color={cloneVoiceActive ? '#c4b5fd' : '#34d399'}
            />
            <Text
              style={[
                styles.autoTranslateText,
                cloneVoiceActive && styles.autoTranslateTextClone,
              ]}
            >
              {cloneVoiceActive
                ? (effectiveUiLang === 'tr' ? 'Ses Klonu + Çeviri Açık' : 'Voice Clone + Translation On')
                : nativeLang === 'en'
                ? (effectiveUiLang === 'tr' ? 'Otomatik Türkçe Çeviri Açık' : 'Auto Turkish Translation On')
                : (effectiveUiLang === 'tr' ? 'Otomatik İngilizce Çeviri Açık' : 'Auto English Translation On')}
            </Text>
            <TouchableOpacity
              onPress={() => setSupportModeType('off')}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              style={styles.autoTranslateCloseBtn}
            >
              <Ionicons name="close" size={13} color="#94a3b8" />
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Message Input Bar */}
      <View
        style={[
          styles.inputBar,
          { paddingBottom: bottomPad, borderTopColor: theme.borderTint || theme.border },
          isLightTheme && { backgroundColor: theme.surfaceTint2 },
        ]}
      >
        {isRecordingVoice ? (
          <>
            <TouchableOpacity
              style={styles.cancelVoiceBtn}
              onPress={handleCancelVoice}
              activeOpacity={0.8}
            >
              <Ionicons name="trash-outline" size={19} color="#f87171" />
            </TouchableOpacity>

            <View style={styles.recordingBanner}>
              <View style={styles.recordingDot} />
              <Text style={styles.recordingBannerText}>
                {t('recordingVoiceLabel')} • {formatAudioDuration(recordingSeconds)}
              </Text>
            </View>

            <TouchableOpacity
              style={[styles.sendBtn, { backgroundColor: theme.accent }]}
              onPress={() => handleSendVoice()}
              activeOpacity={0.8}
            >
              <Ionicons name="send" size={18} color={theme.onAccent} />
            </TouchableOpacity>
          </>
        ) : (
          <>
            <TouchableOpacity
              style={[styles.attachPhotoBtn, { backgroundColor: theme.accentSoft, borderColor: theme.borderStrong }]}
              onPress={handlePickPhoto}
              disabled={sending || supportBusy}
              activeOpacity={0.8}
            >
              <Ionicons name="image-outline" size={20} color={theme.accentStrong} />
            </TouchableOpacity>

            <View ref={diamondBtnRef} collapsable={false}>
            <TouchableOpacity
              onPress={() => setSupportPopupVisible(true)}
              disabled={sending || supportBusy}
              activeOpacity={0.82}
              style={[
                styles.supportIconBtn,
                isPro && supportMode
                  ? { backgroundColor: theme.successSoft, borderColor: theme.success }
                  : { backgroundColor: theme.surfaceVariant, borderColor: theme.border },
              ]}
            >
              <Ionicons
                name={isPro && supportMode ? 'diamond' : 'diamond-outline'}
                size={18}
                color={isPro && supportMode ? theme.successStrong : theme.warningStrong}
              />
              {isPro && supportMode && <View style={styles.supportActiveDot} />}
            </TouchableOpacity>
            </View>

            <TextInput
              style={[
                styles.textInput,
                {
                  backgroundColor: theme.inputBg,
                  color: theme.textPrimary,
                  borderColor: theme.borderTint || theme.border,
                },
                isPro && supportMode && styles.textInputSupportActive,
              ]}
              placeholder={
                supportBusy
                  ? (effectiveUiLang === 'tr' ? 'İngilizceye çevriliyor...' : 'Converting to English...')
                  : t('typeMessagePlaceholder')
              }
              placeholderTextColor={supportBusy ? theme.successStrong : theme.textMuted}
              value={inputText}
              onChangeText={setInputText}
              multiline
              returnKeyType="default"
            />

            {inputText.trim() ? (
              <TouchableOpacity
                style={[styles.sendBtn, { backgroundColor: theme.accent }]}
                onPress={handleSend}
                disabled={sending || supportBusy}
              >
                {supportBusy ? (
                  <ActivityIndicator size="small" color={theme.onAccent} />
                ) : (
                  <Ionicons name="send" size={18} color={theme.onAccent} />
                )}
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={[styles.voiceMicBtn, { backgroundColor: theme.accent }]}
                onPress={handleStartVoice}
                disabled={sending || supportBusy}
                activeOpacity={0.8}
              >
                {supportBusy ? (
                  <ActivityIndicator size="small" color={theme.onAccent} />
                ) : (
                  <Ionicons name="mic" size={20} color={theme.onAccent} />
                )}
              </TouchableOpacity>
            )}
          </>
        )}
      </View>

      {/* Mini Support Toggle Popover */}
      <Modal
        visible={supportPopupVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setSupportPopupVisible(false)}
      >
        <TouchableOpacity
          style={[styles.supportPopoverBackdrop, { paddingBottom: bottomPad + 62 }]}
          activeOpacity={1}
          onPress={() => setSupportPopupVisible(false)}
        >
          {isVoiceClonePilotPair ? (
            <TouchableOpacity
              activeOpacity={1}
              style={styles.supportPopoverCardColumn}
              onPress={() => {}}
            >
              <View style={styles.supportPopoverHeaderRow}>
                <View
                  style={[
                    styles.supportPopoverIconWrap,
                    isPro && supportMode && (cloneVoiceActive ? styles.supportPopoverIconWrapClone : styles.supportPopoverIconWrapActive),
                  ]}
                >
                  <Ionicons
                    name={cloneVoiceActive ? 'mic' : (isPro && supportMode ? 'diamond' : 'diamond-outline')}
                    size={16}
                    color={cloneVoiceActive ? '#c4b5fd' : (isPro && supportMode ? '#34d399' : '#fbbf24')}
                  />
                </View>

                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={styles.supportPopoverTitle}>
                      {effectiveUiLang === 'tr' ? 'Destek Modu' : 'Support Mode'}
                    </Text>
                    {!isPro && (
                      <View style={styles.supportProTag}>
                        <Text style={styles.supportProTagText}>PRO</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.supportPopoverSub} numberOfLines={2}>
                    {!isPro || supportModeType === 'off'
                      ? (effectiveUiLang === 'tr' ? 'Destek kapalı — ses & yazı olduğu gibi gider' : 'Off — text & voice sent as-is')
                      : cloneVoiceActive
                      ? (effectiveUiLang === 'tr' ? 'Sesin çevrilip kendi sesinle klonlanır' : 'Translates & clones your own voice')
                      : voiceboxAvailable === false
                      ? (effectiveUiLang === 'tr' ? 'AI Ses aktif • Ses Klonu: Not Available' : 'AI Voice active • Clone: Not Available')
                      : (effectiveUiLang === 'tr' ? 'Mesaj & ses yapay zeka sesine çevrilir' : 'Translates text & voice using AI voice')}
                  </Text>
                </View>
              </View>

              <View style={styles.supportSegmentRow}>
                {[
                  { id: 'off', label: effectiveUiLang === 'tr' ? 'Kapalı' : 'Off' },
                  { id: 'ai', label: effectiveUiLang === 'tr' ? 'AI Ses' : 'AI Voice' },
                  {
                    id: 'clone',
                    label:
                      voiceboxAvailable === false
                        ? 'Not Available'
                        : effectiveUiLang === 'tr'
                        ? 'Sesim (Aktif)'
                        : 'My Voice',
                  },
                ].map((opt) => {
                  const active = (isPro ? supportModeType : 'off') === opt.id;
                  const isCloneOpt = opt.id === 'clone';
                  const cloneUnavailable = isCloneOpt && voiceboxAvailable === false;
                  return (
                    <TouchableOpacity
                      key={opt.id}
                      activeOpacity={0.82}
                      style={[
                        styles.supportSegmentBtn,
                        cloneUnavailable && styles.supportSegmentBtnUnavailable,
                        active && !cloneUnavailable && (isCloneOpt ? styles.supportSegmentBtnClone : opt.id === 'ai' ? styles.supportSegmentBtnAi : styles.supportSegmentBtnOff),
                      ]}
                      onPress={() => {
                        if (!isPro && opt.id !== 'off') {
                          setSupportPopupVisible(false);
                          navigate('Pro');
                          return;
                        }
                        if (cloneUnavailable) {
                          setSupportPopupVisible(false);
                          showModernAlert(
                            effectiveUiLang === 'tr' ? 'Ses Klonu Not Available' : 'Voice Clone Not Available',
                            effectiveUiLang === 'tr'
                              ? 'Mac terminalindeki Voicebox şu an kapalı olduğu için ses klonlama Not Available durumda. Terminalde açık olduğunda otomatik aktif olur.'
                              : 'Voicebox is not running in the Mac terminal right now, so voice cloning is Not Available.',
                            'alert-circle-outline',
                            '#f59e0b'
                          );
                          return;
                        }
                        setSupportModeType(opt.id);
                      }}
                    >
                      <Text
                        style={[
                          styles.supportSegmentText,
                          cloneUnavailable && styles.supportSegmentTextUnavailable,
                          active && !cloneUnavailable && styles.supportSegmentTextActive,
                        ]}
                        numberOfLines={1}
                      >
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              activeOpacity={1}
              style={styles.supportPopoverCard}
              onPress={() => {
                if (!isPro) {
                  setSupportPopupVisible(false);
                  navigate('Pro');
                  return;
                }
                setSupportModeType((prev) => (prev === 'off' ? 'ai' : 'off'));
              }}
            >
              <View
                style={[
                  styles.supportPopoverIconWrap,
                  isPro && supportMode && styles.supportPopoverIconWrapActive,
                ]}
              >
                <Ionicons
                  name={isPro && supportMode ? 'diamond' : 'diamond-outline'}
                  size={16}
                  color={isPro && supportMode ? '#34d399' : '#fbbf24'}
                />
              </View>

              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={styles.supportPopoverTitle}>
                    {effectiveUiLang === 'tr' ? 'Destek' : 'Support'}
                  </Text>
                  {!isPro && (
                    <View style={styles.supportProTag}>
                      <Text style={styles.supportProTagText}>PRO</Text>
                    </View>
                  )}
                </View>
                <Text style={styles.supportPopoverSub} numberOfLines={1}>
                  {effectiveUiLang === 'tr'
                    ? 'Mesaj & ses otomatik İngilizceye çevrilir'
                    : 'Auto-translates text & voice to English'}
                </Text>
              </View>

              <View
                style={[
                  styles.miniToggleTrack,
                  isPro && supportMode ? styles.miniToggleTrackOn : styles.miniToggleTrackOff,
                ]}
              >
                <View
                  style={[
                    styles.miniToggleThumb,
                    isPro && supportMode ? styles.miniToggleThumbOn : styles.miniToggleThumbOff,
                  ]}
                />
              </View>
            </TouchableOpacity>
          )}
        </TouchableOpacity>
      </Modal>

      {lookupWindow}

      <SpotlightOverlay
        visible={dmSpotVisible}
        useModal
        steps={dmSpotSteps}
        onFinish={() => {
          setDmSpotVisible(false);
          Storage.set('@lingua_dm_spotlight_done_v1', true).catch(() => {});
        }}
      />

      {/* Modern Photo Source Picker Modal */}
      <Modal
        visible={photoSourceModal}
        transparent
        animationType="fade"
        onRequestClose={() => setPhotoSourceModal(false)}
      >
        <View style={styles.sheetBackdrop}>
          <View style={styles.sheetCard}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{t('pickPhotoTitle')}</Text>
              <TouchableOpacity onPress={() => setPhotoSourceModal(false)}>
                <Ionicons name="close" size={22} color="#94a3b8" />
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={styles.sheetOptionBtn}
              onPress={handleLaunchCamera}
              activeOpacity={0.8}
            >
              <View style={[styles.sheetOptionIcon, { backgroundColor: 'rgba(56, 189, 248, 0.16)' }]}>
                <Ionicons name="camera-outline" size={20} color="#38bdf8" />
              </View>
              <Text style={styles.sheetOptionText}>{t('takePhotoBtn')}</Text>
              <Ionicons name="chevron-forward" size={18} color="#64748b" />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.sheetOptionBtn}
              onPress={handleLaunchGallery}
              activeOpacity={0.8}
            >
              <View style={[styles.sheetOptionIcon, { backgroundColor: 'rgba(168, 85, 247, 0.16)' }]}>
                <Ionicons name="images-outline" size={20} color="#a855f7" />
              </View>
              <Text style={styles.sheetOptionText}>{t('chooseGalleryBtn')}</Text>
              <Ionicons name="chevron-forward" size={18} color="#64748b" />
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Modern Report & Block User Modal */}
      <Modal
        visible={reportModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setReportModalVisible(false)}
      >
        <View style={styles.sheetBackdrop}>
          <View style={[styles.sheetCard, { borderColor: 'rgba(244, 63, 94, 0.4)' }]}>
            <View style={styles.sheetHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name="flag" size={19} color="#fb7185" />
                <Text style={styles.sheetTitle}>@{partner} Kullanıcısını Şikayet Et</Text>
              </View>
              <TouchableOpacity onPress={() => setReportModalVisible(false)}>
                <Ionicons name="close" size={22} color="#94a3b8" />
              </TouchableOpacity>
            </View>

            <Text style={styles.reportSubText}>
              Şikayet sebebini seçin. Ekibimiz topluluk güvenliği için bildirimleri inceler:
            </Text>

            {REPORT_REASONS.map((reasonObj) => {
              const active = selectedReportReason === reasonObj.id;
              return (
                <TouchableOpacity
                  key={reasonObj.id}
                  style={[
                    styles.reasonRow,
                    active && styles.reasonRowActive,
                  ]}
                  onPress={() => setSelectedReportReason(reasonObj.id)}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name={active ? 'radio-button-on' : 'radio-button-off'}
                    size={18}
                    color={active ? '#fb7185' : '#64748b'}
                  />
                  <Text style={[styles.reasonText, active && { color: '#ffffff', fontWeight: '700' }]}>
                    {reasonObj.label}
                  </Text>
                </TouchableOpacity>
              );
            })}

            <TextInput
              style={styles.reportNoteInput}
              placeholder="İsteğe bağlı kısa açıklama ekleyin..."
              placeholderTextColor="#64748b"
              value={reportNote}
              onChangeText={setReportNote}
              maxLength={500}
              multiline
            />

            <TouchableOpacity
              style={styles.reportBlockBtn}
              onPress={handleToggleBlockPartner}
              activeOpacity={0.8}
            >
              <Ionicons name={isPartnerBlocked ? 'lock-open-outline' : 'ban-outline'} size={16} color="#fca5a5" />
              <Text style={styles.reportBlockBtnText}>
                {isPartnerBlocked ? `@${partner} Engelini Kaldır` : `@${partner} Kullanıcısını Engelle`}
              </Text>
            </TouchableOpacity>

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
              <TouchableOpacity
                style={styles.reportCancelBtn}
                onPress={() => setReportModalVisible(false)}
              >
                <Text style={styles.reportCancelText}>{t('cancelBtn')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.reportSubmitBtn}
                onPress={handleSubmitReport}
                disabled={reportingBusy}
              >
                {reportingBusy ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <Text style={styles.reportSubmitText}>Şikayeti Gönder</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Fullscreen Image Lightbox */}
      <Modal
        visible={Boolean(previewImageUri)}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewImageUri(null)}
      >
        <View style={styles.lightboxBackdrop}>
          <TouchableOpacity
            style={styles.lightboxCloseBtn}
            onPress={() => setPreviewImageUri(null)}
            activeOpacity={0.8}
          >
            <Ionicons name="close" size={26} color="#ffffff" />
          </TouchableOpacity>
          {!!previewImageUri && (
            <Image
              source={{ uri: previewImageUri }}
              style={styles.lightboxImg}
              resizeMode="contain"
            />
          )}
        </View>
      </Modal>

      {alertWindow}
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#090d16',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    paddingTop: Platform.OS === 'ios' ? 12 : 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
    backgroundColor: 'rgba(15, 23, 42, 0.95)',
    gap: 10,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  partnerProfileTouch: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerAvatarWrap: {
    position: 'relative',
  },
  headerAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#4f46e5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  onlineAvatarDot: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 11,
    height: 11,
    borderRadius: 5.5,
    backgroundColor: '#22c55e',
    borderWidth: 2,
    borderColor: '#0f172a',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#ffffff',
  },
  headerSub: {
    fontSize: 11.5,
    color: '#94a3b8',
  },
  onlineStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 1,
  },
  onlineDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#34d399',
  },
  headerSubOnline: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#34d399',
  },
  reportHeaderBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(244, 63, 94, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(244, 63, 94, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  refreshBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#cbd5e1',
    marginTop: 12,
  },
  emptyDesc: {
    fontSize: 13,
    color: '#64748b',
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  messagesList: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    paddingBottom: 8,
    gap: 10,
  },
  bubbleWrap: {
    flexDirection: 'row',
    maxWidth: '82%',
    alignItems: 'flex-end',
    gap: 8,
  },
  bubbleWrapMe: {
    alignSelf: 'flex-end',
  },
  bubbleWrapPartner: {
    alignSelf: 'flex-start',
  },
  partnerAvatar: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#6366f1',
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
    backgroundColor: '#4f46e5',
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
    color: '#e2e8f0',
  },
  bubbleFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    marginTop: 4,
  },
  bubbleTime: {
    fontSize: 10,
    color: 'rgba(255, 255, 255, 0.5)',
  },
  sendingIndicator: {
    paddingHorizontal: 16,
    paddingVertical: 4,
  },
  sendingText: {
    fontSize: 11,
    color: '#818cf8',
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 12,
    paddingTop: 10,
    backgroundColor: 'rgba(15, 23, 42, 0.98)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    gap: 8,
  },
  textInput: {
    flex: 1,
    backgroundColor: 'rgba(30, 41, 59, 0.9)',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    color: '#ffffff',
    fontSize: 14,
    maxHeight: 110,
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
  attachPhotoBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  voiceMicBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#0284c7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelVoiceBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordingBanner: {
    flex: 1,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.38)',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 8,
  },
  recordingDot: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: '#ef4444',
  },
  recordingBannerText: {
    color: '#fecaca',
    fontSize: 13,
    fontWeight: '700',
  },
  chatImageThumb: {
    width: 210,
    height: 210,
    borderRadius: 14,
    backgroundColor: '#0f172a',
  },
  audioBubbleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 170,
    paddingVertical: 2,
  },
  audioPlayBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  audioPlayBtnActive: {
    backgroundColor: '#10b981',
  },
  waveformBarsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    flex: 1,
  },
  waveBar: {
    width: 3,
    borderRadius: 2,
  },
  audioDurationText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#e2e8f0',
  },
  lightboxBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lightboxCloseBtn: {
    position: 'absolute',
    top: 48,
    right: 20,
    zIndex: 10,
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lightboxImg: {
    width: '94%',
    height: '78%',
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  sheetCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#0f172a',
    borderRadius: 22,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(96, 165, 250, 0.28)',
    gap: 10,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  sheetTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#ffffff',
  },
  sheetOptionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(30, 41, 59, 0.75)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.16)',
  },
  sheetOptionIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetOptionText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    color: '#f1f5f9',
  },
  reportSubText: {
    fontSize: 12,
    color: '#94a3b8',
    lineHeight: 17,
    marginBottom: 4,
  },
  reasonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(30, 41, 59, 0.6)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.14)',
  },
  reasonRowActive: {
    borderColor: '#fb7185',
    backgroundColor: 'rgba(244, 63, 94, 0.12)',
  },
  reasonText: {
    flex: 1,
    fontSize: 13,
    color: '#cbd5e1',
  },
  reportNoteInput: {
    marginTop: 6,
    minHeight: 54,
    maxHeight: 96,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.2)',
    backgroundColor: 'rgba(15, 23, 42, 0.7)',
    color: '#f8fafc',
    fontSize: 12.5,
    paddingHorizontal: 12,
    paddingVertical: 9,
    textAlignVertical: 'top',
  },
  reportBlockBtn: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.35)',
    backgroundColor: 'rgba(220, 38, 38, 0.12)',
  },
  reportBlockBtnText: {
    color: '#fca5a5',
    fontSize: 12.5,
    fontWeight: '700',
  },
  reportCancelBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
  },
  reportCancelText: {
    color: '#cbd5e1',
    fontSize: 13,
    fontWeight: '700',
  },
  reportSubmitBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: '#e11d48',
    alignItems: 'center',
  },
  reportSubmitText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '800',
  },
  supportIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    position: 'relative',
  },
  supportIconBtnIdle: {
    backgroundColor: 'rgba(251, 191, 36, 0.1)',
    borderColor: 'rgba(251, 191, 36, 0.35)',
  },
  supportIconBtnActive: {
    backgroundColor: 'rgba(52, 211, 153, 0.2)',
    borderColor: '#34d399',
  },
  supportActiveDot: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#34d399',
  },
  textInputSupportActive: {
    borderColor: 'rgba(52, 211, 153, 0.45)',
    backgroundColor: 'rgba(16, 42, 38, 0.55)',
  },
  autoTranslateStrip: {
    backgroundColor: 'rgba(15, 23, 42, 0.98)',
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 2,
    borderTopWidth: 1,
    borderTopColor: 'rgba(52, 211, 153, 0.18)',
  },
  autoTranslatePill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.35)',
  },
  autoTranslateDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#34d399',
  },
  autoTranslatePillClone: {
    backgroundColor: 'rgba(139, 92, 246, 0.16)',
    borderColor: 'rgba(167, 139, 250, 0.42)',
  },
  autoTranslateDotClone: {
    backgroundColor: '#a78bfa',
  },
  autoTranslateText: {
    color: '#a7f3d0',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  autoTranslateTextClone: {
    color: '#ddd6fe',
  },
  autoTranslateCloseBtn: {
    marginLeft: 2,
    padding: 2,
  },
  supportPopoverBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.35)',
    justifyContent: 'flex-end',
    paddingHorizontal: 14,
  },
  supportPopoverCard: {
    alignSelf: 'flex-start',
    width: '88%',
    maxWidth: 320,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: '#0f172a',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.3)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 14,
    elevation: 10,
  },
  supportPopoverIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(251, 191, 36, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.3)',
  },
  supportPopoverIconWrapActive: {
    backgroundColor: 'rgba(52, 211, 153, 0.16)',
    borderColor: 'rgba(52, 211, 153, 0.45)',
  },
  supportPopoverIconWrapClone: {
    backgroundColor: 'rgba(139, 92, 246, 0.2)',
    borderColor: 'rgba(167, 139, 250, 0.5)',
  },
  supportPopoverCardColumn: {
    alignSelf: 'flex-start',
    width: '92%',
    maxWidth: 340,
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 16,
    backgroundColor: '#0f172a',
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.35)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 14,
    elevation: 10,
  },
  supportPopoverHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  supportSegmentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderRadius: 11,
    padding: 3,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.2)',
  },
  supportSegmentBtn: {
    flex: 1,
    paddingVertical: 7,
    paddingHorizontal: 6,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  supportSegmentBtnOff: {
    backgroundColor: 'rgba(148, 163, 184, 0.22)',
  },
  supportSegmentBtnAi: {
    backgroundColor: 'rgba(16, 185, 129, 0.28)',
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.5)',
  },
  supportSegmentBtnClone: {
    backgroundColor: 'rgba(139, 92, 246, 0.35)',
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.6)',
  },
  supportSegmentBtnUnavailable: {
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.35)',
  },
  supportSegmentText: {
    color: '#94a3b8',
    fontSize: 11.5,
    fontWeight: '700',
  },
  supportSegmentTextUnavailable: {
    color: '#fca5a5',
    fontSize: 10.5,
  },
  supportSegmentTextActive: {
    color: '#ffffff',
  },
  supportPopoverTitle: {
    color: '#f8fafc',
    fontSize: 13,
    fontWeight: '800',
  },
  supportProTag: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 5,
    backgroundColor: 'rgba(251, 191, 36, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.45)',
  },
  supportProTagText: {
    color: '#fbbf24',
    fontSize: 9,
    fontWeight: '900',
  },
  supportPopoverSub: {
    color: '#94a3b8',
    fontSize: 11,
    marginTop: 1,
  },
  miniToggleTrack: {
    width: 40,
    height: 22,
    borderRadius: 11,
    padding: 2,
    justifyContent: 'center',
  },
  miniToggleTrackOff: {
    backgroundColor: 'rgba(148, 163, 184, 0.25)',
  },
  miniToggleTrackOn: {
    backgroundColor: '#10b981',
  },
  miniToggleThumb: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#ffffff',
  },
  miniToggleThumbOff: {
    alignSelf: 'flex-start',
  },
  miniToggleThumbOn: {
    alignSelf: 'flex-end',
  },
  premiumActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
  },
  premiumBtnShadow: {
    borderRadius: 11,
    shadowColor: '#6366f1',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.28,
    shadowRadius: 5,
    elevation: 3,
  },
  premiumActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5.5,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  premiumActionText: {
    color: '#ffffff',
    fontSize: 11.5,
    fontWeight: '600',
  },
  aiResultCard: {
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: 'rgba(99, 102, 241, 0.35)',
    gap: 2,
  },
  aiResultCardTranslated: {
    borderColor: 'rgba(16, 185, 129, 0.38)',
    backgroundColor: 'rgba(6, 78, 59, 0.25)',
  },
  aiResultLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: '#93c5fd',
  },
  aiResultText: {
    fontSize: 12.5,
    color: '#e0f2fe',
    lineHeight: 17.5,
  },
  blurredWrap: {
    gap: 6,
    marginTop: 2,
  },
  blurredTextBlock: {
    borderRadius: 9,
    paddingHorizontal: 9,
    paddingVertical: 6,
    backgroundColor: 'rgba(15, 23, 42, 0.42)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.14)',
  },
  blurredLine: {
    fontSize: 11.5,
    lineHeight: 15.5,
    color: 'rgba(226, 232, 240, 0.06)',
    textShadowColor: 'rgba(203, 213, 225, 0.55)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 9,
  },
  compactFooterActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginTop: 1,
  },
  compactTranscriptLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  compactTranscriptText: {
    color: '#cbd5e1',
    fontSize: 11,
    fontWeight: '600',
  },
  subtleActionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 8,
    backgroundColor: 'rgba(15, 23, 42, 0.35)',
    borderWidth: 1,
    borderColor: 'rgba(165, 243, 252, 0.24)',
  },
  subtleActionChipText: {
    color: '#cbd5e1',
    fontSize: 10.5,
    fontWeight: '600',
  },
  subtleInlineAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 1,
  },
  subtleInlineActionText: {
    color: '#94a3b8',
    fontSize: 11,
    fontWeight: '600',
  },
  compactTranslateShadow: {
    borderRadius: 9,
    shadowColor: '#10b981',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 2,
  },
  compactTranslatePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  compactTranslateText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '600',
  },
  compactListenPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 9,
    backgroundColor: 'rgba(139, 92, 246, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.35)',
  },
  compactListenText: {
    color: '#ddd6fe',
    fontSize: 11,
    fontWeight: '600',
  },
});
