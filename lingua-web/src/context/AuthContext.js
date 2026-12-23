// src/context/AuthContext.js - User Authentication & Progression State
import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { AppState, NativeModules, Platform } from 'react-native';
import { clearWebPrivateData, hasWebSession } from '../services/webAuth'; // [web]
import { checkDmSignal } from '../services/firebaseService'; // [web]
import Storage from '../services/storage';
import Api from '../services/api';
import NotificationService from '../services/notifications';
import FsrsService from '../services/fsrsService';
import { computeMovingAverageCefr } from '../utils/cefrMovingAvg';
import { setCachedUserAvatar } from '../utils/avatar';
import { signOut } from 'firebase/auth';
import { collection, doc, setDoc, query, where, onSnapshot, getDocs } from 'firebase/firestore';
import { auth, db } from '../services/firebase';
import comprehensiveWordList from '../data/words';
import { getWordCefrLevel } from '../utils/cefrWords';
import { fetchPracticeTrialStatusViaProxy } from '../services/ai/clients/proxy';
import { loadListeningVoiceChoice, clearListeningVoiceChoice } from '../services/voiceConsent';

function computeUserCefrPair({
  knownWords = 0,
  streak = 0,
  performanceAdjustment = 0,
  placementCefr = null,
}) {
  const adj = Math.max(-45, Math.min(60, Number(performanceAdjustment) || 0));
  const placementFloor =
    placementCefr === 'C1'
      ? 90
      : placementCefr === 'B2' || placementCefr === 'B2+'
      ? 77
      : placementCefr === 'B1'
      ? 62
      : placementCefr === 'A2'
      ? 45
      : 20;
  const baseVocab = placementFloor;
  const baseGrammar = Math.max(placementFloor >= 45 ? placementFloor - 2 : 18, Math.round(baseVocab * 0.96));
  const baseFluency = Math.max(placementFloor >= 45 ? placementFloor - 2 : 18, Math.round(baseVocab * 0.95));
  const basePronunciation = Math.max(
    placementFloor >= 45 ? placementFloor - 2 : 18,
    Math.round((baseVocab + baseFluency) * 0.49 + 2)
  );
  const baseComposite = Math.min(
    96,
    Math.round(
      baseVocab * 0.25 + baseGrammar * 0.27 + baseFluency * 0.28 + basePronunciation * 0.20
    )
  );

  const vocabScore = Math.min(98, Math.max(12, Math.round(baseVocab + adj * 0.18)));
  const grammarScore = Math.min(96, Math.max(12, Math.round(baseGrammar + adj * 0.48)));
  const fluencyScore = Math.min(95, Math.max(12, Math.round(baseFluency + adj * 0.52)));
  const pronunciationScore = Math.min(94, Math.max(14, Math.round(basePronunciation + adj * 0.35)));

  const rawAdjustedComposite = Math.min(
    98,
    Math.max(
      12,
      Math.round(
        vocabScore * 0.25 + grammarScore * 0.27 + fluencyScore * 0.28 + pronunciationScore * 0.20
      )
    )
  );

  const tierAnchorScore = adj < 0
    ? rawAdjustedComposite
    : Math.max(baseComposite, rawAdjustedComposite);

  if (tierAnchorScore >= 87) return { userCefr: 'C1', nextCefr: 'C2' };
  if (tierAnchorScore >= 72) return { userCefr: 'B2', nextCefr: 'C1' };
  if (tierAnchorScore >= 54) return { userCefr: 'B1', nextCefr: 'B2' };
  if (tierAnchorScore >= 36) return { userCefr: 'A2', nextCefr: 'B1' };
  return { userCefr: 'A1', nextCefr: 'A2' };
}

function getLocalDateKey(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function normalizeStreakState(raw) {
  const today = getLocalDateKey(0);
  const yesterday = getLocalDateKey(-1);
  const count = Number(raw?.count || raw?.streak || 0);
  const lastDate = raw?.lastDate || raw?.lastStreakDate || null;
  const rawActs = Array.isArray(raw?.todayActivities)
    ? raw.todayActivities
    : Array.isArray(raw?.todayStreakActivities)
    ? raw.todayStreakActivities
    : [];
  const validActs = rawActs.filter((a) => a && a !== 'login');

  if (lastDate === today) {
    if (rawActs.length > 0 && validActs.length === 0) {
      const rolledBack = Math.max(0, count - 1);
      return {
        count: rolledBack,
        lastDate: rolledBack > 0 ? yesterday : null,
        todayCompleted: false,
        todayActivities: [],
      };
    }
    return {
      count: Math.max(1, count || 1),
      lastDate: today,
      todayCompleted: true,
      todayActivities: validActs,
    };
  }
  if (lastDate === yesterday) {
    return {
      count: Math.max(1, count || 1),
      lastDate: yesterday,
      todayCompleted: false,
      todayActivities: [],
    };
  }
  return {
    count: 0,
    lastDate: null,
    todayCompleted: false,
    todayActivities: [],
  };
}

export const FREE_LIMITS = {
  MENTOR_DAILY: 15,
  FREE_TALK_DAILY: 5,
  PRO_STREAK_FREEZES: 2,
  PRACTICE_TRIAL_TOTAL: 4,
};

function normalizeMasteredList(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const res = [];
  for (const item of list) {
    const clean = String(item || '').trim().toLowerCase();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      res.push(clean);
    }
  }
  return res;
}

