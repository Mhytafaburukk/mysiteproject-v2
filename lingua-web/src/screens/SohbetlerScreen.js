// src/screens/SohbetlerScreen.js - Conversations List with Unread (+1..4+ new messages) & Long-Press Delete / Report
import React, { useState, useEffect, useRef } from 'react';
import {
  AppState,
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  TextInput,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useAuth } from '../context/AuthContext';
import { useNav } from '../context/NavigationContext';
import { auth } from '../services/firebase';
import FirebaseService, { checkDmSignal } from '../services/firebaseService';
import { isFirestoreQuotaExhausted } from '../services/firestoreRest';
import Header from '../components/Header';
import ModernAlertModal from '../components/ModernAlertModal';
import Storage from '../services/storage';
import Api from '../services/api';
import { decryptNotificationText } from '../services/notifications';
import { getUserAvatar, setCachedUserAvatar } from '../utils/avatar';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { useIsDesktop } from '../hooks/useWebLayout';
import ChatsPage from '../web/pages/ChatsPage';
import DirectMessageScreen from './DirectMessageScreen';

const SOHBET_REPORT_REASONS = [
  { key: 'inappropriate', label: 'Uygunsuz İçerik / Davranış' },
  { key: 'harassment', label: 'Taciz veya Hakaret' },
  { key: 'spam', label: 'Spam / Reklam' },
  { key: 'scam', label: 'Dolandırıcılık Şüphesi' },
  { key: 'impersonation', label: 'Sahte / Taklit Hesap' },
  { key: 'other', label: 'Diğer' },
];

