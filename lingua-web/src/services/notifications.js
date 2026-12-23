// src/services/notifications.js - Daily Streak Local Reminder Notifications
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import Storage from './storage';

const REMINDER_COPY = {
  tr: {
    title: 'Lingua - Günlük Seri',
    body: 'Bugünkü serini tamamlamayı unutma! Bir alıştırma yaparak serini koru.',
    bodyWithStreak: 'Bugünkü serini tamamlamayı unutma! {streak} günlük serini korumak için bir alıştırma yap.',
  },
  en: {
    title: 'Lingua - Daily Streak',
    body: "Don't forget to complete today's streak! Do one quick exercise to keep it going.",
    bodyWithStreak: "Don't forget today's streak! Complete one exercise to protect your {streak}-day streak.",
  },
  de: {
    title: 'Lingua - Tageserie',
    body: 'Vergiss deine heutige Serie nicht! Mach eine kurze Übung, um deinen Lernstrang zu halten.',
    bodyWithStreak: 'Vergiss deine heutige Serie nicht! Schließe eine Übung ab, um {streak} Tage zu halten.',
  },
  es: {
    title: 'Lingua - Racha Diaria',
    body: '¡No olvides completar tu racha de hoy! Haz un ejercicio rápido para mantenerla.',
    bodyWithStreak: '¡No olvides tu racha de hoy! Haz un ejercicio para conservar tu racha de {streak} días.',
  },
  fr: {
    title: 'Lingua - Série Quotidienne',
    body: "N'oublie pas de compléter ta série du jour ! Fais un exercice pour la garder.",
    bodyWithStreak: "N'oublie pas ta série du jour ! Fais un exercice pour garder ta série de {streak} jours.",
  },
  it: {
    title: 'Lingua - Serie Giornaliera',
    body: 'Non dimenticare la tua serie di oggi! Completa un esercizio per mantenerla.',
    bodyWithStreak: 'Non dimenticare la tua serie di oggi! Completa un esercizio per tenere {streak} giorni.',
  },
  ru: {
    title: 'Lingua - Ежедневная серия',
    body: 'Не забудьте завершить сегодняшнюю серию! Выполните одно упражнение.',
    bodyWithStreak: 'Не забудьте о серии! Выполните одно упражнение, чтобы сохранить серию ({streak} дн.).',
  },
};

const CHANNEL_ID = 'streak-reminders';
const DM_CHANNEL_ID = 'lingua-direct-messages-v2';
const NUDGE_DATE_KEY = '@streak_nudge_date';
const E2EE_SALT = 'vocabapp_e2ee_v1_secure_salt_2026';

let CryptoJS = null;
export function decryptNotificationText(cipherText, pairId = '', sender = '', receiver = '') {
  if (!cipherText || typeof cipherText !== 'string') return '';
  const trimmed = cipherText.trim();
  if (!trimmed.startsWith('U2Fsd') && !trimmed.includes('==')) return trimmed;
  try {
    if (!CryptoJS) CryptoJS = require('crypto-js');
    if (!CryptoJS) return trimmed;

    const candidatePairs = [];
    if (pairId) {
      candidatePairs.push(pairId);
      candidatePairs.push(pairId.toLowerCase());
    }
    if (sender && receiver) {
      candidatePairs.push([sender.trim(), receiver.trim()].sort().join('___'));
      candidatePairs.push(
        [sender.trim().toLowerCase(), receiver.trim().toLowerCase()].sort().join('___')
      );
    }

    for (const pid of candidatePairs) {
      try {
        const key = CryptoJS.SHA256(`${pid}:${E2EE_SALT}`).toString();
        const bytes = CryptoJS.AES.decrypt(trimmed, key);
        const decoded = bytes.toString(CryptoJS.enc.Utf8);
        if (decoded && decoded.trim()) return decoded;
      } catch (_) {}
    }
    return trimmed;
  } catch (_) {
    return trimmed;
  }
}

let _activeScreen = 'Dashboard';
let _activeChatPartner = null;

export function setActiveChatNavigationState(screenName, partnerName = null) {
  _activeScreen = String(screenName || 'Dashboard');
  _activeChatPartner = partnerName ? String(partnerName) : null;
}

try {
  Notifications.setNotificationHandler({
    handleNotification: async () => {
      const inChatScreen =
        _activeScreen === 'DirectMessage' ||
        _activeScreen === 'Sohbetler' ||
        _activeScreen === 'Chat';
      if (inChatScreen) {
        return {
          shouldShowAlert: false,
          shouldShowBanner: false,
          shouldShowList: false,
          shouldPlaySound: false,
          shouldSetBadge: false,
        };
      }
      return {
        shouldShowAlert: true,
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
      };
    },
  });
} catch (_) {}

function getTodayDateKey() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

