// AsyncStorage on localStorage. Values that would exhaust its ~5 MB quota (chat media)
// go to IndexedDB. The stored login password never touches disk.
import { idb } from '../lib/idb';

const LARGE = 64 * 1024;
const MEMORY_ONLY = new Set(['@lingua_fb_cred_v1']);
const PREFIX = 'lingua:'; // the older site shares this origin's localStorage
const memory = new Map();
const queues = new Map();

// Serialises operations per key so a large write cannot overtake a later small one.
function enqueue(key, job) {
  const next = (queues.get(key) || Promise.resolve()).catch(() => {}).then(job);
  queues.set(key, next);
  const clear = () => { if (queues.get(key) === next) queues.delete(key); };
  next.then(clear, clear);
  return next;
}

const dropLarge = (key) => idb('kv', 'readwrite', (s) => s.delete(key)).catch(() => {});

async function read(key) {
  if (MEMORY_ONLY.has(key)) return memory.get(key) ?? null;
  const small = localStorage.getItem(PREFIX + key);
  if (small !== null) return small;
  return (await idb('kv', 'readonly', (s) => s.get(key)).catch(() => null)) ?? null;
}

async function write(key, value) {
  const text = String(value);
  if (MEMORY_ONLY.has(key)) {
    memory.set(key, text);
    return;
  }
  if (text.length <= LARGE) {
    try {
      localStorage.setItem(PREFIX + key, text);
      await dropLarge(key);
      return;
    } catch (_) { /* quota: fall through to IndexedDB */ }
  }
  await idb('kv', 'readwrite', (s) => s.put(text, key));
  localStorage.removeItem(PREFIX + key);
}

async function drop(key) {
  memory.delete(key);
  localStorage.removeItem(PREFIX + key);
  await dropLarge(key);
}

const AsyncStorage = {
  getItem: (key) => enqueue(key, () => read(key)),
  setItem: (key, value) => enqueue(key, () => write(key, value)),
  removeItem: (key) => enqueue(key, () => drop(key)),
  async getAllKeys() {
    const large = (await idb('kv', 'readonly', (s) => s.getAllKeys()).catch(() => [])) || [];
    const small = Object.keys(localStorage)
      .filter((k) => k.startsWith(PREFIX))
      .map((k) => k.slice(PREFIX.length));
    return Array.from(new Set([...small, ...large]));
  },
  async multiRemove(keys) {
    await Promise.all(keys.map((k) => AsyncStorage.removeItem(k)));
  },
  async clear() {
    await AsyncStorage.multiRemove([...(await AsyncStorage.getAllKeys()), ...memory.keys()]);
  },
};

export default AsyncStorage;
