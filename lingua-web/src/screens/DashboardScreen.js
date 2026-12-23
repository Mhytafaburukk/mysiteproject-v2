// src/screens/DashboardScreen.js - Community & Language Partners Screen
import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Modal,
  Image,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { useNav } from '../context/NavigationContext';
import LanguageModal from '../components/LanguageModal';
import ProBadge from '../components/ProBadge';
import LanguageToggle from '../components/LanguageToggle';
import ProAuraBackground from '../components/ProAuraBackground';
import PlacementTestModal from '../components/PlacementTestModal';
import Api from '../services/api';
import Storage from '../services/storage';
import FsrsService from '../services/fsrsService';
import NotificationService from '../services/notifications';
import { getUserAvatar } from '../utils/avatar';
import { useNetworkQuality, reportNetworkTiming } from '../services/networkQuality';
import { SpotlightOverlay, measureRectInWindow } from '../components/SpotlightTour';

const TANDEM_BIOS = [
  'Traveling, movies, personal stories, hobbies, books & business all.',
  'Looking for a language exchange partner to practice speaking daily!',
  'Passionate about culture, foreign languages, technology and music.',
  'I want to learn languages, make friends and study abroad.',
  'Daily conversations, slang, idioms and cultural exchange.',
  'Passionate learner, loves books, coffee and tech talks.',
];

function getTandemBio(user, index = 0) {
  if (user?.bio && user.bio.trim()) return user.bio;
  const name = user?.username || `user_${index}`;
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 17 + name.charCodeAt(i)) % TANDEM_BIOS.length;
  }
  return TANDEM_BIOS[Math.abs(hash)];
}