export default function SohbetlerScreen() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { getPageTheme } = useTheme();
  const theme = getPageTheme('Sohbetler');
  const { navigate, screenParams } = useNav();
  const isDesktop = useIsDesktop(); // [web] list and conversation side by side

  const [conversations, setConversations] = useState([]);
  const [userMap, setUserMap] = useState({});
  const [loading, setLoading] = useState(true);

  // Long-press action sheet & confirmation modals
  const [actionTarget, setActionTarget] = useState(null);
  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [reportModalTarget, setReportModalTarget] = useState(null);
  const [selectedReportReason, setSelectedReportReason] = useState('inappropriate');
  const [reportNote, setReportNote] = useState('');
  const [reportingBusy, setReportingBusy] = useState(false);
  const [alertModal, setAlertModal] = useState({
    visible: false,
    title: '',
    message: '',
    icon: 'shield-checkmark-outline',
    iconColor: '#34d399',
  });

  const hasDisplayedRef = useRef(false);
  const lastUsersFetchRef = useRef(0);
  const lastConvSyncRef = useRef(0);
  const lastSafetyConvSyncRef = useRef(0);

  useEffect(() => {
    loadConversations();
    const poll = setInterval(() => {
      if (AppState.currentState === 'active') {
        loadConversations(true);
      }
    }, 25000);
    return () => clearInterval(poll);
  }, []);

  const loadConversations = async (silent = false) => {
    const myName = user?.username || 'User';
    const convCacheKey = `CONVLIST_${myName}`;
    let hadCached = hasDisplayedRef.current;
    if (!silent) {
      try {
        const cached = await Storage.get(convCacheKey, null);
        if (Array.isArray(cached) && cached.length > 0) {
          const filteredCached = cached.filter(
            (c) => c?.partner && c.partner !== 'English_Mentor' && c.partner !== 'English_AI'
          );
          if (filteredCached.length > 0) {
            hasDisplayedRef.current = true;
            hadCached = true;
            setConversations(filteredCached);
            setLoading(false);
          }
        }
      } catch (_) {}
      if (!hadCached) setLoading(true);
    }
    if (isFirestoreQuotaExhausted()) {
      setLoading(false);
      return;
    }
    if (silent && hasDisplayedRef.current) {
      const sig = await checkDmSignal({ username: myName });
      if (
        sig?.ok &&
        sig.userTs <= lastConvSyncRef.current &&
        Date.now() - lastSafetyConvSyncRef.current < 150000
      ) {
        return;
      }
    }
    const seenMapKey = `@dm_seen_${myName.trim().toLowerCase()}`;

    try {
      const myUid = `uid_${myName.trim().toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
      const myFbUid = String(auth?.currentUser?.uid || '').trim();
      const shouldFetchUsers =
        !silent ||
        Object.keys(userMap).length === 0 ||
        Date.now() - lastUsersFetchRef.current > 120000;

      const [convMessages, allUsers, seenMapRaw, blockedInfo] = await Promise.all([
        FirebaseService.getConversationMessagesForUser(myName, myFbUid, myUid, { light: silent }),
        shouldFetchUsers ? Api.getAllUsers() : Promise.resolve(null),
        Storage.get(seenMapKey, {}),
        Api.getBlockedUsers(),
      ]);

      const seenMap = seenMapRaw && typeof seenMapRaw === 'object' ? seenMapRaw : {};

      const uMap = { ...userMap };
      if (Array.isArray(allUsers)) {
        lastUsersFetchRef.current = Date.now();
        allUsers.forEach(u => {
          if (u && u.username) {
            uMap[u.username.toLowerCase()] = u;
            if (u.profilePic) {
              setCachedUserAvatar(u.username, u.profilePic);
            }
          }
        });
        setUserMap(uMap);
      }

      const pairMap = {};
      const seenDocIds = new Set();

      const formatDecodedMsg = (data, pairId, sender, receiver) => {
        if (data?.messageType === 'image') return '📷 Photo';
        if (data?.messageType === 'audio') return '🎤 Voice message';
        const decoded = decryptNotificationText(
          data?.content || '',
          pairId,
          sender,
          receiver
        ).trim();
        return decoded;
      };

      const processMessages = (rows) => {
        if (!Array.isArray(rows)) return;
        rows.forEach(data => {
          const docId = data?.id;
          if (!docId || seenDocIds.has(docId)) return;
          seenDocIds.add(docId);
          const { pairId: rawPairId, sender, receiver, createdAt, senderPic } = data;
          if (sender && senderPic) {
            setCachedUserAvatar(sender, senderPic);
          }
          const isMeSender = String(sender || '').toLowerCase() === myName.toLowerCase();
          const partner = isMeSender ? receiver : sender;
          if (!partner || String(partner).toLowerCase() === myName.toLowerCase()) return;
          if (
            partner === 'English_Mentor' ||
            partner === 'English_AI' ||
            uMap[partner.toLowerCase()]?.isAI ||
            uMap[partner.toLowerCase()]?.contentHidden ||
            blockedInfo?.usernames?.has(partner.toLowerCase()) ||
            (uMap[partner.toLowerCase()]?.firebaseUid &&
              blockedInfo?.uids?.has(String(uMap[partner.toLowerCase()].firebaseUid)))
          ) {
            return;
          }

          const pairId = rawPairId || [myName, partner].sort().join('___');
          const decodedText = formatDecodedMsg(data, pairId, sender, receiver);

          if (!pairMap[pairId]) {
            pairMap[pairId] = {
              pairId,
              partner,
              createdAt: createdAt || '',
              lastMessage: decodedText,
              incomingDates: [],
              incomingMessages: [],
            };
          }

          if ((createdAt || '') >= pairMap[pairId].createdAt) {
            pairMap[pairId].createdAt = createdAt || '';
            if (decodedText) {
              pairMap[pairId].lastMessage = decodedText;
            }
          }

          if (!isMeSender) {
            pairMap[pairId].incomingDates.push(createdAt || '');
            if (decodedText) {
              pairMap[pairId].incomingMessages.push({
                createdAt: createdAt || '',
                text: decodedText,
              });
            }
          }
        });
      };

      processMessages(convMessages);

      const list = Object.values(pairMap)
        .map((conv) => {
          const seenEntry =
            seenMap[conv.pairId] ||
            seenMap[[myName, conv.partner].sort().join('___')];
          let unreadCount = 0;
          let unreadPreviewLines = [];
          const sortedIncoming = [...conv.incomingMessages].sort(
            (a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0)
          );

          if (!seenEntry) {
            unreadCount = conv.incomingDates.length;
            unreadPreviewLines = sortedIncoming.slice(-4).map((m) => m.text);
          } else if (seenEntry.seenAt) {
            const unreadObjs = sortedIncoming.filter((m) => m.createdAt > seenEntry.seenAt);
            unreadCount = unreadObjs.length;
            unreadPreviewLines = unreadObjs.slice(-4).map((m) => m.text);
          } else if (typeof seenEntry.seenCount === 'number') {
            unreadCount = Math.max(0, conv.incomingDates.length - seenEntry.seenCount);
            unreadPreviewLines = sortedIncoming.slice(-Math.min(4, unreadCount || 1)).map((m) => m.text);
          }
          return {
            ...conv,
            unreadCount,
            unreadPreviewText: unreadPreviewLines.join('\n'),
          };
        })
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

      if (list.length > 0 || (!hadCached && !isFirestoreQuotaExhausted())) {
        hasDisplayedRef.current = list.length > 0;
        setConversations(list);
      }
      const nowConv = Date.now();
      lastConvSyncRef.current = nowConv;
      lastSafetyConvSyncRef.current = nowConv;
      if (list.length > 0) {
        Storage.set(convCacheKey, list.slice(0, 40)).catch(() => {});
      }
    } catch (e) {
      console.warn('SohbetlerScreen loadConversations error:', e);
      try {
        const cached = await Storage.get('CONVLIST_' + (user?.username || 'User'));
        if (Array.isArray(cached)) {
          setConversations(
            cached.filter(
              (c) => c?.partner && c.partner !== 'English_Mentor' && c.partner !== 'English_AI'
            )
          );
        }
      } catch (_) {}
    } finally {
      setLoading(false);
    }
  };

  // [web] Called by the open conversation.
  const handleLatest = (partner, message) => {
    const text = message.messageType === 'image' ? '📷 Photo' : message.messageType === 'audio' ? '🎤 Voice message' : message.content;
    const createdAt = message.createdAt || message.created_at || new Date().toISOString();
    setConversations((prev) => {
      const old = prev.find((c) => c.partner === partner);
      if (old && old.createdAt >= createdAt && !old.unreadCount) return prev;
      const next = { ...(old || { pairId: [user?.username || 'User', partner].sort().join('___'), partner, incomingDates: [], incomingMessages: [] }), unreadCount: 0, unreadPreviewText: '' };
      if (!old || createdAt >= old.createdAt) Object.assign(next, { createdAt, lastMessage: text });
      return [next, ...prev.filter((c) => c.partner !== partner)].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    });
  };

  const formatTime = (iso) => {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch { return ''; }
  };

  const formatUnreadLabel = (count = 0) => {
    const n = Number(count) || 0;
    if (n <= 0) return '';
    if (n === 1) return '+1 new message';
    if (n <= 4) return `+${n} new messages`;
    return '4+ new messages';
  };

  const handleConfirmDeleteConversation = async () => {
    if (!deleteConfirmTarget || deletingBusy) return;
    setDeletingBusy(true);
    try {
      const myName = user?.username || 'User';
      await Api.deleteConversation(myName, deleteConfirmTarget.partner);
      setConversations((prev) => prev.filter((c) => c.pairId !== deleteConfirmTarget.pairId));
      setDeleteConfirmTarget(null);
    } finally {
      setDeletingBusy(false);
    }
  };

  const handleOpenReportFromSheet = (targetConv) => {
    setActionTarget(null);
    if (!targetConv?.partner) return;
    setTimeout(() => {
      setSelectedReportReason('inappropriate');
      setReportNote('');
      setReportModalTarget(targetConv);
    }, 160);
  };

  const handleSubmitReportModal = async () => {
    if (!reportModalTarget?.partner || reportingBusy) return;
    setReportingBusy(true);
    try {
      const targetConv = reportModalTarget;
      const partnerObj = userMap[(targetConv.partner || '').toLowerCase()] || null;
      const res = await Api.reportUser({
        reporter: user?.username || 'User',
        targetUsername: targetConv.partner,
        reportedUid: partnerObj?.firebaseUid || '',
        chatId: targetConv.pairId || null,
        reason: selectedReportReason,
        note: reportNote.trim() || 'Sohbet listesinden şikayet edildi',
      });
      setReportModalTarget(null);
      setReportNote('');
      setTimeout(() => {
        if (res?.success) {
          if (res.autoHidden) {
            setConversations((prev) => prev.filter((c) => c.pairId !== targetConv.pairId));
          }
          setAlertModal({
            visible: true,
            title: 'Şikayet Alındı',
            message: res.message || 'Şikayetin alındı, inceleyeceğiz.',
            icon: 'shield-checkmark-outline',
            iconColor: '#34d399',
          });
        } else if (res?.duplicate) {
          setAlertModal({
            visible: true,
            title: 'Zaten Şikayet Edildi',
            message: res.error || 'Bu kullanıcıyı zaten şikayet ettiniz.',
            icon: 'information-circle-outline',
            iconColor: '#f59e0b',
          });
        } else {
          setAlertModal({
            visible: true,
            title: 'Şikayet Gönderilemedi',
            message: res?.error || 'Şikayet gönderilirken bir hata oluştu.',
            icon: 'alert-circle-outline',
            iconColor: '#fb7185',
          });
        }
      }, 150);
    } finally {
      setReportingBusy(false);
    }
  };

  const renderConversation = ({ item }) => {
    const partnerObj = userMap[(item.partner || '').toLowerCase()] || item.partner;
    const unreadLabel = formatUnreadLabel(item.unreadCount);
    const hasUnread = Boolean(unreadLabel);

    return (
      <TouchableOpacity
        style={[
          styles.convRow,
          { backgroundColor: theme.surfaceTint1, borderColor: theme.borderTint || theme.border },
          hasUnread && { borderColor: theme.success, backgroundColor: theme.successSoft },
        ]}
        onPress={() => {
          navigate('DirectMessage', { partner: item.partner });
        }}
        onLongPress={() => setActionTarget(item)}
        delayLongPress={260}
        activeOpacity={0.78}
      >
        <TouchableOpacity
          style={[styles.avatar, { backgroundColor: theme.surfaceTint2 }]}
          onPress={() => navigate('OtherProfile', { targetUsername: item.partner })}
          activeOpacity={0.8}
        >
          <Image
            source={{ uri: getUserAvatar(partnerObj) }}
            style={{ width: '100%', height: '100%', borderRadius: 24 }}
          />
        </TouchableOpacity>

        <View style={{ flex: 1 }}>
          <View style={styles.partnerNameRow}>
            <Text style={[styles.partnerName, { color: theme.textPrimary }]} numberOfLines={1}>{item.partner}</Text>
            {hasUnread && (
              <View style={[styles.unreadBadgePill, { backgroundColor: theme.successSoft, borderColor: theme.success }]}>
                <Text style={[styles.unreadBadgeText, { color: theme.successStrong }]}>{unreadLabel}</Text>
              </View>
            )}
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 5, marginTop: 3 }}>
            <Text
              style={[
                styles.lastMsg,
                { marginTop: 0, color: hasUnread ? theme.successStrong : theme.textSecondary },
                hasUnread && { fontWeight: '700' },
              ]}
              numberOfLines={hasUnread ? 4 : 1}
            >
              {hasUnread && item.unreadPreviewText
                ? item.unreadPreviewText
                : item.lastMessage
                ? item.lastMessage
                : t('noMessagesYet')}
            </Text>
          </View>
        </View>

        <View style={styles.rightCol}>
          <Text style={[styles.timeText, { color: hasUnread ? theme.successStrong : theme.textSecondary }, hasUnread && { fontWeight: '700' }]}>
            {formatTime(item.createdAt)}
          </Text>
          <TouchableOpacity
            onPress={() => setActionTarget(item)}
            style={styles.moreDotsBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="ellipsis-horizontal" size={16} color={theme.textSecondary} />
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    );
  };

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

  if (isDesktop) {
    const partner = screenParams?.partner || '';
    return (
      <>
        <ChatsPage
          {...{ conversations, userMap, loading, partner }} onReload={() => loadConversations(false)}
          deleting={{
            target: deleteConfirmTarget, busy: deletingBusy, onOpen: setDeleteConfirmTarget, onCancel: () => setDeleteConfirmTarget(null),
            onConfirm: async () => { const open = deleteConfirmTarget?.partner === partner; await handleConfirmDeleteConversation(); if (open) navigate('Sohbetler'); },
          }}
          report={{
            target: reportModalTarget, onOpen: handleOpenReportFromSheet,
            form: { reasons: SOHBET_REPORT_REASONS, reason: selectedReportReason, onReason: setSelectedReportReason, note: reportNote, onNote: setReportNote, busy: reportingBusy, onSubmit: handleSubmitReportModal, onClose: () => setReportModalTarget(null) },
          }}
        >
          {partner ? <DirectMessageScreen key={partner} onLatest={handleLatest} /> : null}
        </ChatsPage>
        {alertWindow}
      </>
    );
  }

  return (
    <LinearGradient
      colors={theme.bg}
      locations={[0, 0.4, 1]}
      style={styles.container}
    >
      <Header
        title={t('tabChats')}
        showBack={false}
        gradientColors={theme.header}
        accentColor={theme.accent}
        rightElement={
          <TouchableOpacity onPress={() => loadConversations(false)} style={[styles.refreshBtn, { backgroundColor: theme.accentSoft }]}>
            <Ionicons name="refresh" size={18} color={theme.accent} />
          </TouchableOpacity>
        }
      />

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={theme.accent} />
        </View>
      ) : conversations.length === 0 ? (
        <View style={styles.center}>
          <Ionicons name="chatbubbles-outline" size={56} color={theme.accent} />
          <Text style={[styles.emptyTitle, Boolean(theme?.isLight) && { color: '#0f172a' }]}>{t('noChatsTitle')}</Text>
          <Text style={styles.emptyDesc}>
            {t('noChatsDesc')}
          </Text>
          <TouchableOpacity
            style={[styles.goHomeBtn, { backgroundColor: theme.accent }]}
            onPress={() => navigate('Dashboard')}
          >
            <Text style={[styles.goHomeBtnText, { color: theme.accentText || '#050811' }]}>{t('goHomeBtn')}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={conversations}
          keyExtractor={(item) => String(item.pairId)}
          renderItem={renderConversation}
          getItemLayout={(_data, index) => ({ length: 84, offset: 84 * index, index })}
          initialNumToRender={12}
          maxToRenderPerBatch={10}
          windowSize={7}
          updateCellsBatchingPeriod={40}
          removeClippedSubviews={Platform.OS === 'android'}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            <Text style={[styles.holdHintText, { color: theme.textSecondary }]}>
              {t('chatLongPressTip')}
            </Text>
          }
          ItemSeparatorComponent={ConversationSeparator}
        />
      )}

      {/* Long-Press Action Modal (View Profile, Report User, Delete Chat) */}
      <Modal
        visible={Boolean(actionTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => setActionTarget(null)}
      >
        <View style={[styles.sheetBackdrop, theme?.isLight && { backgroundColor: 'rgba(15, 23, 42, 0.45)' }]}>
          <View style={[styles.sheetCard, { backgroundColor: theme.modalSurface || theme.surfaceSolid, borderColor: theme.borderStrong || theme.borderTint }]}>
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, { color: theme.textPrimary }]}>@{actionTarget?.partner}</Text>
              <TouchableOpacity onPress={() => setActionTarget(null)}>
                <Ionicons name="close" size={22} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={[styles.sheetOptionBtn, { backgroundColor: theme.surfaceTint1, borderColor: theme.borderTint || theme.border }]}
              onPress={() => {
                const targetName = actionTarget?.partner;
                setActionTarget(null);
                if (targetName) navigate('OtherProfile', { targetUsername: targetName });
              }}
              activeOpacity={0.8}
            >
              <View style={[styles.sheetIconBox, { backgroundColor: theme.infoSoft }]}>
                <Ionicons name="person-outline" size={19} color={theme.infoStrong} />
              </View>
              <Text style={[styles.sheetOptionText, { color: theme.textPrimary }]}>View Profile</Text>
              <Ionicons name="chevron-forward" size={17} color={theme.textSecondary} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.sheetOptionBtn, { backgroundColor: theme.surfaceTint1, borderColor: theme.borderTint || theme.border }]}
              onPress={() => handleOpenReportFromSheet(actionTarget)}
              activeOpacity={0.8}
            >
              <View style={[styles.sheetIconBox, { backgroundColor: theme.warningSoft }]}>
                <Ionicons name="flag-outline" size={19} color={theme.warningStrong} />
              </View>
              <Text style={[styles.sheetOptionText, { color: theme.warningStrong }]}>Report User</Text>
              <Ionicons name="chevron-forward" size={17} color={theme.textSecondary} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.sheetOptionBtn, { backgroundColor: theme.dangerSoft, borderColor: theme.danger }]}
              onPress={() => {
                const target = actionTarget;
                setActionTarget(null);
                setDeleteConfirmTarget(target);
              }}
              activeOpacity={0.8}
            >
              <View style={[styles.sheetIconBox, { backgroundColor: theme.dangerSoft }]}>
                <Ionicons name="trash-outline" size={19} color={theme.dangerStrong} />
              </View>
              <Text style={[styles.sheetOptionText, { color: theme.dangerStrong }]}>Delete Conversation</Text>
              <Ionicons name="chevron-forward" size={17} color={theme.dangerStrong} />
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Delete Conversation Modern Confirmation */}
      {/* Report Reason Modal from Chats Long-Press */}
      <Modal
        visible={Boolean(reportModalTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => { if (!reportingBusy) setReportModalTarget(null); }}
      >
        <View style={[styles.sheetBackdrop, theme?.isLight && { backgroundColor: 'rgba(15, 23, 42, 0.45)' }]}>
          <View style={[styles.sheetCard, { backgroundColor: theme.modalSurface || theme.surfaceSolid, borderColor: theme.borderStrong || theme.borderTint }]}>
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, { color: theme.textPrimary }]}>Şikayet Et: @{reportModalTarget?.partner}</Text>
              <TouchableOpacity onPress={() => { if (!reportingBusy) setReportModalTarget(null); }}>
                <Ionicons name="close" size={22} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>

            <View style={{ gap: 6 }}>
              {SOHBET_REPORT_REASONS.map((r) => {
                const active = selectedReportReason === r.key;
                return (
                  <TouchableOpacity
                    key={r.key}
                    style={[
                      styles.reportReasonRow,
                      {
                        backgroundColor: active ? theme.warningSoft : theme.surfaceTint1,
                        borderColor: active ? theme.warning : (theme.borderTint || theme.border),
                      },
                    ]}
                    onPress={() => setSelectedReportReason(r.key)}
                    activeOpacity={0.8}
                  >
                    <Ionicons
                      name={active ? 'radio-button-on' : 'radio-button-off'}
                      size={16}
                      color={active ? theme.warningStrong : theme.textSecondary}
                    />
                    <Text style={[styles.reportReasonText, { color: theme.textPrimary }]}>{r.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TextInput
              style={[
                styles.reportNoteInput,
                {
                  color: theme.textPrimary,
                  backgroundColor: theme.surfaceTint1,
                  borderColor: theme.borderTint || theme.border,
                },
              ]}
              placeholder="Ek açıklama (isteğe bağlı)..."
              placeholderTextColor={theme.textMuted}
              value={reportNote}
              onChangeText={setReportNote}
              multiline
              maxLength={300}
            />

            <TouchableOpacity
              style={[styles.reportSubmitBtn, { backgroundColor: theme.warningStrong || '#f59e0b' }, reportingBusy && { opacity: 0.7 }]}
              onPress={handleSubmitReportModal}
              disabled={reportingBusy}
              activeOpacity={0.82}
            >
              {reportingBusy ? (
                <ActivityIndicator size="small" color="#050811" />
              ) : (
                <>
                  <Ionicons name="flag" size={15} color="#050811" />
                  <Text style={styles.reportSubmitText}>Şikayeti Gönder</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <ModernAlertModal
        visible={Boolean(deleteConfirmTarget)}
        title={`Delete chat with @${deleteConfirmTarget?.partner || ''}?`}
        message="This conversation and its messages will be permanently deleted."
        icon="trash-outline"
        destructive
        loading={deletingBusy}
        confirmText="Delete Chat"
        cancelText={t('cancelBtn')}
        onCancel={() => setDeleteConfirmTarget(null)}
        onConfirm={handleConfirmDeleteConversation}
      />

      {/* Report Reason Modal from Chats Long-Press */}
      <Modal
        visible={Boolean(reportModalTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => { if (!reportingBusy) setReportModalTarget(null); }}
      >
        <View style={[styles.sheetBackdrop, theme?.isLight && { backgroundColor: 'rgba(15, 23, 42, 0.45)' }]}>
          <View style={[styles.sheetCard, { backgroundColor: theme.modalSurface || theme.surfaceSolid, borderColor: theme.borderStrong || theme.borderTint }]}>
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, { color: theme.textPrimary }]}>Şikayet Et: @{reportModalTarget?.partner}</Text>
              <TouchableOpacity onPress={() => { if (!reportingBusy) setReportModalTarget(null); }}>
                <Ionicons name="close" size={22} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>

            <View style={{ gap: 6 }}>
              {SOHBET_REPORT_REASONS.map((r) => {
                const active = selectedReportReason === r.key;
                return (
                  <TouchableOpacity
                    key={r.key}
                    style={[
                      styles.reportReasonRow,
                      {
                        backgroundColor: active ? theme.warningSoft : theme.surfaceTint1,
                        borderColor: active ? theme.warning : (theme.borderTint || theme.border),
                      },
                    ]}
                    onPress={() => setSelectedReportReason(r.key)}
                    activeOpacity={0.8}
                  >
                    <Ionicons
                      name={active ? 'radio-button-on' : 'radio-button-off'}
                      size={16}
                      color={active ? theme.warningStrong : theme.textSecondary}
                    />
                    <Text style={[styles.reportReasonText, { color: theme.textPrimary }]}>{r.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TextInput
              style={[
                styles.reportNoteInput,
                {
                  color: theme.textPrimary,
                  backgroundColor: theme.surfaceTint1,
                  borderColor: theme.borderTint || theme.border,
                },
              ]}
              placeholder="Ek açıklama (isteğe bağlı)..."
              placeholderTextColor={theme.textMuted}
              value={reportNote}
              onChangeText={setReportNote}
              multiline
              maxLength={300}
            />

            <TouchableOpacity
              style={[styles.reportSubmitBtn, { backgroundColor: theme.warningStrong || '#f59e0b' }, reportingBusy && { opacity: 0.7 }]}
              onPress={handleSubmitReportModal}
              disabled={reportingBusy}
              activeOpacity={0.82}
            >
              {reportingBusy ? (
                <ActivityIndicator size="small" color="#050811" />
              ) : (
                <>
                  <Ionicons name="flag" size={15} color="#050811" />
                  <Text style={styles.reportSubmitText}>Şikayeti Gönder</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {alertWindow}
    </LinearGradient>
  );
}

const ConversationSeparator = React.memo(function ConversationSeparator() {
  return <View style={styles.separator} />;
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  refreshBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(167, 139, 250, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  holdHintText: {
    fontSize: 11,
    color: '#64748b',
    textAlign: 'center',
    marginBottom: 10,
  },
  list: {
    padding: 16,
    paddingTop: 12,
  },
  convRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(26, 16, 50, 0.78)',
    borderRadius: 16,
    padding: 14,
    gap: 12,
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.16)',
  },
  separator: {
    height: 8,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#6d28d9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  partnerNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  partnerName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#f1f5f9',
  },
  unreadBadgePill: {
    backgroundColor: 'rgba(16, 185, 129, 0.22)',
    borderWidth: 1,
    borderColor: '#34d399',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  unreadBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#34d399',
  },
  lastMsg: {
    fontSize: 12,
    color: '#a78bfa',
    marginTop: 3,
  },
  rightCol: {
    alignItems: 'flex-end',
    gap: 6,
  },
  timeText: {
    fontSize: 11,
    color: '#64748b',
  },
  moreDotsBtn: {
    padding: 2,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 32,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#e2e8f0',
  },
  emptyDesc: {
    fontSize: 13,
    color: '#94a3b8',
    textAlign: 'center',
    lineHeight: 19,
  },
  goHomeBtn: {
    backgroundColor: '#7c3aed',
    paddingVertical: 11,
    paddingHorizontal: 24,
    borderRadius: 12,
    marginTop: 8,
  },
  goHomeBtnText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 13,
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
    maxWidth: 350,
    backgroundColor: '#0f172a',
    borderRadius: 22,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.32)',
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
    backgroundColor: 'rgba(30, 41, 59, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.16)',
  },
  sheetIconBox: {
    width: 36,
    height: 36,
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
  reportReasonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  reportReasonText: {
    fontSize: 13,
    fontWeight: '600',
  },
  reportNoteInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    minHeight: 58,
    textAlignVertical: 'top',
    fontSize: 13,
  },
  reportSubmitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 14,
    paddingVertical: 12,
  },
  reportSubmitText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#050811',
  },
});
