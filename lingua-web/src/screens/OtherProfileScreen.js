// src/screens/OtherProfileScreen.js - View Other User's Profile
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Image,
  ActivityIndicator,
  Modal,
  TextInput
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useAuth } from '../context/AuthContext';
import { useNav } from '../context/NavigationContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import Header from '../components/Header';
import ProBadge from '../components/ProBadge';
import ProAuraBackground from '../components/ProAuraBackground';
import ModernAlertModal from '../components/ModernAlertModal';
import Api from '../services/api';
import { getCachedUserInfoSync } from '../services/firebaseService';
import { getUserAvatar, setCachedUserAvatar } from '../utils/avatar';

const PROFILE_REPORT_REASONS = [
  { id: 'spam', label: 'Spam veya istenmeyen reklam' },
  { id: 'harassment', label: 'Taciz veya hakaret içeren dil' },
  { id: 'hate_speech', label: 'Nefret söylemi veya ayrımcılık' },
  { id: 'sexual_content', label: 'Uygunsuz / müstehcen içerik' },
  { id: 'scam', label: 'Dolandırıcılık veya şüpheli bağlantı' },
  { id: 'impersonation', label: 'Sahte profil veya taklit' },
  { id: 'inappropriate', label: 'Topluluk kurallarına aykırı davranış' },
  { id: 'other', label: 'Diğer' },
];

import MemberPage from '../web/pages/MemberPage';
import { AlertDialog } from '../web/dialogs';
import { useIsDesktop } from '../hooks/useWebLayout';

