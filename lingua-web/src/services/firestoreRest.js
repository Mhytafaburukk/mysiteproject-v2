// src/services/firestoreRest.js - Fast Timeout-Protected Firestore REST Client for React Native
import { auth, firebaseConfig } from './firebase';

const PROJECT_ID = String(firebaseConfig?.projectId || 'linguaweb-16d32').trim();
const DOCS_BASE = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(PROJECT_ID)}/databases/(default)/documents`;

let _quotaExceededUntil = 0;

export function isFirestoreQuotaExhausted() {
  return Date.now() < _quotaExceededUntil;
}

function handleQuotaResponse(res) {
  if (res && res.status === 429) {
    const firstTrigger = Date.now() >= _quotaExceededUntil;
    _quotaExceededUntil = Date.now() + 60000;
    if (firstTrigger) {
      console.warn('[FirestoreREST] 429 Quota exceeded - pausing remote reads 60s');
    }
    return true;
  }
  return false;
}

export function decodeFirestoreValue(val) {
  if (!val || typeof val !== 'object') return undefined;
  if ('nullValue' in val) return null;
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) {
    const arr = val.arrayValue?.values;
    return Array.isArray(arr) ? arr.map(decodeFirestoreValue) : [];
  }
  if ('mapValue' in val) {
    const out = {};
    const fields = val.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

export function encodeFirestoreValue(val) {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { nullValue: null };
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val.map((item) => encodeFirestoreValue(item)),
      },
    };
  }
  if (typeof val === 'object') {
    const fields = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) fields[k] = encodeFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

export function decodeFirestoreDoc(docObj) {
  if (!docObj || !docObj.name) return null;
  const parts = String(docObj.name).split('/');
  const id = decodeURIComponent(parts[parts.length - 1] || '');
  const fields = docObj.fields || {};
  const data = { id };
  for (const [k, v] of Object.entries(fields)) {
    data[k] = decodeFirestoreValue(v);
  }
  return data;
}

async function getRestHeaders() {
  const headers = { 'Content-Type': 'application/json' };
  try {
    const user = auth?.currentUser;
    const mgr = user?.stsTokenManager;
    if (mgr?.accessToken && Number(mgr.expirationTime || 0) > Date.now() + 60000) {
      headers.Authorization = `Bearer ${mgr.accessToken}`;
      return headers;
    }
    if (user && typeof user.getIdToken === 'function') {
      const token = await Promise.race([
        user.getIdToken(false).catch(() => ''),
        new Promise((r) => setTimeout(() => r(''), 600)),
      ]);
      if (token) headers.Authorization = `Bearer ${token}`;
    }
  } catch (_) {}
  return headers;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 4500) {
  const controller = new AbortController();
  const tId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(tId);
  }
}

export async function restGetDoc(collectionPath, docId, timeoutMs = 4500, selectFields = null) {
  if (!collectionPath || !docId || isFirestoreQuotaExhausted()) return null;
  try {
    const headers = await getRestHeaders();
    let url = `${DOCS_BASE}/${encodeURIComponent(collectionPath)}/${encodeURIComponent(String(docId))}`;
    if (Array.isArray(selectFields) && selectFields.length > 0) {
      const qs = selectFields
        .filter(Boolean)
        .map((f) => `mask.fieldPaths=${encodeURIComponent(String(f))}`)
        .join('&');
      if (qs) url += `?${qs}`;
    }
    const res = await fetchWithTimeout(url, { method: 'GET', headers }, timeoutMs);
    if (handleQuotaResponse(res)) return null;
    if (res.status === 404) return { exists: false, data: null };
    if (!res.ok) return null;
    const json = await res.json().catch(() => null);
    if (!json || !json.name) return null;
    return { exists: true, data: decodeFirestoreDoc(json) };
  } catch (_) {
    return null;
  }
}

export async function restListCollection(collectionPath, { pageSize = 200, timeoutMs = 5000 } = {}) {
  if (isFirestoreQuotaExhausted()) return null;
  try {
    const headers = await getRestHeaders();
    const url = `${DOCS_BASE}/${encodeURIComponent(collectionPath)}?pageSize=${Math.min(300, Math.max(1, pageSize))}`;
    const res = await fetchWithTimeout(url, { method: 'GET', headers }, timeoutMs);
    if (handleQuotaResponse(res)) return null;
    if (!res.ok) return null;
    const json = await res.json().catch(() => null);
    if (!json || !Array.isArray(json.documents)) return null;
    return json.documents.map(decodeFirestoreDoc).filter(Boolean);
  } catch (_) {
    return null;
  }
}

export async function restRunQuery({
  collectionId,
  filters = [],
  limit = 200,
  timeoutMs = 5000,
  selectFields = null,
} = {}) {
  if (!collectionId || isFirestoreQuotaExhausted()) return null;
  try {
    const headers = await getRestHeaders();
    const structuredQuery = {
      from: [{ collectionId }],
      limit,
    };
    if (Array.isArray(selectFields) && selectFields.length > 0) {
      structuredQuery.select = {
        fields: selectFields.filter(Boolean).map((f) => ({ fieldPath: String(f) })),
      };
    }

    const validFilters = (filters || []).filter((f) => f && f.field && f.value !== undefined);
    if (validFilters.length === 1) {
      structuredQuery.where = {
        fieldFilter: {
          field: { fieldPath: validFilters[0].field },
          op: validFilters[0].op || 'EQUAL',
          value: encodeFirestoreValue(validFilters[0].value),
        },
      };
    } else if (validFilters.length > 1) {
      structuredQuery.where = {
        compositeFilter: {
          op: 'AND',
          filters: validFilters.map((f) => ({
            fieldFilter: {
              field: { fieldPath: f.field },
              op: f.op || 'EQUAL',
              value: encodeFirestoreValue(f.value),
            },
          })),
        },
      };
    }

    const res = await fetchWithTimeout(
      `${DOCS_BASE}:runQuery`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ structuredQuery }),
      },
      timeoutMs
    );
    if (handleQuotaResponse(res)) return null;
    if (!res.ok) return null;
    const rows = await res.json().catch(() => null);
    if (!Array.isArray(rows)) return null;
    return rows
      .map((row) => decodeFirestoreDoc(row?.document))
      .filter(Boolean);
  } catch (_) {
    return null;
  }
}

export async function restCreateDoc(collectionPath, obj, timeoutMs = 6000) {
  if (!collectionPath || !obj || typeof obj !== 'object' || isFirestoreQuotaExhausted()) return null;
  try {
    const headers = await getRestHeaders();
    const fields = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v !== undefined) fields[k] = encodeFirestoreValue(v);
    }
    const url = `${DOCS_BASE}/${encodeURIComponent(collectionPath)}`;
    const res = await fetchWithTimeout(
      url,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ fields }),
      },
      timeoutMs
    );
    if (handleQuotaResponse(res)) return null;
    if (!res.ok) return null;
    const json = await res.json().catch(() => null);
    return decodeFirestoreDoc(json);
  } catch (_) {
    return null;
  }
}

export async function restPatchDoc(collectionPath, docId, fieldsObj, timeoutMs = 3500) {
  if (!collectionPath || !docId || !fieldsObj || typeof fieldsObj !== 'object' || isFirestoreQuotaExhausted()) return null;
  try {
    const headers = await getRestHeaders();
    const fields = {};
    const maskParams = [];
    for (const [k, v] of Object.entries(fieldsObj)) {
      if (v !== undefined) {
        fields[k] = encodeFirestoreValue(v);
        maskParams.push(`updateMask.fieldPaths=${encodeURIComponent(k)}`);
      }
    }
    if (maskParams.length === 0) return null;
    const url = `${DOCS_BASE}/${encodeURIComponent(collectionPath)}/${encodeURIComponent(String(docId))}?${maskParams.join('&')}`;
    const res = await fetchWithTimeout(
      url,
      {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ fields }),
      },
      timeoutMs
    );
    if (handleQuotaResponse(res)) return null;
    if (!res.ok) return null;
    const json = await res.json().catch(() => null);
    return decodeFirestoreDoc(json);
  } catch (_) {
    return null;
  }
}
