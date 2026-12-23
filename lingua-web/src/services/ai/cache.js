// src/services/ai/cache.js - Persistent AI Cache (Word Examples, Translations, Lookups & TTS Disk Cache)
import Storage from '../storage';
import * as FileSystem from 'expo-file-system/legacy';

const CACHE_PREFIX = '@ai_cache_v1_';
const DEFAULT_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const MAX_MEMORY_ENTRIES = 300;
const TTS_CACHE_DIR = `${FileSystem.cacheDirectory || FileSystem.documentDirectory || ''}lingua_tts_cache/`;

const memoryCache = new Map();

function fastHash(str) {
  const s = String(str || '');
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/**
 * Builds a deterministic cache key: namespace + normalized word/text + language + CEFR level.
 */
export function buildAiCacheKey(namespace, { word = '', text = '', lang = 'tr', level = 'any', voice = '' } = {}) {
  const cleanNs = String(namespace || 'generic').toLowerCase().trim();
  const cleanLang = String(lang || 'tr').toLowerCase().trim();
  const cleanLevel = String(level || 'any').toLowerCase().trim();
  const rawContent = String(word || text || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const keyPart = rawContent.length <= 42 && /^[a-z0-9\s'-]+$/i.test(rawContent)
    ? rawContent.replace(/[^a-z0-9]+/g, '_')
    : fastHash(rawContent);
  const voicePart = voice ? `_${String(voice).toLowerCase().replace(/[^a-z0-9]+/g, '')}` : '';
  return `${CACHE_PREFIX}${cleanNs}:${keyPart}:${cleanLang}:${cleanLevel}${voicePart}`;
}

function setMemoryEntry(key, value, expiresAt) {
  if (memoryCache.size >= MAX_MEMORY_ENTRIES) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey) memoryCache.delete(oldestKey);
  }
  memoryCache.set(key, { value, expiresAt });
}

export const AICache = {
  buildKey: buildAiCacheKey,

  async get(key) {
    const now = Date.now();
    const mem = memoryCache.get(key);
    if (mem) {
      if (mem.expiresAt > now) return mem.value;
      memoryCache.delete(key);
    }

    try {
      const stored = await Storage.get(key, null);
      if (stored && typeof stored === 'object' && stored.expiresAt > now) {
        setMemoryEntry(key, stored.value, stored.expiresAt);
        return stored.value;
      }
      if (stored && stored.expiresAt <= now) {
        Storage.remove(key).catch(() => {});
      }
    } catch (_) {}
    return null;
  },

  async set(key, value, ttlMs = DEFAULT_TTL_MS) {
    if (value === undefined || value === null) return;
    const expiresAt = Date.now() + ttlMs;
    setMemoryEntry(key, value, expiresAt);
    try {
      await Storage.set(key, { value, expiresAt });
    } catch (_) {}
  },

  async getCachedTtsUri({ text, lang = 'en', voice = 'autumn' }) {
    if (!TTS_CACHE_DIR || !text) return null;
    try {
      const id = fastHash(`${String(text).trim().toLowerCase()}|${lang}|${voice}`);
      const uri = `${TTS_CACHE_DIR}tts_${id}.wav`;
      const info = await FileSystem.getInfoAsync(uri);
      if (info?.exists && Number(info?.size || 0) > 100) {
        return uri;
      }
    } catch (_) {}
    return null;
  },

  async saveTtsAudio({ text, lang = 'en', voice = 'autumn', base64 }) {
    if (!TTS_CACHE_DIR || !text || !base64) return null;
    try {
      await FileSystem.makeDirectoryAsync(TTS_CACHE_DIR, { intermediates: true }).catch(() => {});
      const id = fastHash(`${String(text).trim().toLowerCase()}|${lang}|${voice}`);
      const uri = `${TTS_CACHE_DIR}tts_${id}.wav`;
      await FileSystem.writeAsStringAsync(uri, base64, {
        encoding: FileSystem.EncodingType?.Base64 || 'base64',
      });
      return uri;
    } catch (_) {
      return null;
    }
  },

  clearMemory() {
    memoryCache.clear();
  },
};

export default AICache;