function mergeMasteredLists(a = [], b = []) {
  return normalizeMasteredList([...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]);
}

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [knownWords, setKnownWords] = useState(0);
  const [masteredWords, setMasteredWords] = useState([]);
  const [masteredWordDetails, setMasteredWordDetails] = useState({});
  const [dismissedLearnedWords, setDismissedLearnedWords] = useState([]);
  const [favorites, setFavorites] = useState([]);
  const [savedWords, setSavedWords] = useState([]);
  const [wrongWords, setWrongWords] = useState([]);
  const wrongWordsRef = useRef([]);
  const [aiConsentEnabled, setAiConsentEnabled] = useState(true);
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [streak, setStreak] = useState(0);
  const [streakCompletedToday, setStreakCompletedToday] = useState(false);
  const [streakCelebration, setStreakCelebration] = useState(null);
  const dismissStreakCelebration = () => setStreakCelebration(null);
  const [followers, setFollowers] = useState([]);
  const [following, setFollowing] = useState([]);
  const [unreadCount, setUnreadCount] = useState(1);
  const [dailyQuota, setDailyQuota] = useState({
    date: getLocalDateKey(0),
    mentorMsgs: 0,
    freeTalkTurns: 0,
  });
  const [practiceTrialUsed, setPracticeTrialUsed] = useState(0);
  const practiceTrialUsedRef = useRef(0);

  const streakDataRef = useRef({ count: 0, lastDate: null, todayActivities: [] });
  const streakCompletedTodayRef = useRef(false);
  const masteredWordsRef = useRef([]);
  const masteredWordDetailsRef = useRef({});
  const dismissedLearnedWordsRef = useRef([]);
  const knownWordsRef = useRef(0);

  useEffect(() => {
    streakCompletedTodayRef.current = streakCompletedToday;
  }, [streakCompletedToday]);

  useEffect(() => {
    loadSession();
  }, []);

  useEffect(() => {
    if (!user?.username) {
      setDailyQuota({ date: getLocalDateKey(0), mentorMsgs: 0, freeTalkTurns: 0 });
      practiceTrialUsedRef.current = 0;
      setPracticeTrialUsed(0);
      wrongWordsRef.current = [];
      setWrongWords([]);
      return;
    }
    const wrongStorageKey = `@lingua_wrong_words_v1_${String(user.username).toLowerCase()}`;
    Storage.get(wrongStorageKey, [])
      .then((list) => {
        const cleanList = Array.isArray(list) ? list : [];
        wrongWordsRef.current = cleanList;
        setWrongWords(cleanList);
      })
      .catch(() => {});
    Storage.getDailyQuota(user.username)
      .then((q) => setDailyQuota(q))
      .catch(() => {});
    Storage.getPracticeTrialUsed(user.username)
      .then((localUsed) => {
        const mergedUsed = Math.max(
          Number(localUsed || 0),
          Number(user?.practiceTrialUsed || 0)
        );
        const clamped = Math.max(0, Math.min(FREE_LIMITS.PRACTICE_TRIAL_TOTAL, mergedUsed));
        practiceTrialUsedRef.current = clamped;
        setPracticeTrialUsed(clamped);
        if (clamped > Number(localUsed || 0)) {
          Storage.setPracticeTrialUsed(user.username, clamped).catch(() => {});
        }
      })
      .catch(() => {});
  }, [user?.username]);

  useEffect(() => {
    if (!user?.username) return;
    NotificationService.syncStreakReminders({
      completedToday: streakCompletedToday,
      streakCount: streak,
    }).catch(() => {});
  }, [user?.username, streak, streakCompletedToday]);

  useEffect(() => {
    const activeName = (user?.username || '').trim();
    if (!activeName) {
      try {
        NativeModules.MessageWatcherNative?.stopWatching?.();
      } catch (_) {}
      return undefined;
    }

    Api.setUserPresence(activeName, true).catch(() => {});

    const myReceiverUid = `uid_${activeName.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
    const notifiedStorageKey = `@dm_notified_ids_${activeName.toLowerCase()}`;
    const seenMapKey = `@dm_seen_${activeName.toLowerCase()}`;

    let storageHydrated = false;
    const knownMsgIds = new Set();
    const recentMsgsBySender = {};
    let unsubByReceiver = null;
    let unsubByReceiverUid = null;
    const { MessageWatcherNative } = NativeModules;

    try {
      if (MessageWatcherNative?.startWatching) {
        MessageWatcherNative.startWatching(activeName);
        MessageWatcherNative.setAppForegroundState(
          AppState.currentState === 'active',
          NotificationService.activeChatPartner || ''
        );
      }
    } catch (_) {}

    const persistNotifiedIds = () => {
      const arr = Array.from(knownMsgIds).slice(-250);
      Storage.set(notifiedStorageKey, arr).catch(() => {});
      try {
        if (MessageWatcherNative?.syncKnownDocIds) {
          MessageWatcherNative.syncKnownDocIds(arr);
        }
      } catch (_) {}
    };

    const syncNativeKnownIds = async () => {
      try {
        if (MessageWatcherNative?.getKnownDocIds) {
          const nativeIds = await MessageWatcherNative.getKnownDocIds();
          if (Array.isArray(nativeIds)) {
            nativeIds.forEach((id) => {
              if (id) knownMsgIds.add(id);
            });
          }
        }
      } catch (_) {}
    };

    let isProcessingDocs = false;
    const processIncomingDocs = async (docsList, isInitial = false) => {
      if (!docsList || docsList.length === 0 || isProcessingDocs) return;
      isProcessingDocs = true;
      try {
        await syncNativeKnownIds();

      if (!storageHydrated) {
        try {
          const savedIds = await Storage.get(notifiedStorageKey, null);
          if (Array.isArray(savedIds)) {
            savedIds.forEach((id) => knownMsgIds.add(id));
          } else if (isInitial) {
            // Very first run on this install: mark messages older than 10 minutes as already known
            const cutoff = Date.now() - 10 * 60 * 1000;
            docsList.forEach((d) => {
              const dt = new Date(d.data()?.createdAt || 0).getTime();
              if (!dt || dt < cutoff) {
                knownMsgIds.add(d.id);
              }
            });
          }
          persistNotifiedIds();
        } catch (_) {}
        storageHydrated = true;
      }

      const newlyTriggeredSenders = new Set();

      docsList.forEach((docSnap) => {
        const docId = docSnap.id;
        const data = typeof docSnap.data === 'function' ? (docSnap.data() || {}) : docSnap;
        const sender = (data.sender || '').trim();
        if (
          !sender ||
          sender.toLowerCase() === activeName.toLowerCase() ||
          sender === 'English_Mentor' ||
          sender === 'English_AI'
        ) {
          knownMsgIds.add(docId);
          return;
        }

        const senderKey = sender;
        if (!recentMsgsBySender[senderKey]) {
          recentMsgsBySender[senderKey] = [];
        }

        const existsInBuffer = recentMsgsBySender[senderKey].some((m) => m.id === docId);
        if (!existsInBuffer) {
          recentMsgsBySender[senderKey].push({
            id: docId,
            sender,
            receiver: data.receiver || activeName,
            pairId: data.pairId || [activeName, sender].sort().join('___'),
            content: data.content || '',
            messageType: data.messageType || 'text',
            createdAt: data.createdAt || '',
          });
          recentMsgsBySender[senderKey].sort(
            (a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0)
          );
          if (recentMsgsBySender[senderKey].length > 12) {
            recentMsgsBySender[senderKey] = recentMsgsBySender[senderKey].slice(-12);
          }
        }

        if (!knownMsgIds.has(docId)) {
          knownMsgIds.add(docId);
          newlyTriggeredSenders.add(senderKey);
        }
      });

      if (newlyTriggeredSenders.size > 0) {
        persistNotifiedIds();
        setUnreadCount((prev) => prev + 1);

        const seenMap = (await Storage.get(seenMapKey, {})) || {};

        for (const sName of newlyTriggeredSenders) {
          const allFromSender = recentMsgsBySender[sName] || [];
          const docPairId =
            allFromSender[allFromSender.length - 1]?.pairId ||
            [activeName, sName].sort().join('___');
          const seenEntry =
            seenMap[docPairId] ||
            seenMap[[activeName, sName].sort().join('___')] ||
            null;
          const seenAt = seenEntry?.seenAt || '';
          const unreadMsgs = seenAt
            ? allFromSender.filter((m) => (m.createdAt || '') > seenAt)
            : allFromSender.slice(-4);
          const toDisplay =
            unreadMsgs.length > 0 ? unreadMsgs.slice(-4) : allFromSender.slice(-4);

          await NotificationService.triggerIncomingMessageNotification({
            senderName: sName,
            receiverName: activeName,
            messages: toDisplay,
            pairId: docPairId,
          }).catch(() => {});
        }
      }
      } finally {
        isProcessingDocs = false;
      }
    };

    // Lightweight REST polling instead of 18+ MB Firestore SDK onSnapshot streams (prevents OOM & hangs)
    const syncUserFlagsFromRest = async () => {
      try {
        const d = await FirebaseService.getUserInfo(activeName);
        if (!d || d.username !== activeName) return;
        const warn = d.adminWarning && typeof d.adminWarning === 'object' ? d.adminWarning : null;
        setUser((prev) => {
          if (!prev || prev.username !== activeName) return prev;
          const prevWarnId = prev.adminWarning?.id || '';
          const prevWarnAck = Boolean(prev.adminWarning?.acknowledged);
          const nextWarnId = warn?.id || '';
          const nextWarnAck = Boolean(warn?.acknowledged);
          const nextPro = Boolean(d.isPro);
          const nextHidden = Boolean(d.contentHidden);
          if (
            prevWarnId === nextWarnId &&
            prevWarnAck === nextWarnAck &&
            Boolean(prev.isPro) === nextPro &&
            Boolean(prev.contentHidden) === nextHidden
          ) {
            return prev;
          }
          const nextUser = {
            ...prev,
            adminWarning: warn,
            isPro: nextPro,
            contentHidden: nextHidden,
          };
          Storage.set(Storage.KEYS.USER, nextUser).catch(() => {});
          return nextUser;
        });
      } catch (_) {}
    };

    let lastIncomingPollAt = 0;
    let lastFlagsSyncAt = 0;
    const pollIncomingMessages = async (light = true, force = false) => {
      if (!force && Date.now() - lastIncomingPollAt < 45000) return;
      try {
        const myFbUid = String(auth?.currentUser?.uid || '').trim();
        const rows = await FirebaseService.getConversationMessagesForUser(
          activeName,
          myFbUid,
          myReceiverUid,
          { light }
        );
        lastIncomingPollAt = Date.now();
        if (Array.isArray(rows) && rows.length > 0) {
          await processIncomingDocs(rows, !storageHydrated);
        }
      } catch (_) {}
    };

    // [web] Same rule as the chat screens: read only when /api/dm/signal reports something new.
    const pollIfSignalled = async () => {
      const sig = await checkDmSignal({ username: activeName });
      if (sig?.ok && sig.userTs > lastIncomingPollAt) await pollIncomingMessages(true, false);
    };

    const throttledSyncUserFlags = async (force = false) => {
      if (!force && Date.now() - lastFlagsSyncAt < 150000) return;
      lastFlagsSyncAt = Date.now();
      await syncUserFlagsFromRest();
    };

    pollIncomingMessages(false, true);
    throttledSyncUserFlags(true);

    let tickCounter = 0;
    const heartbeat = setInterval(() => {
      tickCounter += 1;
      if (AppState.currentState === 'active') {
        if (tickCounter % 2 === 0) {
          Api.setUserPresence(activeName, true).catch(() => {});
        }
        if (tickCounter % 6 === 0) {
          throttledSyncUserFlags(false);
        }
      } else if (tickCounter % 4 === 0) {
        // [web] No native watcher in a hidden tab: ask the RAM signal before reading Firestore.
        if (Platform.OS === 'web') pollIfSignalled();
        else pollIncomingMessages(true, false);
      }
    }, 30000);

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      Api.setUserPresence(activeName, nextState === 'active').catch(() => {});
      try {
        if (MessageWatcherNative?.setAppForegroundState) {
          MessageWatcherNative.setAppForegroundState(
            nextState === 'active',
            NotificationService.activeChatPartner || ''
          );
        }
      } catch (_) {}
      if (nextState === 'background' || nextState === 'inactive') {
        persistNotifiedIds();
        if (Platform.OS === 'web') return; // [web] tab switches are frequent; the heartbeat covers this
        pollIncomingMessages(true, false);
      } else if (nextState === 'active') {
        syncNativeKnownIds().then(() => {
          if (Platform.OS === 'web') pollIfSignalled(); // [web]
          else pollIncomingMessages(true, false);
          throttledSyncUserFlags(false);
        });
        const refreshed = normalizeStreakState(streakDataRef.current);
        streakDataRef.current = {
          count: refreshed.count,
          lastDate: refreshed.lastDate,
          todayActivities: refreshed.todayActivities,
        };
        streakCompletedTodayRef.current = refreshed.todayCompleted;
        setStreak(refreshed.count);
        setStreakCompletedToday(refreshed.todayCompleted);
      }
    });

    return () => {
      clearInterval(heartbeat);
      appStateSub?.remove();
      Api.setUserPresence(activeName, false).catch(() => {});
    };
  }, [user?.username]);

  const recordStreakActivity = async (activityType = 'daily', explicitUsername = null) => {
    if (!activityType || activityType === 'login') {
      return { incremented: false, streak: streakDataRef.current?.count || 0 };
    }

    const targetUser = explicitUsername || user?.username;
    const today = getLocalDateKey(0);
    const yesterday = getLocalDateKey(-1);
    const cur = streakDataRef.current || { count: 0, lastDate: null, todayActivities: [] };
    const wasCompletedToday = cur.lastDate === today;

    let next;
    let incremented = false;
    if (cur.lastDate === today) {
      const mergedActs = cur.todayActivities.includes(activityType)
        ? cur.todayActivities
        : [...cur.todayActivities, activityType];
      next = {
        count: Math.max(1, Number(cur.count) || 1),
        lastDate: today,
        todayActivities: mergedActs,
      };
    } else if (cur.lastDate === yesterday) {
      incremented = true;
      next = {
        count: (Number(cur.count) || 0) + 1,
        lastDate: today,
        todayActivities: [activityType],
      };
    } else {
      incremented = true;
      next = {
        count: 1,
        lastDate: today,
        todayActivities: [activityType],
      };
    }

    streakDataRef.current = next;
    streakCompletedTodayRef.current = true;
    setStreak(next.count);
    setStreakCompletedToday(true);

    if (!wasCompletedToday) {
      setStreakCelebration({
        streak: next.count,
        previousStreak: Number(cur.count || 0),
        activityType,
        triggeredAt: Date.now(),
      });
    }

    try {
      if (targetUser) {
        await Storage.setUserStreakData(targetUser, next);
        const cat = ['quiz', 'match', 'sentence', 'mix'].includes(activityType) ? 'improvement' : 'practice';
        Storage.recordAiTelemetry(targetUser, { activityCategory: cat }).catch(() => {});
      }
      await Storage.remove(Storage.KEYS.STREAK_DATA);
      await Storage.remove(Storage.KEYS.STREAK);
    } catch (_) {}

    if (targetUser) {
      Api.updateStreak(targetUser, {
        streak: next.count,
        lastStreakDate: next.lastDate,
        todayStreakActivities: next.todayActivities,
      }).catch(() => {});
    }

    NotificationService.syncStreakReminders({
      completedToday: true,
      streakCount: next.count,
    }).catch(() => {});

    return { incremented, streak: next.count };
  };

  const loadSession = async () => {
    try {
      let savedUser = await Storage.get(Storage.KEYS.USER);
      // [web] A saved profile without a Firebase session would look signed in but fail everywhere.
      if (Platform.OS === 'web' && savedUser && !(await hasWebSession())) {
        await Storage.remove(Storage.KEYS.USER);
        savedUser = null;
      }
      const savedKnown = await Storage.get(Storage.KEYS.KNOWN_WORDS, 0);
      const savedFavs = await Storage.get(Storage.KEYS.FAVORITES, []);
      const storedConsent = await Storage.get('@lingua_ai_consent_v1', true);
      setAiConsentEnabled(storedConsent !== false);
      const storedNotifEnabled = await Storage.get('@lingua_notifications_enabled_v1', true);
      setNotificationsEnabled(storedNotifEnabled !== false);
      const storedSavedWords = await Storage.get('@lingua_saved_words_v1', []);

      // Clear legacy unscoped global streak keys so accounts never bleed streaks into one another
      await Storage.remove(Storage.KEYS.STREAK_DATA).catch(() => {});
      await Storage.remove(Storage.KEYS.STREAK).catch(() => {});

      if (savedUser && typeof savedUser === 'object' && savedUser.username) {
        const savedStreakData = await Storage.getUserStreakData(savedUser.username);
        const normLocal = normalizeStreakState(savedStreakData);

        streakDataRef.current = {
          count: normLocal.count,
          lastDate: normLocal.lastDate,
          todayActivities: normLocal.todayActivities,
        };
        streakCompletedTodayRef.current = normLocal.todayCompleted;

        if (
          savedStreakData &&
          (normLocal.count !== Number(savedStreakData?.count || savedStreakData?.streak || 0) ||
            normLocal.lastDate !== (savedStreakData?.lastDate || savedStreakData?.lastStreakDate || null))
        ) {
          await Storage.setUserStreakData(savedUser.username, streakDataRef.current);
        }
        const localSavedPic = savedUser.username
          ? await Storage.get(`@avatar_${savedUser.username.toLowerCase()}`, null)
          : null;
        const localSavedBio = savedUser.username
          ? await Storage.get(`@bio_${savedUser.username.toLowerCase()}`, null)
          : null;
        const initialUser = {
          ...savedUser,
          profilePic: savedUser.profilePic || localSavedPic || null,
          bio: savedUser.bio !== undefined ? savedUser.bio : (localSavedBio || ''),
          email: savedUser.email || '',
          emailVerified: savedUser.email ? Boolean(savedUser.emailVerified) : true,
          isPro: Boolean(savedUser.isPro),
          proPlan: savedUser.proPlan || null,
          proExpiresAt: savedUser.proExpiresAt || null,
          streakFreezesLeft: Number(savedUser.streakFreezesLeft || 0),
          weeklyReportEnabled: Boolean(savedUser.weeklyReportEnabled),
          showInCommunity: savedUser.showInCommunity !== false,
          practiceTrialUsed: Number(savedUser.practiceTrialUsed || 0),
        };
        if (initialUser.profilePic && initialUser.username) {
          setCachedUserAvatar(initialUser.username, initialUser.profilePic);
        }
        const localMastered = await Storage.getMasteredWords(initialUser.username);
        const localDetails = await Storage.getMasteredWordDetails(initialUser.username);
        const localDismissed = await Storage.getDismissedLearnedWords(initialUser.username);
        const initialKnown = Math.max(Number(savedKnown || 0), localMastered.length);
        masteredWordsRef.current = localMastered;
        masteredWordDetailsRef.current = localDetails;
        dismissedLearnedWordsRef.current = localDismissed;
        knownWordsRef.current = initialKnown;
        setUser(initialUser);
        setKnownWords(initialKnown);
        setMasteredWords(localMastered);
        setMasteredWordDetails(localDetails);
        setDismissedLearnedWords(localDismissed);
        setFavorites(savedFavs);
        setSavedWords(Array.isArray(storedSavedWords) ? storedSavedWords : []);
        setStreak(normLocal.count);
        setStreakCompletedToday(normLocal.todayCompleted);
        // Unblock Splash immediately once local user session is hydrated (cloud sync runs asynchronously)
        setLoading(false);

        // Ensure Firebase Auth session is hydrated for AI proxy, reports & Play Billing
        Api.ensureSignedInFirebaseAuth?.(initialUser).catch(() => {});

        // Fetch latest from API in background
        try {
          const info = await Api.getUserInfo(savedUser.username);
          const resolvedUid = info?.firebaseUid || initialUser.firebaseUid || '';
          const subDoc = await Api.getSubscriptionStatus(resolvedUid).catch(() => null);
          if (info || subDoc) {
            const mergedBio =
              typeof info?.bio === 'string' && info.bio.trim()
                ? info.bio
                : initialUser.bio !== undefined
                ? initialUser.bio
                : (info?.bio || '');
            const mergedUser = {
              ...initialUser,
              firebaseUid: resolvedUid || initialUser.firebaseUid || '',
              profilePic: info?.profilePic || initialUser.profilePic || null,
              bio: mergedBio,
              email: info?.email !== undefined ? info.email : (initialUser.email || ''),
              emailVerified: info?.emailVerified !== undefined ? info.emailVerified : (initialUser.emailVerified !== false),
              isPro: subDoc
                ? Boolean(subDoc.isPro)
                : info?.isPro !== undefined
                ? Boolean(info.isPro)
                : initialUser.isPro,
              proPlan: subDoc
                ? (subDoc.proPlan || null)
                : info?.proPlan !== undefined
                ? info.proPlan
                : initialUser.proPlan,
              proExpiresAt: subDoc
                ? (subDoc.proExpiresAt || null)
                : info?.proExpiresAt !== undefined
                ? info.proExpiresAt
                : initialUser.proExpiresAt,
              subscriptionStatus: subDoc?.status || info?.subscriptionStatus || initialUser.subscriptionStatus || 'none',
              streakFreezesLeft:
                info?.streakFreezesLeft !== undefined
                  ? Number(info.streakFreezesLeft)
                  : initialUser.streakFreezesLeft,
              weeklyReportEnabled:
                info?.weeklyReportEnabled !== undefined
                  ? Boolean(info.weeklyReportEnabled)
                  : initialUser.weeklyReportEnabled,
              nativeLang: info?.nativeLang || initialUser.nativeLang || 'tr',
              learningLang: info?.learningLang || initialUser.learningLang || 'en',
              showInCommunity:
                info?.showInCommunity !== undefined
                  ? info.showInCommunity !== false
                  : initialUser.showInCommunity !== false,
              practiceTrialUsed: Math.max(
                Number(initialUser.practiceTrialUsed || 0),
                Number(info?.practiceTrialUsed || 0)
              ),
            };
            if (mergedUser.profilePic && mergedUser.username) {
              setCachedUserAvatar(mergedUser.username, mergedUser.profilePic);
              await Storage.set(`@avatar_${savedUser.username.toLowerCase()}`, mergedUser.profilePic);
            }
            if (mergedUser.username) {
              await Storage.set(`@bio_${savedUser.username.toLowerCase()}`, mergedBio);
            }
            setUser(mergedUser);
            await Storage.set(Storage.KEYS.USER, mergedUser);
            if (!info) return;
            const cloudMastered = normalizeMasteredList(info.masteredWords || []);
            const mergedMastered = mergeMasteredLists(cloudMastered, localMastered);
            const cloudDismissed = normalizeMasteredList(info.dismissedLearnedWords || []);
            const mergedDismissed = mergeMasteredLists(cloudDismissed, localDismissed);
            const cloudDetails =
              info.masteredWordDetails && typeof info.masteredWordDetails === 'object'
                ? info.masteredWordDetails
                : {};
            const mergedDetails = { ...cloudDetails, ...localDetails };
            const resolvedKnown = Math.max(
              Number(info.knownWords || 0),
              Number(knownWordsRef.current || 0),
              mergedMastered.length
            );
            masteredWordsRef.current = mergedMastered;
            masteredWordDetailsRef.current = mergedDetails;
            dismissedLearnedWordsRef.current = mergedDismissed;
            knownWordsRef.current = resolvedKnown;
            setMasteredWords(mergedMastered);
            setMasteredWordDetails(mergedDetails);
            setDismissedLearnedWords(mergedDismissed);
            setKnownWords(resolvedKnown);
            await Storage.setMasteredWords(savedUser.username, mergedMastered);
            await Storage.setMasteredWordDetails(savedUser.username, mergedDetails);
            await Storage.setDismissedLearnedWords(savedUser.username, mergedDismissed);
            await Storage.set(Storage.KEYS.KNOWN_WORDS, resolvedKnown);
            if (mergedDismissed.length > cloudDismissed.length) {
              Api.updateDismissedLearnedWords(savedUser.username, mergedDismissed).catch(() => {});
            }
            if (
              mergedMastered.length > cloudMastered.length ||
              resolvedKnown > Number(info.knownWords || 0) ||
              Object.keys(mergedDetails).length > Object.keys(cloudDetails).length
            ) {
              Api.updateMasteredWords(
                savedUser.username,
                resolvedKnown,
                mergedMastered,
                mergedDetails
              ).catch(() => {});
            }
            if (info.followers) setFollowers(info.followers);
            if (info.following) setFollowing(info.following);

            if (info.lastStreakDate) {
              const normCloud = normalizeStreakState({
                count: info.streak,
                lastDate: info.lastStreakDate,
                todayActivities: info.todayStreakActivities,
              });
              const curNorm = normalizeStreakState(streakDataRef.current);
              const pickCloud =
                (normCloud.lastDate || '') > (curNorm.lastDate || '') ||
                (normCloud.lastDate === curNorm.lastDate && normCloud.count > curNorm.count);
              const winner = pickCloud ? normCloud : curNorm;
              streakDataRef.current = {
                count: winner.count,
                lastDate: winner.lastDate,
                todayActivities: winner.todayActivities,
              };
              streakCompletedTodayRef.current = winner.todayCompleted;
              setStreak(winner.count);
              setStreakCompletedToday(winner.todayCompleted);
              await Storage.setUserStreakData(savedUser.username, streakDataRef.current);
              if (winner.count !== Number(info.streak || 0) || winner.lastDate !== info.lastStreakDate) {
                Api.updateStreak(savedUser.username, {
                  streak: winner.count,
                  lastStreakDate: winner.lastDate,
                  todayStreakActivities: winner.todayActivities,
                }).catch(() => {});
              }
            }
          }
        } catch (e) {
          // Keep offline state
        }
      }
    } catch (e) {
      console.warn('Session load error:', e);
    } finally {
      setLoading(false);
    }
  };

  const login = async (username, password) => {
    const res = await Api.login(username, password);
    if (res.success) {
      const cleanName = (res.username || username).trim();
      const [savedAvatar, savedBio, directInfo] = await Promise.all([
        Storage.get(`@avatar_${cleanName.toLowerCase()}`, null),
        Storage.get(`@bio_${cleanName.toLowerCase()}`, null),
        res.user ? Promise.resolve(res.user) : Api.getUserInfo(cleanName),
      ]);
      const info = directInfo || res.user || null;
      const resolvedUid = info?.firebaseUid || res.user?.firebaseUid || '';
      const resolvedPic = info?.profilePic || res.user?.profilePic || savedAvatar || null;
      const resolvedBio = info?.bio || res.user?.bio || savedBio || '';
      const userData = {
        username: cleanName,
        firebaseUid: resolvedUid,
        profilePic: resolvedPic,
        bio: resolvedBio,
        email: info?.email || res.user?.email || '',
        emailVerified: info?.emailVerified !== false && res.user?.emailVerified !== false,
        isPro: Boolean(info?.isPro ?? res.user?.isPro),
        proPlan: info?.proPlan || res.user?.proPlan || null,
        proExpiresAt: info?.proExpiresAt || res.user?.proExpiresAt || null,
        subscriptionStatus: info?.subscriptionStatus || 'none',
        streakFreezesLeft: Number(info?.streakFreezesLeft ?? res.user?.streakFreezesLeft ?? 0),
        weeklyReportEnabled: Boolean(info?.weeklyReportEnabled ?? res.user?.weeklyReportEnabled),
        nativeLang: info?.nativeLang || 'tr',
        learningLang: info?.learningLang || 'en',
        showInCommunity: info?.showInCommunity !== false && res.user?.showInCommunity !== false,
        practiceTrialUsed: Math.max(
          Number(info?.practiceTrialUsed || 0),
          Number(res.user?.practiceTrialUsed || 0)
        ),
      };
      setUser(userData);
      Storage.set(Storage.KEYS.USER, userData).catch(() => {});
      if (resolvedPic) {
        setCachedUserAvatar(cleanName, resolvedPic);
        Storage.set(`@avatar_${cleanName.toLowerCase()}`, resolvedPic).catch(() => {});
      }
      if (resolvedBio) {
        Storage.set(`@bio_${cleanName.toLowerCase()}`, resolvedBio).catch(() => {});
      }

      // Sync subscription, mastered words and streak in background so slow internet never blocks Login navigation
      (async () => {
        try {
          if (resolvedUid) {
            const subDoc = await Promise.race([
              Api.getSubscriptionStatus(resolvedUid).catch(() => null),
              new Promise((r) => setTimeout(() => r(null), 1500)),
            ]);
            if (subDoc) {
              setUser((prev) => {
                if (!prev || prev.username !== cleanName) return prev;
                const nextU = {
                  ...prev,
                  isPro: Boolean(subDoc.isPro),
                  proPlan: subDoc.proPlan || null,
                  proExpiresAt: subDoc.proExpiresAt || null,
                  subscriptionStatus: subDoc.status || prev.subscriptionStatus || 'none',
                };
                Storage.set(Storage.KEYS.USER, nextU).catch(() => {});
                return nextU;
              });
            }
          }
        } catch (_) {}
      })();

      const [localMastered, localDetails, localDismissed] = await Promise.all([
        Storage.getMasteredWords(cleanName),
        Storage.getMasteredWordDetails(cleanName),
        Storage.getDismissedLearnedWords(cleanName),
      ]);
      const cloudMastered = normalizeMasteredList(info?.masteredWords || []);
      const mergedMastered = mergeMasteredLists(cloudMastered, localMastered);
      const cloudDismissed = normalizeMasteredList(info?.dismissedLearnedWords || []);
      const mergedDismissed = mergeMasteredLists(cloudDismissed, localDismissed);
      const cloudDetails =
        info?.masteredWordDetails && typeof info.masteredWordDetails === 'object'
          ? info.masteredWordDetails
          : {};
      const mergedDetails = { ...cloudDetails, ...localDetails };
      const resolvedKnown = Math.max(Number(info?.knownWords || 0), mergedMastered.length);
      masteredWordsRef.current = mergedMastered;
      masteredWordDetailsRef.current = mergedDetails;
      dismissedLearnedWordsRef.current = mergedDismissed;
      knownWordsRef.current = resolvedKnown;
      setMasteredWords(mergedMastered);
      setMasteredWordDetails(mergedDetails);
      setDismissedLearnedWords(mergedDismissed);
      setKnownWords(resolvedKnown);
      await Promise.all([
        Storage.setMasteredWords(cleanName, mergedMastered),
        Storage.setMasteredWordDetails(cleanName, mergedDetails),
        Storage.setDismissedLearnedWords(cleanName, mergedDismissed),
        Storage.set(Storage.KEYS.KNOWN_WORDS, resolvedKnown),
      ]);
      if (mergedDismissed.length > cloudDismissed.length) {
        Api.updateDismissedLearnedWords(cleanName, mergedDismissed).catch(() => {});
      }
      if (
        mergedMastered.length > cloudMastered.length ||
        resolvedKnown > Number(info?.knownWords || 0) ||
        Object.keys(mergedDetails).length > Object.keys(cloudDetails).length
      ) {
        Api.updateMasteredWords(cleanName, resolvedKnown, mergedMastered, mergedDetails).catch(
          () => {}
        );
      }

      if (info) {
        setFollowers(info.followers || []);
        setFollowing(info.following || []);
      }

      const localStreakRaw = await Storage.getUserStreakData(cleanName);
      const normLocal = normalizeStreakState(localStreakRaw);
      const normCloud = info?.lastStreakDate
        ? normalizeStreakState({
            count: info.streak,
            lastDate: info.lastStreakDate,
            todayActivities: info.todayStreakActivities,
          })
        : { count: 0, lastDate: null, todayCompleted: false, todayActivities: [] };
      const pickCloud =
        (normCloud.lastDate || '') > (normLocal.lastDate || '') ||
        (normCloud.lastDate === normLocal.lastDate && normCloud.count >= normLocal.count);
      const baseStreak = pickCloud ? normCloud : normLocal;
      streakDataRef.current = {
        count: baseStreak.count,
        lastDate: baseStreak.lastDate,
        todayActivities: baseStreak.todayActivities,
      };
      streakCompletedTodayRef.current = baseStreak.todayCompleted;
      setStreak(baseStreak.count);
      setStreakCompletedToday(baseStreak.todayCompleted);
      await Storage.setUserStreakData(cleanName, streakDataRef.current);
      await Storage.remove(Storage.KEYS.STREAK_DATA);
      await Storage.remove(Storage.KEYS.STREAK);

      if (info?.lastStreakDate && (baseStreak.count !== Number(info.streak || 0) || baseStreak.lastDate !== info.lastStreakDate)) {
        Api.updateStreak(cleanName, {
          streak: baseStreak.count,
          lastStreakDate: baseStreak.lastDate,
          todayStreakActivities: baseStreak.todayActivities,
        }).catch(() => {});
      }

      NotificationService.syncStreakReminders({
        completedToday: baseStreak.todayCompleted,
        streakCount: baseStreak.count,
      }).catch(() => {});

      return { success: true };
    }
    return {
      success: false,
      needsVerification: Boolean(res.needsVerification),
      email: res.email || '',
      username: res.username || username,
      message: res.message || 'Giriş başarısız'
    };
  };

  const register = async (username, password, email) => {
    const res = await Api.register(username, password, email);
    if (res.success) {
      if (res.needsVerification) {
        return {
          success: true,
          needsVerification: true,
          username: res.username || username.trim(),
          email: res.email || (email || '').trim().toLowerCase(),
        };
      }
      return await login(username, password);
    }
    return { success: false, message: res.message || 'Kayıt başarısız' };
  };

  const checkEmailVerification = async (targetUser, email, password) => {
    return await Api.checkEmailVerification(targetUser, email, password);
  };

  const resendVerificationEmail = async (email, password) => {
    return await Api.resendVerificationEmail(email, password);
  };

  const logout = async () => {
    if (user?.username) {
      Api.setUserPresence(user.username, false).catch(() => {});
    }
    NotificationService.cancelStreakReminders().catch(() => {});
    await signOut(auth).catch(() => {});
    await Storage.remove(Storage.KEYS.USER);
    await Storage.remove(Storage.KEYS.AUTH_USER);
    await Storage.remove(Storage.KEYS.AI_API_KEY);
    await Storage.remove(Storage.KEYS.STREAK_DATA);
    await Storage.remove(Storage.KEYS.STREAK);
    await Storage.remove('@lingua_fb_cred_v1').catch(() => {});
    if (Platform.OS === 'web') await clearWebPrivateData(user?.username).catch(() => {}); // [web]
    setUser(null);
    setStreakCelebration(null);
    knownWordsRef.current = 0;
    masteredWordsRef.current = [];
    masteredWordDetailsRef.current = {};
    dismissedLearnedWordsRef.current = [];
    setKnownWords(0);
    setMasteredWords([]);
    setMasteredWordDetails({});
    setDismissedLearnedWords([]);
    setStreak(0);
    setStreakCompletedToday(false);
    streakCompletedTodayRef.current = false;
    streakDataRef.current = { count: 0, lastDate: null, todayActivities: [] };
  };

  const updateScore = async (increment = 1) => {
    const newScore = (Number(knownWordsRef.current) || knownWords || 0) + increment;
    knownWordsRef.current = newScore;
    setKnownWords(newScore);
    await Storage.set(Storage.KEYS.KNOWN_WORDS, newScore);
    if (user) {
      Api.updateScore(user.username, newScore);
    }
  };

  const markWordMastered = async (wordKey, wordMeta = null) => {
    const key = String(wordKey || '').trim().toLowerCase();
    if (!key) {
      return { added: false, alreadyMastered: false, knownWords: knownWordsRef.current };
    }

    let nextDetails = masteredWordDetailsRef.current;
    let detailsUpdated = false;
    if (wordMeta && typeof wordMeta === 'object') {
      const lw = String(wordMeta.learningWord || wordMeta.word || wordKey || '').trim();
      const nw = String(wordMeta.nativeWord || wordMeta.meaning || '').trim();
      const ew = String(wordMeta.enWord || wordKey || lw).trim();
      const existing = masteredWordDetailsRef.current[key];
      if (!existing || (!existing.nativeWord && nw)) {
        nextDetails = {
          ...masteredWordDetailsRef.current,
          [key]: {
            word: lw || key,
            meaning: nw || existing?.meaning || '',
            learningWord: lw || key,
            nativeWord: nw || existing?.nativeWord || '',
            enWord: ew || lw || key,
            sourceLang: wordMeta.sourceLang || existing?.sourceLang || 'en',
          },
        };
        masteredWordDetailsRef.current = nextDetails;
        setMasteredWordDetails(nextDetails);
        detailsUpdated = true;
      }
    }

    if (masteredWordsRef.current.includes(key)) {
      if (detailsUpdated) {
        await Storage.setMasteredWordDetails(user?.username, nextDetails);
        if (user?.username) {
          Api.updateMasteredWords(
            user.username,
            knownWordsRef.current,
            masteredWordsRef.current,
            nextDetails
          ).catch(() => {});
        }
      }
      return { added: false, alreadyMastered: true, knownWords: knownWordsRef.current };
    }

    const nextList = [...masteredWordsRef.current, key];
    const nextScore = Math.max((Number(knownWordsRef.current) || 0) + 1, nextList.length);
    masteredWordsRef.current = nextList;
    knownWordsRef.current = nextScore;
    setMasteredWords(nextList);
    setKnownWords(nextScore);
    await Storage.set(Storage.KEYS.KNOWN_WORDS, nextScore);
    await Storage.setMasteredWords(user?.username, nextList);
    if (detailsUpdated) {
      await Storage.setMasteredWordDetails(user?.username, nextDetails);
    }
    if (user?.username) {
      Api.updateMasteredWords(user.username, nextScore, nextList, nextDetails).catch(() => {});
    }
    return { added: true, alreadyMastered: false, knownWords: nextScore };
  };

  const isWordMastered = (wordKey) => {
    const key = String(wordKey || '').trim().toLowerCase();
    if (!key) return false;
    return masteredWords.includes(key);
  };

  const dismissLearnedWord = async (wordKey) => {
    const key = String(wordKey || '').trim().toLowerCase();
    if (!key || dismissedLearnedWordsRef.current.includes(key)) {
      return;
    }
    const nextDismissed = [...dismissedLearnedWordsRef.current, key];
    dismissedLearnedWordsRef.current = nextDismissed;
    setDismissedLearnedWords(nextDismissed);
    await Storage.setDismissedLearnedWords(user?.username, nextDismissed);
    if (user?.username) {
      Api.updateDismissedLearnedWords(user.username, nextDismissed).catch(() => {});
    }
  };

  const toggleFavorite = async (wordObj) => {
    const rawStr = typeof wordObj === 'string' ? wordObj : wordObj?.word;
    const norm = String(rawStr || '').trim().toLowerCase();
    if (!norm) return;
    let newFavs;
    const exists = favorites.some(
      (f) => String(typeof f === 'string' ? f : f?.word || '').trim().toLowerCase() === norm
    );
    if (exists) {
      newFavs = favorites.filter(
        (f) => String(typeof f === 'string' ? f : f?.word || '').trim().toLowerCase() !== norm
      );
    } else {
      newFavs = [...favorites, wordObj];
      const favMeaning =
        typeof wordObj === 'object'
          ? String(wordObj?.meaning || wordObj?.nativeWord || '').trim()
          : '';
      const favExample =
        typeof wordObj === 'object' && Array.isArray(wordObj?.examples) && wordObj.examples[0]
          ? String(wordObj.examples[0])
          : '';
      FsrsService.enqueueCard(user?.username, {
        term: rawStr,
        meaning: favMeaning,
        example: favExample,
        source: 'favorite',
      }).catch(() => {});
    }
    setFavorites(newFavs);
    await Storage.set(Storage.KEYS.FAVORITES, newFavs);
  };

  const isFavorite = (wordStr) => {
    const norm = String(wordStr || '').trim().toLowerCase();
    if (!norm) return false;
    return favorites.some(
      (f) => String(typeof f === 'string' ? f : f?.word || '').trim().toLowerCase() === norm
    );
  };

  const toggleSavedWord = async (wordObj) => {
    const rawStr = typeof wordObj === 'string' ? wordObj : (wordObj?.enWord || wordObj?.learningWord || wordObj?.word);
    const norm = String(rawStr || '').trim().toLowerCase();
    if (!norm) return;
    let nextSaved;
    const exists = savedWords.some(
      (w) => String(typeof w === 'string' ? w : (w?.enWord || w?.learningWord || w?.word || '')).trim().toLowerCase() === norm
    );
    if (exists) {
      nextSaved = savedWords.filter(
        (w) => String(typeof w === 'string' ? w : (w?.enWord || w?.learningWord || w?.word || '')).trim().toLowerCase() !== norm
      );
    } else {
      const baseObj = typeof wordObj === 'string'
        ? { word: wordObj, enWord: wordObj, learningWord: wordObj, meaning: '', nativeWord: '' }
        : wordObj;
      const computedCefr =
        baseObj?.cefr && baseObj.cefr !== 'B1'
          ? baseObj.cefr
          : getWordCefrLevel({ ...baseObj, cefr: undefined });
      const normalizedObj = { ...baseObj, cefr: computedCefr };
      nextSaved = [normalizedObj, ...savedWords];
    }
    setSavedWords(nextSaved);
    await Storage.set('@lingua_saved_words_v1', nextSaved);
  };

  const recordWrongWord = async (entry) => {
    const rawWord =
      typeof entry === 'string'
        ? entry
        : entry?.enWord || entry?.learningWord || entry?.word || '';
    const key = String(rawWord || '').trim().toLowerCase();
    if (!key) return;
    const displayWord =
      (typeof entry === 'object' ? entry?.learningWord || entry?.enWord || entry?.word : entry) ||
      rawWord;
    const meaning =
      typeof entry === 'object' ? String(entry?.meaning || entry?.nativeWord || '').trim() : '';
    const cefr =
      typeof entry === 'object' && entry?.cefr && entry.cefr !== 'B1'
        ? entry.cefr
        : getWordCefrLevel({ enWord: key, word: String(displayWord) });
    const prevList = Array.isArray(wrongWordsRef.current) ? wrongWordsRef.current : [];
    const existing = prevList.find((w) => String(w?.key || w?.word || '').toLowerCase() === key);
    const updatedItem = {
      key,
      word: String(displayWord).trim(),
      enWord: String((typeof entry === 'object' && entry?.enWord) || rawWord).trim(),
      meaning: meaning || existing?.meaning || '',
      cefr,
      userAnswer:
        (typeof entry === 'object' && entry?.userAnswer) || existing?.userAnswer || '',
      correctAnswer:
        (typeof entry === 'object' && entry?.correctAnswer) || existing?.correctAnswer || '',
      count: (Number(existing?.count) || 0) + 1,
      lastWrongAt: Date.now(),
    };
    const nextList = [
      updatedItem,
      ...prevList.filter((w) => String(w?.key || w?.word || '').toLowerCase() !== key),
    ].slice(0, 300);
    wrongWordsRef.current = nextList;
    setWrongWords(nextList);
    if (user?.username) {
      await Storage.set(
        `@lingua_wrong_words_v1_${String(user.username).toLowerCase()}`,
        nextList
      ).catch(() => {});
    }
  };

  const removeWrongWord = async (wordKey) => {
    const key = String(wordKey || '').trim().toLowerCase();
    if (!key) return;
    const prevList = Array.isArray(wrongWordsRef.current) ? wrongWordsRef.current : [];
    const nextList = prevList.filter(
      (w) => String(w?.key || w?.word || '').toLowerCase() !== key
    );
    wrongWordsRef.current = nextList;
    setWrongWords(nextList);
    if (user?.username) {
      await Storage.set(
        `@lingua_wrong_words_v1_${String(user.username).toLowerCase()}`,
        nextList
      ).catch(() => {});
    }
  };

  const isSavedWord = (wordStr) => {
    const norm = String(wordStr || '').trim().toLowerCase();
    if (!norm) return false;
    return savedWords.some(
      (w) => String(typeof w === 'string' ? w : (w?.enWord || w?.learningWord || w?.word || '')).trim().toLowerCase() === norm
    );
  };

  const toggleFollow = (targetUsername) => {
    if (following.includes(targetUsername)) {
      setFollowing(following.filter(u => u !== targetUsername));
    } else {
      setFollowing([...following, targetUsername]);
    }
  };

  const deleteAccount = async () => {
    if (user?.username) {
      try {
        Api.setUserPresence(user.username, false).catch(() => {});
        await Api.deleteAccount(user.username);
      } catch (e) {
        console.warn('deleteAccount API error:', e);
      }
    }
    NotificationService.cancelStreakReminders().catch(() => {});
    await Storage.clearAll();
    setUser(null);
    knownWordsRef.current = 0;
    masteredWordsRef.current = [];
    masteredWordDetailsRef.current = {};
    dismissedLearnedWordsRef.current = [];
    setKnownWords(0);
    setMasteredWords([]);
    setMasteredWordDetails({});
    setDismissedLearnedWords([]);
    setFavorites([]);
    setSavedWords([]);
    setStreak(0);
    setStreakCompletedToday(false);
    streakCompletedTodayRef.current = false;
    streakDataRef.current = { count: 0, lastDate: null, todayActivities: [] };
    setFollowers([]);
    setFollowing([]);
    setStreakCelebration(null);
    return { success: true };
  };

  const updateProfilePic = async (newPicUrl) => {
    if (!user) return;
    const updatedUser = { ...user, profilePic: newPicUrl };
    if (user.username) {
      setCachedUserAvatar(user.username, newPicUrl);
      await Storage.set(`@avatar_${user.username.toLowerCase()}`, newPicUrl);
    }
    setUser(updatedUser);
    await Storage.set(Storage.KEYS.USER, updatedUser);
    try {
      await Api.updateProfilePic(user.username, newPicUrl);
    } catch (e) {
      console.warn('updateProfilePic error:', e);
    }
  };

  const updateBio = async (newBio) => {
    if (!user) return { success: false };
    const trimmed = String(newBio ?? '').trim();
    const updatedUser = { ...user, bio: trimmed };
    setUser((prev) => (prev ? { ...prev, bio: trimmed } : updatedUser));
    if (user.username) {
      await Storage.set(`@bio_${user.username.toLowerCase()}`, trimmed);
    }
    await Storage.set(Storage.KEYS.USER, updatedUser);
    try {
      await Api.updateBio(user.username, trimmed);
    } catch (e) {
      console.warn('updateBio error:', e);
    }
    return { success: true, bio: trimmed };
  };

  const updateEmail = async (newEmail) => {
    if (!user) return { success: false };
    const cleanEmail = String(newEmail ?? '').trim().toLowerCase();
    const res = await Api.updateEmail(user.username, cleanEmail);
    if (res?.success) {
      const updatedUser = {
        ...user,
        email: res.email || cleanEmail,
        emailVerified: Boolean(res.emailVerified),
      };
      setUser(updatedUser);
      await Storage.set(Storage.KEYS.USER, updatedUser);
    }
    return res;
  };

  const verifyProfileEmail = async (otpCode = '') => {
    if (!user?.username) return { success: false, verified: false };
    const res = await Api.verifyProfileEmail(user.username, otpCode);
    if (res?.success && res.verified) {
      const updatedUser = {
        ...user,
        email: res.email || user.email,
        emailVerified: true,
      };
      setUser(updatedUser);
      await Storage.set(Storage.KEYS.USER, updatedUser);
    }
    return res;
  };

  const dismissAdminWarning = async () => {
    if (!user?.username || !user?.adminWarning) return;
    const warnId = user.adminWarning.id || '';
    const updatedUser = {
      ...user,
      adminWarning: {
        ...user.adminWarning,
        acknowledged: true,
      },
    };
    setUser(updatedUser);
    await Storage.set(Storage.KEYS.USER, updatedUser).catch(() => {});
    await Api.acknowledgeAdminWarning(user.username, warnId);
  };

  const resendProfileEmailVerification = async () => {
    if (!user?.username) return { success: false };
    const res = await Api.resendProfileEmailVerification(user.username);
    if (res?.success && res.alreadyVerified) {
      const updatedUser = {
        ...user,
        email: res.email || user.email,
        emailVerified: true,
      };
      setUser(updatedUser);
      await Storage.set(Storage.KEYS.USER, updatedUser);
    }
    return res;
  };

  const isPro = Boolean(
    user?.isPro &&
      (!user?.proExpiresAt || new Date(user.proExpiresAt).getTime() > Date.now())
  );

  useEffect(() => {
    if (!user?.username) {
      clearListeningVoiceChoice();
      return;
    }
    loadListeningVoiceChoice(user.username, isPro).catch(() => {});
  }, [user?.username, isPro]);

  const [placementCefrState, setPlacementCefrState] = useState(null);
  const [perfAdjState, setPerfAdjState] = useState(0);
  const [recentSessionScores, setRecentSessionScores] = useState([]);

  useEffect(() => {
    if (!user?.username) {
      setPlacementCefrState(null);
      setPerfAdjState(0);
      setRecentSessionScores([]);
      return;
    }
    Storage.getPlacementTestState(user.username)
      .then((st) => setPlacementCefrState(st?.cefr || null))
      .catch(() => {});
    Storage.getAiTelemetry(user.username)
      .then((tel) => {
        setPerfAdjState(Number(tel?.performanceAdjustment || 0));
        const reports = Array.isArray(tel?.reports) ? tel.reports : [];
        const scores = reports
          .slice(-5)
          .map((r) => {
            const parts = [r?.fluencyScore, r?.grammarScore, r?.idiomScore, r?.toneScore]
              .map((n) => Number(n))
              .filter((n) => Number.isFinite(n) && n > 0);
            if (parts.length === 0) return Number(r?.overallScore || 0);
            return Math.round(parts.reduce((a, b) => a + b, 0) / parts.length);
          })
          .filter((s) => s > 0);
        setRecentSessionScores(scores);
      })
      .catch(() => {});
  }, [user?.username, knownWords, streak]);

  const baseCefrPair = computeUserCefrPair({
    knownWords,
    streak,
    performanceAdjustment: perfAdjState,
    placementCefr: placementCefrState,
  });

  const movingAvgCefr = computeMovingAverageCefr({
    sessionScores: recentSessionScores,
    baseCompositeScore:
      baseCefrPair.userCefr === 'C1'
        ? 88
        : baseCefrPair.userCefr === 'B2'
        ? 75
        : baseCefrPair.userCefr === 'B1'
        ? 60
        : baseCefrPair.userCefr === 'A2'
        ? 43
        : 26,
    placementCefr: placementCefrState,
    windowSize: 5,
  });

  const userCefr = movingAvgCefr.userCefr;
  const nextCefr = movingAvgCefr.nextCefr;
  const userCefrDisplay = movingAvgCefr.userCefrDisplay;
  const userCefrShortApprox = movingAvgCefr.userCefrShortApprox;

  const practiceTrialRemaining = isPro
    ? Infinity
    : Math.max(0, FREE_LIMITS.PRACTICE_TRIAL_TOTAL - practiceTrialUsed);

  const persistPracticeTrialUsed = async (nextUsedRaw) => {
    const safeUsed = Math.max(
      practiceTrialUsedRef.current,
      Math.min(FREE_LIMITS.PRACTICE_TRIAL_TOTAL, Math.floor(Number(nextUsedRaw) || 0))
    );
    practiceTrialUsedRef.current = safeUsed;
    setPracticeTrialUsed(safeUsed);
    if (user?.username) {
      await Storage.setPracticeTrialUsed(user.username, safeUsed).catch(() => {});
      Api.updatePrivacyPreferences(user.username, { practiceTrialUsed: safeUsed }).catch(() => {});
    }
    return safeUsed;
  };

  const syncPracticeTrialFromPayload = async (payload) => {
    if (!payload || payload.used === undefined) return practiceTrialUsedRef.current;
    return persistPracticeTrialUsed(payload.used);
  };

  const refreshPracticeTrialStatus = async () => {
    if (!user?.username || isPro) return null;
    try {
      const res = await fetchPracticeTrialStatusViaProxy();
      if (res && res.used !== undefined) {
        const synced = await persistPracticeTrialUsed(res.used);
        return { used: synced, limit: FREE_LIMITS.PRACTICE_TRIAL_TOTAL, remaining: Math.max(0, FREE_LIMITS.PRACTICE_TRIAL_TOTAL - synced) };
      }
    } catch (_) {}
    return null;
  };

  const consumePracticeTrial = async (serverPayload = null) => {
    if (isPro) return { allowed: true, used: 0, remaining: Infinity };
    const nextUsed =
      serverPayload && serverPayload.used !== undefined
        ? Number(serverPayload.used)
        : practiceTrialUsedRef.current + 1;
    const saved = await persistPracticeTrialUsed(nextUsed);
    return {
      allowed: saved <= FREE_LIMITS.PRACTICE_TRIAL_TOTAL,
      used: saved,
      remaining: Math.max(0, FREE_LIMITS.PRACTICE_TRIAL_TOTAL - saved),
    };
  };

  const mentorRemaining = practiceTrialRemaining;

  const freeTalkRemaining = practiceTrialRemaining;

  const consumeMentorQuota = async () => {
    return { allowed: true, remaining: Infinity };
  };

  const consumeFreeTalkQuota = async () => {
    return { allowed: true, remaining: Infinity };
  };

  const applyVerifiedSubscription = async (subData) => {
    if (!user || !subData) return { success: false };
    const isActive =
      Boolean(subData.isPro) &&
      (!subData.proExpiresAt || new Date(subData.proExpiresAt).getTime() > Date.now());
    const proPayload = {
      isPro: isActive,
      proPlan: subData.proPlan || null,
      proExpiresAt: subData.proExpiresAt || null,
      subscriptionStatus: subData.status || (isActive ? 'active' : 'none'),
      streakFreezesLeft: isActive ? FREE_LIMITS.PRO_STREAK_FREEZES : 0,
    };
    const updatedUser = { ...user, ...proPayload };
    setUser(updatedUser);
    await Storage.set(Storage.KEYS.USER, updatedUser);
    return { success: true, ...proPayload };
  };

  const refreshSubscriptionStatus = async () => {
    if (!user) return null;
    const subDoc = await Api.getSubscriptionStatus(user.firebaseUid || '');
    if (subDoc) {
      await applyVerifiedSubscription(subDoc);
      return subDoc;
    }
    return null;
  };

  // Client can NO LONGER write isPro to Firestore directly; only applies server-verified subscription payloads
  const activatePro = async (plan = 'yearly', verifiedSub = null) => {
    if (!user) return { success: false };
    if (!verifiedSub || !verifiedSub.isPro) {
      return {
        success: false,
        error: 'Abonelik yalnızca Google Play ve sunucu doğrulaması sonrası aktifleşir.',
      };
    }
    return applyVerifiedSubscription({
      ...verifiedSub,
      proPlan: verifiedSub.proPlan || plan,
    });
  };

  const cancelPro = async () => {
    if (!user) return { success: false };
    // Subscriptions are managed on Google Play and updated by RTDN webhook; refresh server state
    await refreshSubscriptionStatus();
    return { success: true };
  };

  const toggleWeeklyReport = async (enabled) => {
    if (!user) return { success: false };
    const nextVal = Boolean(enabled);
    const updatedUser = { ...user, weeklyReportEnabled: nextVal };
    setUser(updatedUser);
    await Storage.set(Storage.KEYS.USER, updatedUser);
    await Api.updateProStatus(user.username, { weeklyReportEnabled: nextVal });
    return { success: true, weeklyReportEnabled: nextVal };
  };

  const toggleCommunityVisibility = async (visible) => {
    if (!user) return { success: false };
    const nextVal = Boolean(visible);
    const updatedUser = { ...user, showInCommunity: nextVal };
    setUser(updatedUser);
    await Storage.set(Storage.KEYS.USER, updatedUser);
    await Api.updatePrivacyPreferences(user.username, { showInCommunity: nextVal });
    return { success: true, showInCommunity: nextVal };
  };

  const toggleAiConsent = async (enabled) => {
    const nextVal = Boolean(enabled);
    setAiConsentEnabled(nextVal);
    await Storage.set('@lingua_ai_consent_v1', nextVal);
    if (user?.username) {
      await Api.updatePrivacyPreferences(user.username, { aiConsentEnabled: nextVal }).catch(() => {});
    }
    return { success: true, aiConsentEnabled: nextVal };
  };

  const toggleNotifications = async (enabled) => {
    const nextVal = Boolean(enabled);
    setNotificationsEnabled(nextVal);
    await Storage.set('@lingua_notifications_enabled_v1', nextVal);
    try {
      await NotificationService.setEnabled?.(nextVal);
    } catch (_) {}
    return { success: true, notificationsEnabled: nextVal };
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isPro,
        userCefr,
        nextCefr,
        userCefrDisplay,
        userCefrShortApprox,
        cefrSampleCount: movingAvgCefr.sampleCount,
        updatePlacementCefr: (cefr) => {
          setPlacementCefrState(cefr || null);
          setPerfAdjState(0);
        },
        dailyQuota,
        FREE_LIMITS,
        mentorRemaining,
        freeTalkRemaining,
        knownWords,
        masteredWords,
        masteredWordDetails,
        dismissedLearnedWords,
        favorites,
        savedWords,
        wrongWords,
        wrongWordsCount: wrongWords.length,
        recordWrongWord,
        removeWrongWord,
        streak,
        streakCompletedToday,
        streakCelebration,
        dismissStreakCelebration,
        followers,
        following,
        unreadCount,
        setUnreadCount,
        notificationsEnabled,
        toggleNotifications,
        login,
        register,
        checkEmailVerification,
        resendVerificationEmail,
        logout,
        updateScore,
        markWordMastered,
        isWordMastered,
        dismissLearnedWord,
        recordStreakActivity,
        toggleFavorite,
        isFavorite,
        toggleSavedWord,
        isSavedWord,
        toggleFollow,
        deleteAccount,
        updateProfilePic,
        updateBio,
        updateEmail,
        verifyProfileEmail,
        resendProfileEmailVerification,
        dismissAdminWarning,
        consumeMentorQuota,
        consumeFreeTalkQuota,
        activatePro,
        cancelPro,
        applyVerifiedSubscription,
        refreshSubscriptionStatus,
        toggleWeeklyReport,
        toggleCommunityVisibility,
        aiConsentEnabled,
        toggleAiConsent,
        practiceTrialUsed,
        practiceTrialRemaining,
        practiceTrialLimit: FREE_LIMITS.PRACTICE_TRIAL_TOTAL,
        consumePracticeTrial,
        syncPracticeTrialFromPayload,
        refreshPracticeTrialStatus,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
export default AuthContext;