async function ensureChannelAndPermission() {
  if (Platform.OS === 'android') {
    try {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'General Notifications',
        importance: Notifications.AndroidImportance.MAX,
        sound: 'default',
        vibrationPattern: [0, 250, 150, 250],
      });
    } catch (_) {}
    try {
      await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: 'Günlük Seri Hatırlatmaları',
        importance: Notifications.AndroidImportance.HIGH,
        sound: 'default',
        vibrationPattern: [0, 250, 150, 250],
      });
    } catch (_) {}
    try {
      await Notifications.setNotificationChannelAsync(DM_CHANNEL_ID, {
        name: 'Direct Messages',
        importance: Notifications.AndroidImportance.MAX,
        sound: 'default',
        vibrationPattern: [0, 300, 120, 300],
      });
    } catch (_) {}
  }

  try {
    const existing = await Notifications.getPermissionsAsync();
    if (existing?.granted || existing?.status === 'granted') return true;
    const requested = await Notifications.requestPermissionsAsync();
    if (requested?.granted || requested?.status === 'granted') return true;
  } catch (_) {}
  return true;
}

async function getLocalizedReminder(streakCount = 0) {
  const nativeLang = (await Storage.get(Storage.KEYS.NATIVE_LANG, 'tr')) || 'tr';
  const pack = REMINDER_COPY[nativeLang] || REMINDER_COPY.tr;
  const count = Number(streakCount) || 0;
  const body =
    count > 0
      ? pack.bodyWithStreak.replace('{streak}', String(count))
      : pack.body;
  return { title: pack.title, body };
}

