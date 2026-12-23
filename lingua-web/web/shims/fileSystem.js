// expo-file-system for the browser: "files" are Blobs held in memory; synthesized
// speech is also kept in IndexedDB so repeated phrases need no network call.
import { idb } from '../lib/idb';
import { detectAudioFormat } from '../lib/audioFormat.mjs';

export const cacheDirectory = 'lingua-file:///cache/';
export const documentDirectory = 'lingua-file:///documents/';
export const EncodingType = { Base64: 'base64', UTF8: 'utf8' };
export const FileSystemUploadType = { BINARY_CONTENT: 0, MULTIPART: 1 };

const MAX_IN_MEMORY = 60;
const MAX_PERSISTED = 200;
const files = new Map(); // uri -> { blob, url }

const isVirtual = (uri) => String(uri).startsWith('lingua-file:');
const isPersistent = (uri) => String(uri).includes('/lingua_tts_cache/');

function forget(uri) {
  const entry = files.get(uri);
  if (entry?.url) URL.revokeObjectURL(entry.url);
  files.delete(uri);
}

function remember(uri, blob) {
  forget(uri);
  files.set(uri, { blob, url: null });
  while (files.size > MAX_IN_MEMORY) forget(files.keys().next().value);
}

async function typedBlob(blob) {
  const head = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
  const format = detectAudioFormat(head);
  return format ? new Blob([blob], { type: format.mimeType }) : blob;
}

async function load(uri) {
  if (!isVirtual(uri)) {
    const res = await fetch(uri);
    if (!res.ok) throw new Error(`Cannot read ${uri}`);
    return res.blob();
  }
  if (files.has(uri)) return files.get(uri).blob;
  if (isPersistent(uri)) {
    const blob = await idb('files', 'readonly', (s) => s.get(uri)).catch(() => null);
    if (blob) {
      remember(uri, blob);
      return blob;
    }
  }
  throw new Error(`File not found: ${uri}`);
}

/** Turns a virtual path into a URL an <audio> element can play. */
export function toPlayableUrl(uri) {
  const entry = files.get(uri);
  if (!entry) return uri;
  if (!entry.url) entry.url = URL.createObjectURL(entry.blob);
  return entry.url;
}

export async function getInfoAsync(uri) {
  try {
    const blob = await load(uri);
    return { exists: true, isDirectory: false, uri, size: blob.size };
  } catch (_) {
    return { exists: false, isDirectory: false, uri };
  }
}

export async function readAsStringAsync(uri, { encoding = 'utf8' } = {}) {
  const blob = await load(uri);
  if (encoding !== 'base64') return blob.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function persist(uri, blob) {
  try {
    const keys = await idb('files', 'readonly', (s) => s.getAllKeys());
    if (keys.length >= MAX_PERSISTED) {
      await Promise.all(keys.slice(0, 40).map((k) => idb('files', 'readwrite', (s) => s.delete(k))));
    }
    await idb('files', 'readwrite', (s) => s.put(blob, uri));
  } catch (_) { /* cache only */ }
}

export async function writeAsStringAsync(uri, contents, { encoding = 'utf8' } = {}) {
  let blob;
  if (encoding === 'base64') {
    const bin = atob(contents);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    blob = await typedBlob(new Blob([bytes]));
  } else {
    blob = new Blob([contents], { type: 'text/plain' });
  }
  remember(uri, blob);
  if (isPersistent(uri)) await persist(uri, blob);
}

export async function downloadAsync(url, uri) {
  // Custom headers are omitted: they would force a CORS preflight.
  const res = await fetch(url);
  remember(uri, await res.blob());
  return { uri, status: res.status, headers: {} };
}

export async function uploadAsync(url, uri, options = {}) {
  const blob = await typedBlob(await load(uri));
  const format = detectAudioFormat(new Uint8Array(await blob.slice(0, 16).arrayBuffer()));
  const form = new FormData();
  Object.entries(options.parameters || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') form.append(k, String(v));
  });
  form.append(options.fieldName || 'file', blob, format?.filename || 'voice.m4a');
  const res = await fetch(url, { method: options.httpMethod || 'POST', headers: options.headers, body: form });
  return { status: res.status, body: await res.text(), headers: {} };
}

export async function deleteAsync(uri) {
  forget(uri);
  if (isPersistent(uri)) await idb('files', 'readwrite', (s) => s.delete(uri)).catch(() => {});
}

export async function makeDirectoryAsync() {}