export default function OtherProfileScreen() {
  const { user, following, toggleFollow } = useAuth();
  const { screenParams, navigate } = useNav();
  const { t, languages } = useLanguage();
  const { getPageTheme } = useTheme();
  const theme = getPageTheme('OtherProfile');
  const isLightTheme = Boolean(theme?.isLight);
  const targetUsername = screenParams?.targetUsername || 'English_Mentor';

  const [targetUser, setTargetUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isBlocked, setIsBlocked] = useState(false);
  const [blockBusy, setBlockBusy] = useState(false);
  const [reportModalVisible, setReportModalVisible] = useState(false);
  const [selectedReason, setSelectedReason] = useState(PROFILE_REPORT_REASONS[0].id);
  const [reportNote, setReportNote] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [alertModal, setAlertModal] = useState({
    visible: false,
    title: '',
    message: '',
    icon: 'information-circle-outline',
    iconColor: '#38bdf8',
  });

  const isDesktop = useIsDesktop(); // [web]
  const isFollowing = following.includes(targetUsername);
  const isAiOrSelf =
    Boolean(targetUser?.isAI) ||
    targetUsername === 'English_Mentor' ||
    targetUsername === 'English_AI' ||
    String(targetUsername || '').toLowerCase() === String(user?.username || '').toLowerCase();

  useEffect(() => {
    loadTargetInfo();
  }, [targetUsername]);

  const loadTargetInfo = async () => {
    let cachedUser = null;
    try {
      cachedUser = typeof getCachedUserInfoSync === 'function' ? getCachedUserInfoSync(targetUsername) : null;
    } catch (_) {}
    if (cachedUser) {
      setTargetUser(cachedUser);
      setLoading(false);
    } else {
      setLoading(true);
    }
    try {
      const [data, blockedInfo] = await Promise.all([
        Api.getUserInfo(targetUsername),
        Api.getBlockedUsers(),
      ]);
      if (data && data.profilePic) {
        setCachedUserAvatar(targetUsername, data.profilePic);
      }
      setTargetUser(data);
      const blocked = Boolean(
        blockedInfo?.usernames?.has(String(targetUsername || '').toLowerCase()) ||
          (data?.firebaseUid && blockedInfo?.uids?.has(String(data.firebaseUid)))
      );
      setIsBlocked(blocked);
    } catch (e) {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  const handleToggleBlock = async () => {
    if (blockBusy || isAiOrSelf) return;
    setBlockBusy(true);
    try {
      if (isBlocked) {
        await Api.unblockUser({
          blockedUid: targetUser?.firebaseUid || '',
          blockedUsername: targetUsername,
        });
        setIsBlocked(false);
        setAlertModal({
          visible: true,
          title: 'Engel Kaldırıldı',
          message: `@${targetUsername} kullanıcısının engeli kaldırıldı.`,
          icon: 'checkmark-circle-outline',
          iconColor: '#34d399',
        });
      } else {
        await Api.blockUser({
          blockedUid: targetUser?.firebaseUid || '',
          blockedUsername: targetUsername,
        });
        setIsBlocked(true);
        setAlertModal({
          visible: true,
          title: 'Kullanıcı Engellendi',
          message: `@${targetUsername} engellendi. Bu kullanıcının mesajları ve eşleşmeleri artık gizlenecek.`,
          icon: 'ban-outline',
          iconColor: '#fb7185',
        });
      }
    } finally {
      setBlockBusy(false);
    }
  };

  const handleSubmitReport = async () => {
    if (reportBusy || isAiOrSelf) return;
    setReportBusy(true);
    try {
      const res = await Api.reportUser({
        reporter: user?.username || 'User',
        targetUsername,
        reportedUid: targetUser?.firebaseUid || '',
        reason: selectedReason,
        note: reportNote.trim(),
      });
      setReportModalVisible(false);
      setReportNote('');
      if (res?.success) {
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
          message: res.error || 'Bu kullanıcıyı zaten şikayet ettiniz. Şikayetiniz inceleme sırasındadır.',
          icon: 'information-circle-outline',
          iconColor: '#f59e0b',
        });
      } else {
        setAlertModal({
          visible: true,
          title: 'Şikayet Gönderilemedi',
          message: res?.error || 'Şikayet gönderilirken bir sorun oluştu. Lütfen tekrar deneyin.',
          icon: 'alert-circle-outline',
          iconColor: '#fb7185',
        });
      }
    } finally {
      setReportBusy(false);
    }
  };

  const handleToggleFollow = async () => {
    toggleFollow(targetUsername);
    if (user) {
      await Api.request('/follow', {
        method: 'POST',
        body: JSON.stringify({ follower: user.username, target: targetUsername })
      });
    }
  };

  const isTargetPro = Boolean(
    targetUser?.isPro || targetUser?.isPremium || targetUser?.subscriptionTier === 'pro'
  );

  // [web] Desktop page.
  if (isDesktop) {
    const isSelf = String(targetUsername || '').toLowerCase() === String(user?.username || '').toLowerCase();
    const isAi = isAiOrSelf && !isSelf;
    const fans = new Set((targetUser?.followers || []).map((f) => (typeof f === 'string' ? f : f?.username)));
    if (user?.username) fans[isFollowing ? 'add' : 'delete'](user.username);
    return (
      <>
        <MemberPage
          {...{ loading, isAi, isSelf, isBlocked, blockBusy, isFollowing }} name={targetUsername} member={targetUser} avatar={getUserAvatar(targetUser || targetUsername)} isPro={isTargetPro} followers={fans.size}
          onFollow={handleToggleFollow} onBlock={handleToggleBlock} onMessage={() => (isAi ? navigate('Mentor') : navigate('DirectMessage', { partner: targetUsername }))}
          report={{ open: reportModalVisible, onOpen: setReportModalVisible, reasons: PROFILE_REPORT_REASONS, reason: selectedReason, onReason: setSelectedReason, note: reportNote, onNote: setReportNote, busy: reportBusy, onSubmit: handleSubmitReport }}
        />
        {alertModal.visible && <AlertDialog title={alertModal.title} message={alertModal.message} icon={alertModal.icon} confirmText="OK" onConfirm={() => setAlertModal((s) => ({ ...s, visible: false }))} />}
      </>
    );
  }

  return (
    <LinearGradient colors={theme.bg} style={styles.container}>
      <ProAuraBackground
        active={isTargetPro || Boolean(theme?.animated)}
        theme={isTargetPro ? { orbColors: ['#f59e0b', '#ec4899', '#6366f1'] } : theme}
      />
      <Header
        title={t('userProfileTitle')}
        subtitle={`@${targetUsername}`}
        gradientColors={theme.header}
        accentColor={theme.accent}
      />

      {loading ? (
        <ActivityIndicator color={theme.accent || '#4f46e5'} style={{ flex: 1 }} />
      ) : (
        <ScrollView contentContainerStyle={styles.scrollContent}>
          {/* Hero Card (Privileged Pro Frame when target user is Pro) */}
          <LinearGradient
            colors={
              isTargetPro
                ? ['#f59e0b', '#ec4899', '#6366f1', '#22d3ee']
                : [theme.border || 'rgba(148,163,184,0.2)', theme.border || 'rgba(148,163,184,0.2)']
            }
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{ borderRadius: 24, padding: isTargetPro ? 1.8 : 1, marginBottom: 16 }}
          >
            <LinearGradient
              colors={
                isLightTheme
                  ? [theme.surfaceTint1, theme.surfaceTint1]
                  : isTargetPro
                  ? ['#261147', '#0f172a']
                  : ['#1e1b4b', '#0f172a']
              }
              style={[styles.heroCard, { marginBottom: 0, borderColor: theme.borderTint || theme.border }]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
            >
              {isTargetPro ? (
                <LinearGradient
                  colors={['#f59e0b', '#ec4899', '#6366f1']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={{ width: 92, height: 92, borderRadius: 46, padding: 3, alignItems: 'center', justifyContent: 'center', marginBottom: 12 }}
                >
                  <Image
                    source={{ uri: getUserAvatar(targetUser || targetUsername) }}
                    style={[styles.avatar, { marginBottom: 0, width: 86, height: 86, borderRadius: 43, borderWidth: 2, borderColor: isLightTheme ? '#ffffff' : '#0f172a' }]}
                  />
                </LinearGradient>
              ) : (
                <Image
                  source={{
                    uri: getUserAvatar(targetUser || targetUsername)
                  }}
                  style={styles.avatar}
                />
              )}

              <View style={styles.nameRow}>
                <Text style={[styles.username, isLightTheme && { color: '#0f172a' }]}>{targetUsername}</Text>
                {isTargetPro && <ProBadge small label="PRO" style={{ marginLeft: 8 }} />}
                {(targetUser?.isAI || targetUsername === 'English_Mentor') && (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{t('aiTutorBadge')}</Text>
                  </View>
                )}
              </View>

            <Text style={[styles.userRole, { color: theme.textSecondary }]}>
              {targetUser?.bio && targetUser.bio.trim()
                ? targetUser.bio
                : targetUser?.isAI
                ? t('aiMentorRole')
                : t('defaultBioLearner')}
            </Text>

            {/* Stats */}
            <View
              style={[
                styles.statsRow,
                {
                  backgroundColor: theme.surfaceTint2,
                  borderWidth: 1,
                  borderColor: theme.borderTint || theme.border,
                },
              ]}
            >
              <View style={styles.statBox}>
                <Text style={[styles.statNum, { color: theme.textPrimary }]}>{targetUser?.knownWords || 0}</Text>
                <Text style={[styles.statLabel, { color: theme.textSecondary }]}>{t('tabWords')}</Text>
              </View>
              <View style={[styles.statDivider, { backgroundColor: theme.borderTint || theme.border }]} />
              <View style={styles.statBox}>
                <Text style={[styles.statNum, { color: theme.textPrimary }]}>
                  {(targetUser?.followers?.length || 0) + (isFollowing ? 1 : 0)}
                </Text>
                <Text style={[styles.statLabel, { color: theme.textSecondary }]}>{t('followers')}</Text>
              </View>
              <View style={[styles.statDivider, { backgroundColor: theme.borderTint || theme.border }]} />
              <View style={styles.statBox}>
                <Text style={[styles.statNum, { color: theme.textPrimary }]}>{targetUser?.following?.length || 0}</Text>
                <Text style={[styles.statLabel, { color: theme.textSecondary }]}>{t('following')}</Text>
              </View>
            </View>

            {/* Actions */}
            {!isBlocked ? (
              <View style={styles.actionsRow}>
                <TouchableOpacity
                  style={[styles.followBtn, { backgroundColor: theme.accent }, isFollowing && styles.followBtnActive]}
                  onPress={handleToggleFollow}
                >
                  <Ionicons
                    name={isFollowing ? 'checkmark' : 'person-add'}
                    size={18}
                    color="#ffffff"
                    style={{ marginRight: 6 }}
                  />
                  <Text style={styles.followBtnText}>
                    {isFollowing ? t('followingBtn') : t('followBtn')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.msgBtn, { backgroundColor: theme.accentSoft, borderWidth: 1, borderColor: theme.border }]}
                  onPress={() => {
                    if (targetUser?.isAI || targetUsername === 'English_Mentor') {
                      navigate('Mentor');
                    } else {
                      navigate('DirectMessage', { partner: targetUsername });
                    }
                  }}
                >
                  <Ionicons
                    name="chatbubble-ellipses"
                    size={18}
                    color={theme.accent}
                    style={{ marginRight: 6 }}
                  />
                  <Text style={[styles.msgBtnText, { color: theme.accent }]}>{t('sendMessage')}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.blockedBanner}>
                <Ionicons name="ban-outline" size={16} color="#fca5a5" />
                <Text style={styles.blockedBannerText}>
                  Bu kullanıcı engellendi. Mesajları ve içerikleri gizlendi.
                </Text>
              </View>
            )}

            {!isAiOrSelf && (
              <View style={styles.safetyActionsRow}>
                <TouchableOpacity
                  style={styles.safetyBtn}
                  onPress={() => setReportModalVisible(true)}
                  activeOpacity={0.8}
                >
                  <Ionicons name="flag-outline" size={15} color="#fb7185" />
                  <Text style={styles.safetyBtnText}>Şikayet Et</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.safetyBtn, isBlocked && styles.safetyBtnUnblock]}
                  onPress={handleToggleBlock}
                  disabled={blockBusy}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name={isBlocked ? 'lock-open-outline' : 'ban-outline'}
                    size={15}
                    color={isBlocked ? '#34d399' : '#fca5a5'}
                  />
                  <Text style={[styles.safetyBtnText, isBlocked && { color: '#34d399' }]}>
                    {isBlocked ? 'Engeli Kaldır' : 'Engelle'}
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </LinearGradient>
          </LinearGradient>

          {/* About Me (Bio) section */}
          <View style={[styles.infoCard, { backgroundColor: theme.surfaceTint1, borderColor: theme.borderTint || theme.border, marginBottom: 14 }]}>
            <Text style={[styles.cardHeading, { color: theme.textPrimary }]}>{t('aboutMeTitle')}</Text>
            <Text style={{ color: theme.textSecondary, fontSize: 13, lineHeight: 19 }}>
              {targetUser?.bio && targetUser.bio.trim()
                ? targetUser.bio
                : targetUser?.isAI
                ? t('aiMentorRole')
                : t('defaultBioLearner')}
            </Text>
          </View>

          {/* Languages section */}
          <View style={[styles.infoCard, { backgroundColor: theme.surfaceTint1, borderColor: theme.borderTint || theme.border }]}>
            <Text style={[styles.cardHeading, { color: theme.textPrimary }]}>{t('langPreference')}</Text>
            <View style={styles.langPillsRow}>
              <View style={[styles.langPill, { backgroundColor: theme.surfaceTint2, borderColor: theme.borderTint || theme.border }]}>
                <Text style={[styles.langPillLabel, { color: theme.textSecondary }]}>{t('learningLangLabel')}</Text>
                <View style={styles.langPillValWrap}>
                  <View style={[styles.langCodeBadge, { backgroundColor: theme.surfaceTint3, borderColor: theme.borderTint || theme.border }]}>
                    <Text style={[styles.langCodeBadgeText, { color: theme.accentStrong }]}>
                      {languages[targetUser?.learningLang || 'en']?.flag || 'EN'}
                    </Text>
                  </View>
                  <Text style={[styles.langPillVal, { color: theme.textPrimary }]}>
                    {t(`langName_${targetUser?.learningLang || 'en'}`)}
                  </Text>
                </View>
              </View>
              <View style={[styles.langPill, { backgroundColor: theme.surfaceTint2, borderColor: theme.borderTint || theme.border }]}>
                <Text style={[styles.langPillLabel, { color: theme.textSecondary }]}>{t('nativeLangLabel')}</Text>
                <View style={styles.langPillValWrap}>
                  <View style={[styles.langCodeBadge, { backgroundColor: theme.surfaceTint3, borderColor: theme.borderTint || theme.border }]}>
                    <Text style={[styles.langCodeBadgeText, { color: theme.accentStrong }]}>
                      {languages[targetUser?.nativeLang || 'tr']?.flag || 'TR'}
                    </Text>
                  </View>
                  <Text style={[styles.langPillVal, { color: theme.textPrimary }]}>
                    {t(`langName_${targetUser?.nativeLang || 'tr'}`)}
                  </Text>
                </View>
              </View>
            </View>
          </View>
        </ScrollView>
      )}

      {/* Şikayet Et Modalı */}
      <Modal
        visible={reportModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setReportModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name="flag" size={18} color="#fb7185" />
                <Text style={styles.modalTitle}>@{targetUsername} Kullanıcısını Şikayet Et</Text>
              </View>
              <TouchableOpacity onPress={() => setReportModalVisible(false)}>
                <Ionicons name="close" size={22} color="#94a3b8" />
              </TouchableOpacity>
            </View>

            <Text style={styles.modalSub}>
              Şikayet sebebini seçin. Bildiriminiz moderasyon ekibimizce incelenir:
            </Text>

            {PROFILE_REPORT_REASONS.map((r) => {
              const active = selectedReason === r.id;
              return (
                <TouchableOpacity
                  key={r.id}
                  style={[styles.reasonRow, active && styles.reasonRowActive]}
                  onPress={() => setSelectedReason(r.id)}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name={active ? 'radio-button-on' : 'radio-button-off'}
                    size={17}
                    color={active ? '#fb7185' : '#64748b'}
                  />
                  <Text style={[styles.reasonText, active && { color: '#ffffff', fontWeight: '700' }]}>
                    {r.label}
                  </Text>
                </TouchableOpacity>
              );
            })}

            <TextInput
              style={styles.noteInput}
              placeholder="İsteğe bağlı kısa açıklama ekleyin..."
              placeholderTextColor="#64748b"
              value={reportNote}
              onChangeText={setReportNote}
              maxLength={500}
              multiline
            />

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setReportModalVisible(false)}
              >
                <Text style={styles.cancelBtnText}>Vazgeç</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.submitBtn}
                onPress={handleSubmitReport}
                disabled={reportBusy}
              >
                {reportBusy ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <Text style={styles.submitBtnText}>Şikayeti Gönder</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <ModernAlertModal
        visible={alertModal.visible}
        title={alertModal.title}
        message={alertModal.message}
        icon={alertModal.icon}
        iconColor={alertModal.iconColor}
        confirmText="Tamam"
        onConfirm={() => setAlertModal((s) => ({ ...s, visible: false }))}
      />
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#090d16',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  heroCard: {
    borderRadius: 24,
    padding: 22,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    marginBottom: 20,
  },
  avatar: {
    width: 90,
    height: 90,
    borderRadius: 45,
    borderWidth: 3,
    borderColor: '#38bdf8',
    marginBottom: 12,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  username: {
    fontSize: 22,
    fontWeight: '800',
    color: '#ffffff',
  },
  badge: {
    backgroundColor: '#3b82f6',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  badgeText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '700',
  },
  userRole: {
    fontSize: 13,
    color: '#94a3b8',
    marginTop: 4,
    marginBottom: 18,
  },
  statsRow: {
    flexDirection: 'row',
    width: '100%',
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    borderRadius: 18,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    marginBottom: 20,
  },
  statBox: {
    flex: 1,
    alignItems: 'center',
  },
  statNum: {
    fontSize: 18,
    fontWeight: '800',
    color: '#ffffff',
  },
  statLabel: {
    fontSize: 11,
    color: '#94a3b8',
    marginTop: 3,
  },
  statDivider: {
    width: 1,
    height: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
  },
  followBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#4f46e5',
    paddingVertical: 12,
    borderRadius: 14,
  },
  followBtnActive: {
    backgroundColor: '#10b981',
  },
  followBtnText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 14,
  },
  msgBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0284c7',
    paddingVertical: 12,
    borderRadius: 14,
  },
  msgBtnText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 14,
  },
  infoCard: {
    backgroundColor: 'rgba(30, 41, 59, 0.7)',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  cardHeading: {
    fontSize: 15,
    fontWeight: '700',
    color: '#ffffff',
    marginBottom: 12,
  },
  langPillsRow: {
    gap: 8,
  },
  langPill: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(15, 23, 42, 0.8)',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  langPillLabel: {
    color: '#94a3b8',
    fontSize: 13,
  },
  langPillVal: {
    color: '#ffffff',
    fontWeight: '600',
    fontSize: 13,
  },
  langPillValWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  langCodeBadge: {
    backgroundColor: 'rgba(56, 189, 248, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.28)',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  langCodeBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#7dd3fc',
    letterSpacing: 0.5,
  },
  blockedBanner: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(220, 38, 38, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.35)',
  },
  blockedBannerText: {
    flex: 1,
    color: '#fca5a5',
    fontSize: 12,
    fontWeight: '600',
  },
  safetyActionsRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    marginTop: 10,
  },
  safetyBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: 'rgba(244, 63, 94, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(244, 63, 94, 0.28)',
  },
  safetyBtnUnblock: {
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    borderColor: 'rgba(52, 211, 153, 0.3)',
  },
  safetyBtnText: {
    color: '#fda4af',
    fontSize: 12.5,
    fontWeight: '700',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.72)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#0f172a',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(244, 63, 94, 0.38)',
    gap: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    color: '#f8fafc',
    fontSize: 15,
    fontWeight: '800',
  },
  modalSub: {
    color: '#94a3b8',
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 4,
  },
  reasonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    paddingHorizontal: 11,
    borderRadius: 11,
    backgroundColor: 'rgba(30, 41, 59, 0.65)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.14)',
  },
  reasonRowActive: {
    borderColor: '#fb7185',
    backgroundColor: 'rgba(244, 63, 94, 0.14)',
  },
  reasonText: {
    flex: 1,
    color: '#cbd5e1',
    fontSize: 12.5,
  },
  noteInput: {
    marginTop: 4,
    minHeight: 52,
    maxHeight: 90,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.2)',
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    color: '#f8fafc',
    fontSize: 12.5,
    paddingHorizontal: 11,
    paddingVertical: 8,
    textAlignVertical: 'top',
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
  },
  cancelBtnText: {
    color: '#cbd5e1',
    fontSize: 13,
    fontWeight: '700',
  },
  submitBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: '#e11d48',
    alignItems: 'center',
  },
  submitBtnText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '800',
  },
});