export default function DashboardScreen() {
  const {
    user,
    isPro,
    streakCompletedToday,
    unreadCount,
    setUnreadCount,
    notificationsEnabled = true,
    userCefrShortApprox = '~B1 (yaklaşık)',
    updatePlacementCefr,
  } = useAuth();
  const { nativeLang, learningLang, languages, t, effectiveUiLang } = useLanguage();
  const { getPageTheme } = useTheme();
  const theme = getPageTheme('Dashboard');
  const { navigate, tabTourDone } = useNav();

  const pairStripRef = useRef(null);
  const langToggleRef = useRef(null);
  const [commSpotSteps, setCommSpotSteps] = useState([]);
  const [commSpotVisible, setCommSpotVisible] = useState(false);

  useEffect(() => {
    if (!tabTourDone) return undefined;
    let active = true;
    Storage.get('@lingua_comm_spotlight_done_v1', false)
      .then((done) => {
        if (!active || done) return;
        setTimeout(async () => {
          if (!active) return;
          const [pairRect, toggleRect] = await Promise.all([
            measureRectInWindow(pairStripRef.current),
            measureRectInWindow(langToggleRef.current),
          ]);
          if (!active) return;
          const built = [];
          if (pairRect) {
            built.push({
              key: 'comm_pair',
              icon: 'swap-horizontal',
              label: t('spotCommPairLabel'),
              tip: t('spotCommPairTip'),
              accent: theme.accent || '#38bdf8',
              rect: pairRect,
              placement: 'below',
            });
          }
          if (toggleRect) {
            built.push({
              key: 'comm_lang_toggle',
              icon: 'language',
              label: t('spotAppLangLabel'),
              tip: t('spotAppLangTip'),
              accent: theme.accentStrong || '#38bdf8',
              rect: toggleRect,
              placement: 'below',
            });
          }
          if (built.length > 0) {
            setCommSpotSteps(built);
            setCommSpotVisible(true);
          }
        }, 320);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [tabTourDone]);

  const [langModalVisible, setLangModalVisible] = useState(false);
  const [notifModalVisible, setNotifModalVisible] = useState(false);
  const [inboxItems, setInboxItems] = useState([]);
  const [quickPlacementVisible, setQuickPlacementVisible] = useState(false);
  const [matchedUsers, setMatchedUsers] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [visibleRegularCount, setVisibleRegularCount] = useState(12);
  const { isSlow } = useNetworkQuality();
  const [fsrsSummary, setFsrsSummary] = useState({ dueCount: 0, totalCards: 0 });
  const [activationState, setActivationState] = useState({
    loaded: false,
    dismissed: false,
    placementDone: false,
    firstScenarioDone: false,
    reminderSet: false,
  });

  const activationKey = `@lingua_activation_3day_${String(user?.username || 'guest').toLowerCase()}`;

  useEffect(() => {
    let active = true;
    const loadActivationAndFsrs = async () => {
      try {
        const [deckSum, savedAct, placementSt] = await Promise.all([
          FsrsService.getDeckSummary(user?.username, { syncCloud: true }),
          Storage.get(activationKey, null),
          Storage.getPlacementTestState(user?.username).catch(() => null),
        ]);
        if (!active) return;
        setFsrsSummary({ dueCount: deckSum.dueCount || 0, totalCards: deckSum.totalCards || 0 });
        setActivationState({
          loaded: true,
          dismissed: Boolean(savedAct?.dismissed),
          placementDone: Boolean(savedAct?.placementDone || placementSt?.cefr),
          firstScenarioDone: Boolean(savedAct?.firstScenarioDone),
          reminderSet: Boolean(savedAct?.reminderSet),
        });
      } catch (_) {
        if (active) setActivationState((prev) => ({ ...prev, loaded: true }));
      }
    };
    loadActivationAndFsrs();
    return () => {
      active = false;
    };
  }, [user?.username]);

  useEffect(() => {
    if (!user?.username) {
      setInboxItems([]);
      return undefined;
    }
    let active = true;
    const syncInbox = async () => {
      const seenKey = `@lingua_seen_inbox_${String(user.username).toLowerCase()}`;
      const [remoteRes, seenIdsRaw] = await Promise.all([
        Api.fetchNotificationInbox().catch(() => ({ items: [] })),
        Storage.get(seenKey, []).catch(() => []),
      ]);
      if (!active) return;
      const seenSet = new Set(Array.isArray(seenIdsRaw) ? seenIdsRaw : []);
      const personalFromUser = Array.isArray(user?.inboxNotifications)
        ? user.inboxNotifications.map((x) => ({
            ...x,
            type: 'personal',
            createdAtMs: Number(x?.createdAtMs || 0),
          }))
        : [];
      const mergedMap = new Map();
      [...(remoteRes?.items || []), ...personalFromUser].forEach((item) => {
        if (item?.id && item?.message && !mergedMap.has(item.id)) {
          mergedMap.set(item.id, item);
        }
      });
      const sorted = Array.from(mergedMap.values())
        .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0))
        .slice(0, 20);
      setInboxItems(sorted);
      const unseenCount = sorted.filter((it) => !seenSet.has(it.id)).length;
      if (unseenCount > 0 && notificationsEnabled !== false) {
        setUnreadCount(unseenCount);
      }
    };
    syncInbox();
    return () => {
      active = false;
    };
  }, [user?.username, user?.inboxNotifications, notificationsEnabled]);

  const updateActivationStep = async (patch) => {
    const next = { ...activationState, ...patch, loaded: true };
    setActivationState(next);
    await Storage.set(activationKey, next).catch(() => {});
  };

  const handleScheduleTomorrowReminder = async () => {
    await NotificationService.scheduleNextDayReviewReminder(fsrsSummary.dueCount || 3);
    await updateActivationStep({ reminderSet: true });
  };

  const nativeMeta = languages[nativeLang] || languages.tr;
  const learningMeta = languages[learningLang] || languages.en;

  useEffect(() => {
    loadMatchedUsers();
  }, [nativeLang, learningLang]);

  const loadMatchedUsers = async () => {
    const normLang = (v) => String(v || '').trim().toLowerCase().split(/[-_]/)[0];
    const tNative = normLang(nativeLang) || 'tr';
    const tLearn = normLang(learningLang) || 'en';
    const filterPartners = (list) =>
      (Array.isArray(list) ? list : []).filter(
        (u) =>
          u &&
          !u.isAI &&
          u.username !== user?.username &&
          (normLang(u.nativeLang) === tLearn || normLang(u.learningLang) === tNative)
      );

    const cacheKey = `@lingua_community_cache_v1_${tNative}_${tLearn}`;
    let hadCached = false;
    try {
      const cached = await Storage.get(cacheKey, null);
      if (Array.isArray(cached) && cached.length > 0) {
        hadCached = true;
        setMatchedUsers(cached);
      } else {
        const allStored = await Storage.get('@lingua_all_users_cache_v1', null);
        const derived = filterPartners(allStored);
        if (derived.length > 0) {
          hadCached = true;
          setMatchedUsers(derived);
          Storage.set(cacheKey, derived.slice(0, 40)).catch(() => {});
        }
      }
    } catch (_) {}
    if (!hadCached) setLoadingUsers(true);
    const startedAt = Date.now();
    try {
      const all = await Api.getAllUsers();
      reportNetworkTiming(Date.now() - startedAt, false);
      const hasRealUsers = Array.isArray(all) && all.some((u) => u && !u.isAI);
      const matched = filterPartners(all);
      if (hasRealUsers || !hadCached) {
        setMatchedUsers(matched);
      }
      if (hasRealUsers) {
        Storage.set(cacheKey, matched.slice(0, 40)).catch(() => {});
      }
    } catch (e) {
      reportNetworkTiming(Date.now() - startedAt, true);
      console.warn('loadMatchedUsers error:', e);
      if (!hadCached) setMatchedUsers([]);
    } finally {
      setLoadingUsers(false);
    }
  };

  useEffect(() => {
    if (!isSlow) {
      setVisibleRegularCount(matchedUsers.length || 999);
      return undefined;
    }
    setVisibleRegularCount(6);
    if (matchedUsers.length <= 6) return undefined;
    const iv = setInterval(() => {
      setVisibleRegularCount((prev) => {
        if (prev >= matchedUsers.length) {
          clearInterval(iv);
          return prev;
        }
        return prev + 6;
      });
    }, 240);
    return () => clearInterval(iv);
  }, [isSlow, matchedUsers.length]);

  const renderMatchedUser = ({ item, index }) => {
    const userNativeMeta = languages[item.nativeLang] || {};
    const userLearningMeta = languages[item.learningLang] || {};

    const isNew = index % 2 === 0;
    const hasLightning = Boolean(
      item?.isPremium || item?.isPro || item?.subscriptionTier === 'pro'
    );

    const avatarUrl = getUserAvatar(item);
    const bioText = getTandemBio(item, index);

    return (
      <TouchableOpacity
        style={[styles.tandemCard, { backgroundColor: theme.card, borderColor: theme.border }]}
        onPress={() => navigate('OtherProfile', { targetUsername: item.username })}
        activeOpacity={0.85}
      >
        <View style={styles.tandemPhotoWrap}>
          <Image source={{ uri: avatarUrl }} style={styles.tandemPhotoImg} />
          {hasLightning && (
            <View style={styles.lightningBadge}>
              <Ionicons name="flash" size={10} color="#ffffff" />
            </View>
          )}
        </View>

        <View style={styles.tandemContent}>
          <View style={styles.tandemNameRow}>
            <Text style={[styles.tandemName, { color: theme.textPrimary }]} numberOfLines={1}>
              {item.username}
            </Text>
            {isNew && (
              <View style={[styles.newBadge, { backgroundColor: theme.accentSoft, borderColor: theme.accent }]}>
                <Text style={[styles.newBadgeText, { color: theme.accentStrong }]}>
                  {effectiveUiLang === 'tr' ? 'YENİ' : 'NEW'}
                </Text>
              </View>
            )}
          </View>

          <Text style={[styles.tandemBio, { color: theme.textSecondary }]} numberOfLines={2}>
            {bioText}
          </Text>

          <View style={styles.tandemLangRow}>
            <View style={[styles.tandemLangTag, { backgroundColor: theme.accentSoft }]}>
              <Text style={[styles.tandemLangLabel, { color: theme.accentStrong }]}>
                {index === 1 ? (effectiveUiLang === 'tr' ? 'ANA DİL' : 'NATIVE') : (effectiveUiLang === 'tr' ? 'AKICI' : 'FLUENT')}
              </Text>
              <Text style={[styles.tandemLangFlag, { color: theme.textPrimary }]}>{userNativeMeta.flag || 'EN'}</Text>
              {index !== 1 && <Text style={[styles.tandemLangPlus, { color: theme.textSecondary }]}>+1</Text>}
            </View>

            <View style={[styles.tandemLangTag, { marginLeft: 8, backgroundColor: theme.accentSoft }]}>
              <Text style={[styles.tandemLangLabel, { color: theme.accentStrong }]}>
                {effectiveUiLang === 'tr' ? 'ÖĞRENİYOR' : 'LEARNS'}
              </Text>
              <Text style={[styles.tandemLangFlag, { color: theme.textPrimary }]}>{userLearningMeta.flag || 'TR'}</Text>
              {index === 1 && <Text style={[styles.tandemLangPlus, { color: theme.textSecondary }]}>+5</Text>}
              {index === 2 && <Text style={[styles.tandemLangPlus, { color: theme.textSecondary }]}>+7</Text>}
            </View>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <LinearGradient
      colors={theme.bg}
      locations={[0, 0.38, 1]}
      style={styles.container}
    >
      <ProAuraBackground active={isPro || Boolean(theme?.animated)} theme={theme} />

      {/* ── Top Bar: Page Name on Left, Pro Badge + Notifications + Profile Avatar on Right ── */}
      <View style={styles.topBar}>
        <View style={styles.profileSummary}>
          <Text style={[styles.brandHeaderText, Boolean(theme?.isLight) && { color: '#0f172a' }]} numberOfLines={1}>{t('panel')}</Text>
          <Text style={[styles.greetingSubText, { color: theme.accent }]} numberOfLines={1}>
            {t('hello')}, {user?.username || 'Learner'}
          </Text>
        </View>

        <View style={styles.topRightActions}>
          <View ref={langToggleRef} collapsable={false}>
            <LanguageToggle accentColor={theme.accent || '#38bdf8'} />
          </View>
          <ProBadge small label="PRO" onPress={() => navigate('Pro')} />

          <TouchableOpacity
            style={[styles.iconBtn, { borderColor: theme.border, backgroundColor: theme.card }]}
            onPress={() => {
              setNotifModalVisible(true);
              setUnreadCount(0);
              if (user?.username && inboxItems.length > 0) {
                const seenKey = `@lingua_seen_inbox_${String(user.username).toLowerCase()}`;
                Storage.set(seenKey, inboxItems.map((x) => x.id).slice(0, 50)).catch(() => {});
              }
            }}
          >
            <Ionicons name="notifications-outline" size={20} color={Boolean(theme?.isLight) ? '#0f172a' : '#e0f2fe'} />
            {(unreadCount > 0 || !streakCompletedToday) && (
              <View style={[styles.notifDot, { backgroundColor: theme.accent }]} />
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.avatarWrap, { borderColor: theme.border }]}
            onPress={() => navigate('Profile')}
            activeOpacity={0.8}
          >
            <Image
              source={{ uri: getUserAvatar(user) }}
              style={{ width: '100%', height: '100%', borderRadius: 17 }}
            />
          </TouchableOpacity>
        </View>
      </View>

      {/* ── Compact Full-Width Language Pair Filter Strip (Native ⇄ Learning) ── */}
      <View ref={pairStripRef} collapsable={false}>
      <TouchableOpacity
        style={[styles.compactLangBar, { borderColor: theme.border, backgroundColor: theme.card }]}
        onPress={() => setLangModalVisible(true)}
        activeOpacity={0.82}
      >
        <View style={styles.langSide}>
          <View style={[styles.langCodeBadge, { backgroundColor: theme.accentSoft, borderColor: theme.border }]}>
            <Text style={[styles.langCodeText, { color: theme.accent }]}>{nativeMeta.flag}</Text>
          </View>
          <Text style={[styles.langNameText, Boolean(theme?.isLight) && { color: '#0f172a' }]} numberOfLines={1}>
            {t(`langName_${nativeLang}`)}
          </Text>
        </View>

        <View style={[styles.swapIconWrap, { backgroundColor: theme.accentSoft, borderColor: theme.border }]}>
          <Ionicons name="swap-horizontal" size={15} color={theme.accent} />
        </View>

        <View style={[styles.langSide, styles.langSideRight]}>
          <Text style={[styles.langNameText, Boolean(theme?.isLight) && { color: '#0f172a' }]} numberOfLines={1}>
            {t(`langName_${learningLang}`)}
          </Text>
          <View style={[styles.langCodeBadge, { backgroundColor: theme.accentSoft, borderColor: theme.border }]}>
            <Text style={[styles.langCodeText, { color: theme.accent }]}>{learningMeta.flag}</Text>
          </View>
        </View>
      </TouchableOpacity>
      </View>
      <Text
        style={{
          fontSize: 11.5,
          color: Boolean(theme?.isLight) ? '#475569' : '#94a3b8',
          marginHorizontal: 18,
          marginTop: -4,
          marginBottom: 8,
          lineHeight: 15,
        }}
      >
        {t('communityLangFilterNote')}
      </Text>

      {/* ── Directly Below: Language Partners List (Community) ── */}
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, Boolean(theme?.isLight) && { color: '#0f172a' }]}>{t('langPartners')}</Text>
          <TouchableOpacity onPress={loadMatchedUsers} style={{ padding: 4 }}>
            <Ionicons name="refresh" size={17} color={theme.accent} />
          </TouchableOpacity>
        </View>
        <Text style={[styles.sectionDesc, Boolean(theme?.isLight) && { color: '#475569' }]}>
          {t('nativeSpeakersOf').replace('{lang}', t(`langName_${learningLang}`))}
        </Text>

        {loadingUsers ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="small" color={theme.accent} />
          </View>
        ) : matchedUsers.length === 0 ? (
          <View style={[styles.emptyBox, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Ionicons name="people-outline" size={36} color={theme.accent} />
            <Text style={styles.emptyText}>{t('noMatchedUsers')}</Text>
          </View>
        ) : (
          <View style={{ gap: 14 }}>
            {(() => {
              const isUserPro = (u) => Boolean(u?.isPro || u?.isPremium || u?.subscriptionTier === 'pro');
              const proMembers = matchedUsers.filter(isUserPro);
              const regularMembers = matchedUsers.filter((u) => !isUserPro(u));
              return (
                <>
                  {proMembers.length > 0 && (
                    <LinearGradient
                      colors={['#f59e0b', '#ec4899', '#6366f1', '#22d3ee']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={styles.proShowcaseFrame}
                    >
                      <View
                        style={[
                          styles.proShowcaseInner,
                          { backgroundColor: theme.surfaceSolid },
                        ]}
                      >
                        <View style={styles.proShowcaseHeader}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                            <ProBadge small label="PRO" />
                            <Text
                              style={[
                                styles.proShowcaseTitle,
                                { color: theme.textPrimary },
                              ]}
                            >
                              {effectiveUiLang === 'tr' ? 'Öne Çıkan Pro Üyeler' : 'Featured Pro Members'}
                            </Text>
                          </View>
                          <Text style={[styles.proShowcaseCount, { color: theme.accentStrong }]}>
                            {proMembers.length}
                          </Text>
                        </View>

                        <ScrollView
                          horizontal
                          showsHorizontalScrollIndicator={false}
                          contentContainerStyle={{ gap: 10, paddingVertical: 2 }}
                        >
                          {proMembers.map((pm, idx) => {
                            const pmNative = languages[pm.nativeLang] || {};
                            const pmLearn = languages[pm.learningLang] || {};
                            return (
                              <TouchableOpacity
                                key={`pro_${pm.username}_${idx}`}
                                activeOpacity={0.86}
                                onPress={() => navigate('OtherProfile', { targetUsername: pm.username })}
                                style={[
                                  styles.proMemberCard,
                                  {
                                    backgroundColor: theme.surfaceVariant,
                                    borderColor: theme.border,
                                  },
                                ]}
                              >
                                <LinearGradient
                                  colors={['#f59e0b', '#ec4899', '#6366f1']}
                                  start={{ x: 0, y: 0 }}
                                  end={{ x: 1, y: 1 }}
                                  style={styles.proMemberAvatarRing}
                                >
                                  <Image
                                    source={{ uri: getUserAvatar(pm) }}
                                    style={styles.proMemberAvatar}
                                  />
                                </LinearGradient>
                                <Text
                                  style={[
                                    styles.proMemberName,
                                    { color: theme.textPrimary },
                                  ]}
                                  numberOfLines={1}
                                >
                                  {pm.username}
                                </Text>
                                <Text
                                  style={[
                                    styles.proMemberLangs,
                                    { color: theme.textSecondary },
                                  ]}
                                  numberOfLines={1}
                                >
                                  {pmNative.flag || 'TR'} → {pmLearn.flag || 'EN'}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </ScrollView>
                      </View>
                    </LinearGradient>
                  )}

                  {regularMembers.length > 0 && (
                    <View style={styles.userList}>
                      {(isSlow ? regularMembers.slice(0, visibleRegularCount) : regularMembers).map((item, i) => (
                        <View key={`${item.username}_${i}`}>
                          {renderMatchedUser({ item, index: i })}
                        </View>
                      ))}
                    </View>
                  )}
                </>
              );
            })()}
          </View>
        )}
      </ScrollView>

      {/* Language Selection Modal */}
      <LanguageModal visible={langModalVisible} onClose={() => setLangModalVisible(false)} />

      {/* Notifications Modal */}
      <Modal visible={notifModalVisible} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={[styles.notifSheet, { backgroundColor: theme.header?.[1] || '#0b1224', borderColor: theme.border }]}>
            <View style={styles.notifSheetHeader}>
              <Text style={styles.notifSheetTitle}>{t('notifications')}</Text>
              <TouchableOpacity onPress={() => setNotifModalVisible(false)}>
                <Ionicons name="close" size={22} color="#ffffff" />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 360 }} showsVerticalScrollIndicator={false}>
              {inboxItems.map((item) => (
                <View
                  key={item.id}
                  style={[
                    styles.notifItem,
                    {
                      backgroundColor: item.type === 'global' ? 'rgba(56, 189, 248, 0.12)' : 'rgba(167, 139, 250, 0.12)',
                      borderColor: item.type === 'global' ? 'rgba(56, 189, 248, 0.4)' : 'rgba(167, 139, 250, 0.4)',
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.notifAvatarBox,
                      {
                        backgroundColor: item.type === 'global' ? 'rgba(56, 189, 248, 0.2)' : 'rgba(167, 139, 250, 0.2)',
                        borderColor: item.type === 'global' ? '#38bdf8' : '#a78bfa',
                      },
                    ]}
                  >
                    <Ionicons
                      name={item.type === 'global' ? 'megaphone-outline' : 'notifications-outline'}
                      size={18}
                      color={item.type === 'global' ? '#38bdf8' : '#c4b5fd'}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.notifSender}>{item.title || (item.type === 'global' ? 'Lingua Duyuru' : 'Yöneticiden Bildirim')}</Text>
                    <Text style={styles.notifText}>{item.message}</Text>
                    {Boolean(item.createdAt) && (
                      <Text style={styles.notifTime}>
                        {new Date(item.createdAt).toLocaleDateString()}
                      </Text>
                    )}
                  </View>
                </View>
              ))}

              {!streakCompletedToday && (
                <View style={[styles.notifItem, styles.notifItemStreak]}>
                  <View style={[styles.notifAvatarBox, styles.notifAvatarStreak]}>
                    <Ionicons name="flame-outline" size={18} color="#f59e0b" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.notifSender}>{t('streakNotifTitle')}</Text>
                    <Text style={styles.notifText}>{t('streakNotifBody')}</Text>
                    <TouchableOpacity
                      style={styles.notifStreakCta}
                      onPress={() => {
                        setNotifModalVisible(false);
                        navigate('WordQuiz');
                      }}
                    >
                      <Text style={styles.notifStreakCtaText}>{t('streakReminderCta')}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}

              <View style={[styles.notifItem, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <View style={[styles.notifAvatarBox, { backgroundColor: theme.accentSoft, borderColor: theme.border }]}>
                  <Ionicons name="school-outline" size={18} color={theme.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.notifSender}>English Mentor</Text>
                  <Text style={styles.notifText}>{t('mentorNotifText')}</Text>
                  <Text style={styles.notifTime}>{t('todayLabel')}</Text>
                </View>
              </View>
            </ScrollView>

            <TouchableOpacity
              style={[styles.notifActionBtn, { backgroundColor: theme.accent }]}
              onPress={() => {
                setNotifModalVisible(false);
                navigate('Mentor');
              }}
            >
              <Text style={[styles.notifActionBtnText, { color: theme.accentText || '#050811' }]}>
                {t('writeToMentor')}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <PlacementTestModal
        visible={quickPlacementVisible}
        quickMode
        nativeLang={nativeLang}
        onClose={() => setQuickPlacementVisible(false)}
        onCompleted={async (res) => {
          if (res?.cefr) {
            await Storage.setPlacementTestState(user?.username, res).catch(() => {});
            if (updatePlacementCefr) updatePlacementCefr(res.cefr);
          }
          await updateActivationStep({ placementDone: true });
        }}
      />

      <SpotlightOverlay
        visible={commSpotVisible}
        useModal
        steps={commSpotSteps}
        onFinish={() => {
          setCommSpotVisible(false);
          Storage.set('@lingua_comm_spotlight_done_v1', true).catch(() => {});
        }}
      />
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#050811',
  },
  fsrsCard: {
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    marginBottom: 12,
  },
  fsrsTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  fsrsIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fsrsTitle: {
    fontSize: 14.5,
    fontWeight: '800',
  },
  fsrsSub: {
    fontSize: 12,
    marginTop: 2,
  },
  cefrApproxPill: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  cefrApproxText: {
    fontSize: 11,
    fontWeight: '800',
  },
  activationCard: {
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    marginBottom: 14,
    gap: 8,
  },
  activationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  activationTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  activationSub: {
    fontSize: 11.5,
    marginTop: 2,
  },
  actStepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  actStepText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '700',
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
    backgroundColor: 'transparent',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(96, 165, 250, 0.12)',
  },
  profileSummary: {
    flex: 1,
    paddingRight: 8,
  },
  brandHeaderText: {
    fontSize: 18,
    fontWeight: '800',
    color: '#ffffff',
    letterSpacing: 0.3,
  },
  greetingSubText: {
    fontSize: 11,
    color: '#93c5fd',
    fontWeight: '600',
    letterSpacing: 0.2,
    marginTop: 1,
  },
  topRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(30, 48, 92, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(96, 165, 250, 0.28)',
    position: 'relative',
  },
  notifDot: {
    position: 'absolute',
    top: 7,
    right: 7,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#38bdf8',
  },
  avatarWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(30, 48, 92, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(96, 165, 250, 0.32)',
  },

  // Compact Full-Width Language Pair Filter Strip
  compactLangBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginTop: 10,
    marginBottom: 4,
    paddingHorizontal: 12,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
  },
  langSide: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
  },
  langSideRight: {
    justifyContent: 'flex-end',
  },
  langCodeBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  langCodeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  langNameText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#f8fafc',
    flexShrink: 1,
  },
  swapIconWrap: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 10,
  },

  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 40,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#ffffff',
    letterSpacing: -0.2,
  },
  sectionDesc: {
    fontSize: 12,
    color: '#94a3b8',
    marginBottom: 12,
  },
  userList: {
    paddingBottom: 20,
  },
  tandemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(18, 28, 52, 0.82)',
    borderRadius: 18,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: 'rgba(96, 165, 250, 0.15)',
  },
  tandemPhotoWrap: {
    width: 82,
    height: 88,
    borderRadius: 14,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#161a26',
  },
  tandemPhotoImg: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  lightningBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#050811',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(96, 165, 250, 0.25)',
  },
  tandemContent: {
    flex: 1,
    marginLeft: 14,
    justifyContent: 'space-between',
  },
  tandemNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  tandemName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#ffffff',
    letterSpacing: -0.3,
  },
  newBadge: {
    backgroundColor: 'rgba(56, 189, 248, 0.14)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.3)',
  },
  newBadgeText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#38bdf8',
    letterSpacing: 0.6,
  },
  tandemBio: {
    fontSize: 12,
    color: '#94a3b8',
    lineHeight: 17,
    marginBottom: 8,
  },
  tandemLangRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  tandemLangTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(30, 48, 92, 0.55)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  tandemLangLabel: {
    fontSize: 9,
    fontWeight: '700',
    color: '#93c5fd',
    letterSpacing: 0.4,
  },
  tandemLangFlag: {
    fontSize: 11,
    color: '#ffffff',
    fontWeight: '600',
  },
  tandemLangPlus: {
    fontSize: 9,
    color: '#94a3b8',
    fontWeight: '700',
  },
  loadingBox: {
    paddingVertical: 30,
    alignItems: 'center',
  },
  emptyBox: {
    alignItems: 'center',
    padding: 24,
    backgroundColor: 'rgba(18, 28, 52, 0.65)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(96, 165, 250, 0.15)',
    gap: 10,
  },
  emptyText: {
    fontSize: 13,
    color: '#94a3b8',
    textAlign: 'center',
    lineHeight: 18,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    padding: 20,
  },
  notifSheet: {
    backgroundColor: '#0b1224',
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(96, 165, 250, 0.2)',
  },
  notifSheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  notifSheetTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#ffffff',
    letterSpacing: -0.2,
  },
  notifItem: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: 'rgba(18, 28, 52, 0.85)',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(96, 165, 250, 0.14)',
  },
  notifItemStreak: {
    marginBottom: 10,
    backgroundColor: 'rgba(245, 158, 11, 0.08)',
    borderColor: 'rgba(245, 158, 11, 0.28)',
  },
  notifAvatarBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(37, 99, 235, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(96, 165, 250, 0.3)',
  },
  notifAvatarStreak: {
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
    borderColor: 'rgba(245, 158, 11, 0.35)',
  },
  notifStreakCta: {
    alignSelf: 'flex-start',
    marginTop: 8,
    backgroundColor: '#d97706',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
  },
  notifStreakCtaText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '700',
  },
  notifSender: {
    fontSize: 13,
    fontWeight: '700',
    color: '#ffffff',
  },
  notifText: {
    fontSize: 12,
    color: '#94a3b8',
    marginTop: 3,
    lineHeight: 16,
  },
  notifTime: {
    fontSize: 10,
    color: '#64748b',
    marginTop: 4,
  },
  notifActionBtn: {
    backgroundColor: '#2563eb',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 14,
  },
  notifActionBtnText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 13,
  },
  proShowcaseFrame: {
    borderRadius: 18,
    padding: 1.5,
    shadowColor: '#ec4899',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  proShowcaseInner: {
    borderRadius: 16.5,
    backgroundColor: 'rgba(13, 18, 38, 0.94)',
    padding: 12,
    gap: 10,
  },
  proShowcaseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  proShowcaseTitle: {
    color: '#f8fafc',
    fontSize: 13,
    fontWeight: '700',
  },
  proShowcaseCount: {
    fontSize: 12,
    fontWeight: '800',
  },
  proMemberCard: {
    width: 104,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(236, 72, 153, 0.28)',
    gap: 5,
  },
  proMemberAvatarRing: {
    width: 48,
    height: 48,
    borderRadius: 24,
    padding: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  proMemberAvatar: {
    width: '100%',
    height: '100%',
    borderRadius: 22,
  },
  proMemberName: {
    color: '#f8fafc',
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  proMemberLangs: {
    color: '#94a3b8',
    fontSize: 10.5,
    fontWeight: '600',
  },
});