export const NotificationService = {
  async isEnabled() {
    try {
      const stored = await Storage.get('@lingua_notifications_enabled_v1', true);
      return stored !== false;
    } catch (_) {
      return true;
    }
  },

  async setEnabled(enabled) {
    const nextVal = Boolean(enabled);
    await Storage.set('@lingua_notifications_enabled_v1', nextVal).catch(() => {});
    if (!nextVal) {
      await this.cancelStreakReminders();
      await Notifications.dismissAllNotificationsAsync().catch(() => {});
    }
    return nextVal;
  },

  async syncStreakReminders({ completedToday = false, streakCount = 0 } = {}) {
    try {
      if (!(await this.isEnabled())) {
        await this.cancelStreakReminders();
        return;
      }
      const granted = await ensureChannelAndPermission();
      if (!granted) return;

      const todayKey = getTodayDateKey();

      // Always clean up legacy multi-day & background nudge notifications so they never spam
      for (let d = 0; d <= 7; d++) {
        await Notifications.cancelScheduledNotificationAsync(`streak_day_${d}`).catch(() => {});
      }
      await Notifications.cancelScheduledNotificationAsync('streak_bg_nudge').catch(() => {});

      if (completedToday) {
        await Notifications.cancelScheduledNotificationAsync('streak_daily_once').catch(() => {});
        await Storage.set('@streak_daily_scheduled_date', todayKey);
        return;
      }

      // Only schedule AT MOST ONCE per calendar day
      const lastScheduledDay = await Storage.get('@streak_daily_scheduled_date', null);
      if (lastScheduledDay === todayKey) {
        return;
      }

      await Storage.set('@streak_daily_scheduled_date', todayKey);
      await Notifications.cancelScheduledNotificationAsync('streak_daily_once').catch(() => {});

      const { title, body } = await getLocalizedReminder(streakCount);
      const now = new Date();
      let target = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
        20,
        0,
        0,
        0
      );
      // If it's already past 19:30 today, schedule for tomorrow at 20:00 (never fire immediately!)
      if (target.getTime() <= Date.now() + 30 * 60 * 1000) {
        target = new Date(
          now.getFullYear(),
          now.getMonth(),
          now.getDate() + 1,
          20,
          0,
          0,
          0
        );
      }

      const delaySeconds = Math.max(
        3600,
        Math.round((target.getTime() - Date.now()) / 1000)
      );

      await Notifications.scheduleNotificationAsync({
        identifier: 'streak_daily_once',
        content: {
          title,
          body,
          sound: 'default',
          ...(Platform.OS === 'android' ? { channelId: CHANNEL_ID } : {}),
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes?.TIME_INTERVAL || 'timeInterval',
          seconds: delaySeconds,
          repeats: false,
        },
      });
    } catch (err) {
      console.warn('Notification sync skipped:', err?.message || err);
    }
  },

  async scheduleBackgroundNudgeIfNeeded() {
    // Disabled per user request: 1 daily streak reminder is sufficient
    return;
  },

  async cancelStreakReminders() {
    try {
      await Notifications.cancelScheduledNotificationAsync('streak_daily_once').catch(() => {});
      await Notifications.cancelScheduledNotificationAsync('streak_bg_nudge').catch(() => {});
      for (let d = 0; d <= 7; d++) {
        await Notifications.cancelScheduledNotificationAsync(`streak_day_${d}`).catch(() => {});
      }
    } catch (_) {}
  },

  async registerDevicePushToken() {
    // Safe no-op on standalone Android builds without google-services.json
    // (Prevents native FirebaseMessaging IllegalStateException crash)
    return '';
  },

  async triggerIncomingMessageNotification({
    senderName = 'Language Partner',
    receiverName = '',
    messages = [],
    pairId = '',
  } = {}) {
    try {
      if (!(await this.isEnabled())) return;
      await ensureChannelAndPermission();

      const decodedLines = (Array.isArray(messages) ? messages : [])
        .map((m) => {
          if (typeof m === 'string') {
            return decryptNotificationText(m, pairId, senderName, receiverName).trim();
          }
          if (m?.messageType === 'image') return '📷 Photo';
          if (m?.messageType === 'audio') return '🎤 Voice message';
          const rawText = String(m?.content || m?.text || '').trim();
          return decryptNotificationText(
            rawText,
            m?.pairId || pairId,
            m?.sender || senderName,
            m?.receiver || receiverName
          ).trim();
        })
        .filter(Boolean);

      const totalCount = decodedLines.length || 1;
      const lastFour = decodedLines.slice(-4);
      const bodyText =
        lastFour.length > 0
          ? lastFour.join('\n')
          : `New message from @${senderName}`;

      const headerTitle =
        totalCount === 1
          ? `@${senderName} (+1 new message)`
          : totalCount <= 4
          ? `@${senderName} (+${totalCount} new messages)`
          : `@${senderName} (4+ new messages)`;

      const baseTag = `dm_${senderName.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
      await Notifications.dismissNotificationAsync(baseTag).catch(() => {});

      await Notifications.scheduleNotificationAsync({
        identifier: `${baseTag}_${Date.now()}`,
        content: {
          title: headerTitle,
          body: bodyText,
          sound: 'default',
          data: { sender: senderName, pairId },
          ...(Platform.OS === 'android' ? { channelId: DM_CHANNEL_ID } : {}),
        },
        trigger: Platform.OS === 'android' ? { channelId: DM_CHANNEL_ID } : null,
      });
    } catch (e) {
      try {
        await Notifications.scheduleNotificationAsync({
          content: {
            title: `@${senderName}`,
            body:
              Array.isArray(messages) && messages.length > 0
                ? messages
                    .slice(-4)
                    .map((m) =>
                      decryptNotificationText(
                        typeof m === 'string' ? m : m?.content || '',
                        m?.pairId || pairId,
                        senderName,
                        receiverName
                      )
                    )
                    .filter(Boolean)
                    .join('\n') || `New message from @${senderName}`
                : `New message from @${senderName}`,
            sound: 'default',
          },
          trigger: null,
        });
      } catch (_) {}
    }
  },

  /**
   * FSRS Günlük Tekrar hatırlatması: "Bugün X kartın var" (her sabah 10:00 ve ertesi gün tetikleyici).
   */
  async syncDailyReviewReminder(dueCount = 0) {
    try {
      await Notifications.cancelScheduledNotificationAsync('fsrs_daily_review_reminder').catch(() => {});
      const count = Math.max(0, Number(dueCount || 0));
      if (count <= 0) return;

      const granted = await ensureChannelAndPermission();
      if (!granted) return;

      const now = new Date();
      const nextTrigger = new Date(now);
      nextTrigger.setHours(10, 0, 0, 0);
      if (nextTrigger.getTime() <= now.getTime() + 60_000) {
        nextTrigger.setDate(nextTrigger.getDate() + 1);
      }

      await Notifications.scheduleNotificationAsync({
        identifier: 'fsrs_daily_review_reminder',
        content: {
          title: 'Lingua — Günlük Tekrar',
          body: `Bugün ${count} kartın var! 2 dakikalık tekrar ile hafızanı güçlendir.`,
          sound: 'default',
          data: { type: 'daily_review', dueCount: count },
          ...(Platform.OS === 'android' ? { channelId: CHANNEL_ID } : {}),
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes?.DATE || 'date',
          date: nextTrigger,
          ...(Platform.OS === 'android' ? { channelId: CHANNEL_ID } : {}),
        },
      });
    } catch (_) {}
  },

  /**
   * İlk 3 gün aktivasyon akışı için ertesi gün tekrar hatırlatması planlar.
   */
  async scheduleNextDayReviewReminder(cardCount = 3) {
    try {
      const granted = await ensureChannelAndPermission();
      if (!granted) return;
      const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
      await Notifications.cancelScheduledNotificationAsync('activation_d1_review').catch(() => {});
      await Notifications.scheduleNotificationAsync({
        identifier: 'activation_d1_review',
        content: {
          title: 'Lingua — İlk Tekrar Zamanı!',
          body: `Bugün ${Math.max(1, Number(cardCount || 1))} kartın var. Dün öğrendiklerini pekiştirmeye hazır mısın?`,
          sound: 'default',
          data: { type: 'daily_review', activationDay: 2 },
          ...(Platform.OS === 'android' ? { channelId: CHANNEL_ID } : {}),
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes?.DATE || 'date',
          date: tomorrow,
          ...(Platform.OS === 'android' ? { channelId: CHANNEL_ID } : {}),
        },
      });
    } catch (_) {}
  },
};

export default NotificationService;
