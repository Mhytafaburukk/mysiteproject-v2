// src/services/storage.js - AsyncStorage Wrapper for Offline Persistence
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEYS = {
  USER: '@app_user',
  AUTH_USER: '@app_auth_username',
  TOKEN: '@app_token',
  FAVORITES: '@app_favorites',
  KNOWN_WORDS: '@app_known_words',
  LEARNING_LANG: '@app_learning_lang',
  NATIVE_LANG: '@app_native_lang',
  WORD_DIRECTION: '@app_word_direction',
  SERVER_URL: '@app_server_url',
  AI_API_KEY: '@app_ai_api_key',
  API_KEY: '@app_ai_api_key',
  AI_MODEL: '@app_ai_model',
  STREAK: '@app_streak',
  STREAK_DATA: '@app_streak_data',
  CHAT_CACHE: '@app_chat_cache',
  NOTIFICATIONS: '@app_notifications',
  PAGE_THEMES: '@app_page_themes',
  ONBOARDING_DONE: '@app_onboarding_done',
  MASTERED_WORDS: '@app_mastered_words',
  MASTERED_WORD_DETAILS: '@app_mastered_details',
  DISMISSED_LEARNED_WORDS: '@app_dismissed_learned',
};

export const Storage = {
  async get(key, defaultValue = null) {
    if (!key || typeof key !== 'string') return defaultValue;
    try {
      const val = await AsyncStorage.getItem(key);
      return val ? JSON.parse(val) : defaultValue;
    } catch (e) {
      console.warn(`Storage get error for ${key}:`, e);
      return defaultValue;
    }
  },

  async set(key, value) {
    if (!key || typeof key !== 'string') return false;
    try {
      const serialized = JSON.stringify(value !== undefined ? value : null);
      if (serialized === undefined) return false;
      await AsyncStorage.setItem(key, serialized);
      return true;
    } catch (e) {
      console.warn(`Storage set error for ${key}:`, e);
      return false;
    }
  },

  async remove(key) {
    if (!key || typeof key !== 'string') return false;
    try {
      await AsyncStorage.removeItem(key);
      return true;
    } catch (e) {
      return false;
    }
  },

  async clearAll() {
    try {
      await AsyncStorage.clear();
      return true;
    } catch (e) {
      return false;
    }
  },

  getGroqKeyStorageName(username) {
    const clean = String(username || '').trim().toLowerCase();
    return clean ? `@app_ai_api_key_${clean}` : null;
  },

  async getUserGroqApiKey(username) {
    let targetName = String(username || '').trim();
    if (!targetName) {
      const savedUser = await Storage.get(KEYS.USER, null);
      if (savedUser && typeof savedUser === 'object' && savedUser.username) {
        targetName = savedUser.username;
      }
    }
    const keyName = Storage.getGroqKeyStorageName(targetName);
    if (!keyName) return '';
    const val = await Storage.get(keyName, '');
    return typeof val === 'string' ? val.trim() : '';
  },

  async setUserGroqApiKey(username, apiKey) {
    let targetName = String(username || '').trim();
    if (!targetName) {
      const savedUser = await Storage.get(KEYS.USER, null);
      if (savedUser && typeof savedUser === 'object' && savedUser.username) {
        targetName = savedUser.username;
      }
    }
    const keyName = Storage.getGroqKeyStorageName(targetName);
    if (!keyName) return false;
    return Storage.set(keyName, String(apiKey || '').trim());
  },

  getDailyQuotaStorageName(username) {
    const clean = String(username || '').trim().toLowerCase();
    return clean ? `@app_quota_${clean}` : null;
  },

  async getDailyQuota(username) {
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const empty = { date: today, mentorMsgs: 0, freeTalkTurns: 0 };
    const keyName = Storage.getDailyQuotaStorageName(username);
    if (!keyName) return empty;
    const saved = await Storage.get(keyName, null);
    if (!saved || typeof saved !== 'object' || saved.date !== today) {
      await Storage.set(keyName, empty);
      return empty;
    }
    return {
      date: today,
      mentorMsgs: Number(saved.mentorMsgs || 0),
      freeTalkTurns: Number(saved.freeTalkTurns || 0),
    };
  },

  async incrementDailyQuota(username, field) {
    const current = await Storage.getDailyQuota(username);
    const updated = {
      ...current,
      [field]: Number(current[field] || 0) + 1,
    };
    const keyName = Storage.getDailyQuotaStorageName(username);
    if (keyName) {
      await Storage.set(keyName, updated);
    }
    return updated;
  },

  getPracticeTrialStorageName(username) {
    const clean = String(username || '').trim().toLowerCase();
    return clean ? `@app_practice_trial_v1_${clean}` : '@app_practice_trial_v1';
  },

  async getPracticeTrialUsed(username) {
    const keyName = Storage.getPracticeTrialStorageName(username);
    const saved = await Storage.get(keyName, null);
    if (saved && typeof saved === 'object' && Number.isFinite(Number(saved.used))) {
      return Math.max(0, Math.min(4, Math.floor(Number(saved.used))));
    }
    if (Number.isFinite(Number(saved))) {
      return Math.max(0, Math.min(4, Math.floor(Number(saved))));
    }
    return 0;
  },

  async setPracticeTrialUsed(username, used) {
    const safeUsed = Math.max(0, Math.min(4, Math.floor(Number(used) || 0)));
    const keyName = Storage.getPracticeTrialStorageName(username);
    await Storage.set(keyName, { used: safeUsed, limit: 4, updatedAt: Date.now() });
    return safeUsed;
  },

  getMasteredWordsStorageName(username) {
    const clean = String(username || '').trim().toLowerCase();
    return clean ? `@app_mastered_words_${clean}` : KEYS.MASTERED_WORDS;
  },

  async getMasteredWords(username) {
    const keyName = Storage.getMasteredWordsStorageName(username);
    const saved = await Storage.get(keyName, []);
    if (!Array.isArray(saved)) return [];
    const seen = new Set();
    const normalized = [];
    for (const item of saved) {
      const w = String(item || '').trim().toLowerCase();
      if (w && !seen.has(w)) {
        seen.add(w);
        normalized.push(w);
      }
    }
    return normalized;
  },

  async setMasteredWords(username, wordsList = []) {
    const keyName = Storage.getMasteredWordsStorageName(username);
    const seen = new Set();
    const normalized = [];
    if (Array.isArray(wordsList)) {
      for (const item of wordsList) {
        const w = String(item || '').trim().toLowerCase();
        if (w && !seen.has(w)) {
          seen.add(w);
          normalized.push(w);
        }
      }
    }
    await Storage.set(keyName, normalized);
    return normalized;
  },

  getMasteredWordDetailsStorageName(username) {
    const clean = String(username || '').trim().toLowerCase();
    return clean ? `@app_mastered_details_${clean}` : KEYS.MASTERED_WORD_DETAILS;
  },

  async getMasteredWordDetails(username) {
    const keyName = Storage.getMasteredWordDetailsStorageName(username);
    const saved = await Storage.get(keyName, {});
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  },

  async setMasteredWordDetails(username, detailsMap = {}) {
    const keyName = Storage.getMasteredWordDetailsStorageName(username);
    const cleanMap =
      detailsMap && typeof detailsMap === 'object' && !Array.isArray(detailsMap) ? detailsMap : {};
    await Storage.set(keyName, cleanMap);
    return cleanMap;
  },

  getDismissedLearnedWordsStorageName(username) {
    const clean = String(username || '').trim().toLowerCase();
    return clean ? `@app_dismissed_learned_${clean}` : KEYS.DISMISSED_LEARNED_WORDS;
  },

  async getDismissedLearnedWords(username) {
    const keyName = Storage.getDismissedLearnedWordsStorageName(username);
    const saved = await Storage.get(keyName, []);
    if (!Array.isArray(saved)) return [];
    const seen = new Set();
    const res = [];
    for (const item of saved) {
      const w = String(item || '').trim().toLowerCase();
      if (w && !seen.has(w)) {
        seen.add(w);
        res.push(w);
      }
    }
    return res;
  },

  async setDismissedLearnedWords(username, list = []) {
    const keyName = Storage.getDismissedLearnedWordsStorageName(username);
    const seen = new Set();
    const normalized = [];
    if (Array.isArray(list)) {
      for (const item of list) {
        const w = String(item || '').trim().toLowerCase();
        if (w && !seen.has(w)) {
          seen.add(w);
          normalized.push(w);
        }
      }
    }
    await Storage.set(keyName, normalized);
    return normalized;
  },

  getStreakStorageName(username) {
    const clean = String(username || '').trim().toLowerCase();
    return clean ? `@app_streak_data_${clean}` : null;
  },

  async getUserStreakData(username) {
    const keyName = Storage.getStreakStorageName(username);
    if (!keyName) return null;
    const saved = await Storage.get(keyName, null);
    return saved && typeof saved === 'object' ? saved : null;
  },

  async setUserStreakData(username, streakData) {
    const keyName = Storage.getStreakStorageName(username);
    if (!keyName) return false;
    return Storage.set(keyName, streakData || { count: 0, lastDate: null, todayActivities: [] });
  },

  getAiTelemetryStorageName(username) {
    const clean = String(username || '').trim().toLowerCase();
    return clean ? `@app_ai_telemetry_${clean}` : '@app_ai_telemetry_default';
  },

  getPlacementStorageName(username) {
    const clean = String(username || '').trim().toLowerCase();
    return clean ? `@app_placement_test_${clean}` : '@app_placement_test_default';
  },

  async getPlacementTestState(username) {
    const keyName = Storage.getPlacementStorageName(username);
    const saved = await Storage.get(keyName, null);
    return saved && typeof saved === 'object' ? saved : { completed: false };
  },

  async setPlacementTestState(username, stateObj = {}) {
    const keyName = Storage.getPlacementStorageName(username);
    const payload = {
      completed: true,
      completedAt: new Date().toISOString(),
      ...stateObj,
    };
    await Storage.set(keyName, payload);
    // Reset stale negative/positive performanceAdjustment so the newly measured placement CEFR anchors Progress immediately
    const telKey = Storage.getAiTelemetryStorageName(username);
    const curTel = await Storage.get(telKey, null);
    if (curTel && typeof curTel === 'object') {
      await Storage.set(telKey, {
        ...curTel,
        performanceAdjustment: 0,
        lastPerformanceDelta: 0,
      });
    }
    return payload;
  },

  async getAiTelemetry(username) {
    const keyName = Storage.getAiTelemetryStorageName(username);
    const saved = await Storage.get(keyName, null);
    if (saved && typeof saved === 'object') {
      return {
        scenarioMistakes: Array.isArray(saved.scenarioMistakes) ? saved.scenarioMistakes : [],
        userSentences: Array.isArray(saved.userSentences) ? saved.userSentences : [],
        quizMistakes: Array.isArray(saved.quizMistakes) ? saved.quizMistakes : [],
        gapFillMistakes: Array.isArray(saved.gapFillMistakes) ? saved.gapFillMistakes : [],
        completedScenarios: Array.isArray(saved.completedScenarios) ? saved.completedScenarios : [],
        reportArchive: Array.isArray(saved.reportArchive) ? saved.reportArchive : [],
        scoreHistory: Array.isArray(saved.scoreHistory) ? saved.scoreHistory : [],
        mentorMessagesCount: Number(saved.mentorMessagesCount || 0),
        performanceAdjustment: Number(saved.performanceAdjustment || 0),
        lastPerformanceDelta: Number(saved.lastPerformanceDelta || 0),
        dailyActivityMap: saved.dailyActivityMap && typeof saved.dailyActivityMap === 'object' ? saved.dailyActivityMap : {},
      };
    }
    return {
      scenarioMistakes: [],
      userSentences: [],
      quizMistakes: [],
      gapFillMistakes: [],
      completedScenarios: [],
      reportArchive: [],
      scoreHistory: [],
      mentorMessagesCount: 0,
      performanceAdjustment: 0,
      lastPerformanceDelta: 0,
      dailyActivityMap: {},
    };
  },

  async recordAiTelemetry(username, patch = {}) {
    const keyName = Storage.getAiTelemetryStorageName(username);
    const cur = await Storage.getAiTelemetry(username);

    let nextScenarioMistakes = patch.scenarioMistake
      ? [patch.scenarioMistake, ...cur.scenarioMistakes].slice(0, 40)
      : cur.scenarioMistakes;

    if (Array.isArray(patch.examMistakes) && patch.examMistakes.length > 0) {
      nextScenarioMistakes = [...patch.examMistakes, ...nextScenarioMistakes].slice(0, 40);
    }

    const nextUserSentences =
      patch.userSentence && String(patch.userSentence).trim().length > 6
        ? [
            {
              text: String(patch.userSentence).trim(),
              source: patch.source || 'Scenario',
              at: new Date().toISOString(),
            },
            ...cur.userSentences.filter((s) => s?.text !== String(patch.userSentence).trim()),
          ].slice(0, 25)
        : cur.userSentences;

    const nextQuizMistakes = patch.quizMistake
      ? [
          patch.quizMistake,
          ...cur.quizMistakes.filter((q) => q?.word !== patch.quizMistake?.word),
        ].slice(0, 25)
      : cur.quizMistakes;

    const nextGapMistakes = patch.gapFillMistake
      ? [
          patch.gapFillMistake,
          ...cur.gapFillMistakes.filter((g) => g?.word !== patch.gapFillMistake?.word),
        ].slice(0, 25)
      : cur.gapFillMistakes;

    const nextCompletedScenarios = patch.completedScenarioTitle
      ? Array.from(new Set([patch.completedScenarioTitle, ...cur.completedScenarios])).slice(0, 15)
      : cur.completedScenarios;

    const nextReportArchive = patch.reportEntry
      ? [
          patch.reportEntry,
          ...(cur.reportArchive || []).filter((r) => r?.id !== patch.reportEntry?.id),
        ].slice(0, 200)
      : cur.reportArchive || [];

    // Balanced AI Performance Adjustment: steady positive growth when practicing, gentle small deduction on errors
    let deltaChange = 0;
    if (typeof patch.performanceDelta === 'number') {
      deltaChange += patch.performanceDelta;
    } else {
      if (patch.userSentence && !patch.incrementMentorCount) deltaChange += 0.6;
      if (patch.incrementMentorCount) deltaChange += 0.8;
      if (patch.quizMistake || patch.gapFillMistake) deltaChange -= 0.4;
      if (patch.scenarioMistake) deltaChange -= 0.25;
    }

    const prevAdjustment = Number(cur.performanceAdjustment || 0);
    const nextAdjustment = Math.round(
      Math.max(-45, Math.min(60, prevAdjustment + deltaChange)) * 10
    ) / 10;
    const nextLastDelta =
      deltaChange !== 0 ? deltaChange : Number(cur.lastPerformanceDelta || 0);

    const autoReason =
      patch.scoreReason ||
      (patch.quizMistake
        ? `Quiz mistake (${patch.quizMistake.word})`
        : patch.gapFillMistake
        ? `Gap-fill mistake (${patch.gapFillMistake.word})`
        : patch.scenarioMistake
        ? `Speaking/grammar correction`
        : patch.incrementMentorCount
        ? `AI Mentor active chat practice`
        : deltaChange > 0
        ? `Session completed successfully`
        : deltaChange < 0
        ? `Performance drop`
        : '');

    const nextScoreHistory =
      deltaChange !== 0 && autoReason
        ? [
            {
              id: `sc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              delta: deltaChange,
              reason: autoReason,
              source: patch.source || patch.reportEntry?.scenarioTitle || 'Practice',
              prevAdjustment,
              nextAdjustment,
              at: new Date().toISOString(),
            },
            ...(cur.scoreHistory || []),
          ].slice(0, 40)
        : cur.scoreHistory || [];

    const nowD = new Date();
    const todayLocalKey = `${nowD.getFullYear()}-${String(nowD.getMonth() + 1).padStart(2, '0')}-${String(nowD.getDate()).padStart(2, '0')}`;
    const prevMap = cur.dailyActivityMap && typeof cur.dailyActivityMap === 'object' ? cur.dailyActivityMap : {};
    const prevTodayCats = Array.isArray(prevMap[todayLocalKey]) ? prevMap[todayLocalKey] : [];
    const repType = patch.reportEntry?.activityType;
    const isImpAct =
      patch.activityCategory === 'improvement' ||
      Boolean(patch.quizMistake || patch.gapFillMistake) ||
      ['quiz', 'gapfill', 'match', 'sentence', 'mix'].includes(repType);
    const isPracAct =
      patch.activityCategory === 'practice' ||
      Boolean(patch.scenarioMistake || patch.incrementMentorCount) ||
      ['scenario', 'freetalk', 'mentor'].includes(repType);
    const nextTodayCats = Array.from(
      new Set([
        ...prevTodayCats,
        ...(isImpAct ? ['improvement'] : []),
        ...(isPracAct ? ['practice'] : []),
      ])
    );
    const nextDailyActivityMap =
      nextTodayCats.length > 0
        ? { ...prevMap, [todayLocalKey]: nextTodayCats }
        : prevMap;

    const updated = {
      scenarioMistakes: nextScenarioMistakes,
      userSentences: nextUserSentences,
      quizMistakes: nextQuizMistakes,
      gapFillMistakes: nextGapMistakes,
      completedScenarios: nextCompletedScenarios,
      reportArchive: nextReportArchive,
      scoreHistory: nextScoreHistory,
      mentorMessagesCount:
        cur.mentorMessagesCount + (patch.incrementMentorCount ? 1 : 0),
      performanceAdjustment: nextAdjustment,
      lastPerformanceDelta: nextLastDelta,
      dailyActivityMap: nextDailyActivityMap,
    };

    await Storage.set(keyName, updated);
    return updated;
  },

  getCustomScenariosStorageName(username) {
    const clean = String(username || '').trim().toLowerCase();
    return clean ? `@app_custom_scenarios_${clean}` : '@app_custom_scenarios_default';
  },

  async getUserCustomScenarios(username) {
    const keyName = Storage.getCustomScenariosStorageName(username);
    const saved = await Storage.get(keyName, []);
    return Array.isArray(saved) ? saved : [];
  },

  async saveUserCustomScenario(username, scenarioObj) {
    if (!scenarioObj || !scenarioObj.id) return [];
    const keyName = Storage.getCustomScenariosStorageName(username);
    const current = await Storage.getUserCustomScenarios(username);
    const filtered = current.filter((s) => s?.id !== scenarioObj.id);
    const next = [scenarioObj, ...filtered].slice(0, 30);
    await Storage.set(keyName, next);
    return next;
  },

  async deleteUserCustomScenario(username, scenarioId) {
    const keyName = Storage.getCustomScenariosStorageName(username);
    const current = await Storage.getUserCustomScenarios(username);
    const next = current.filter((s) => s?.id !== scenarioId);
    await Storage.set(keyName, next);
    return next;
  },

  KEYS,
};

export default Storage;
