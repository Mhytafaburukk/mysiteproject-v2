// src/services/fsrsEngine.js - Pure ts-fsrs Scheduling Core (Shared by Mobile App & Unit Tests)
import { createEmptyCard, fsrs, Rating } from 'ts-fsrs';

const scheduler = fsrs({
  request_retention: 0.9,
  maximum_interval: 365,
  enable_fuzz: true,
});

export const FSRS_RATINGS = Object.freeze({
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
});

export function normalizeCardId(term) {
  return String(term || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[^a-z0-9çğıöşü\s'-]/gi, '')
    .trim()
    .slice(0, 80);
}

export function serializeFsrsState(cardObj) {
  return {
    due: cardObj?.due ? new Date(cardObj.due).toISOString() : new Date().toISOString(),
    stability: Number(cardObj?.stability || 0),
    difficulty: Number(cardObj?.difficulty || 0),
    elapsed_days: Number(cardObj?.elapsed_days || 0),
    scheduled_days: Number(cardObj?.scheduled_days || 0),
    learning_steps: Number(cardObj?.learning_steps || 0),
    reps: Number(cardObj?.reps || 0),
    lapses: Number(cardObj?.lapses || 0),
    state: Number(cardObj?.state || 0),
    last_review: cardObj?.last_review ? new Date(cardObj.last_review).toISOString() : null,
  };
}

export function deserializeFsrsState(raw) {
  if (!raw || typeof raw !== 'object') {
    return createEmptyCard(new Date());
  }
  return {
    due: raw.due ? new Date(raw.due) : new Date(),
    stability: Number(raw.stability || 0),
    difficulty: Number(raw.difficulty || 0),
    elapsed_days: Number(raw.elapsed_days || 0),
    scheduled_days: Number(raw.scheduled_days || 0),
    learning_steps: Number(raw.learning_steps || 0),
    reps: Number(raw.reps || 0),
    lapses: Number(raw.lapses || 0),
    state: Number(raw.state || 0),
    last_review: raw.last_review ? new Date(raw.last_review) : undefined,
  };
}

export function createFsrsCardRecord(
  { term, meaning = '', example = '', source = 'neon' },
  now = new Date()
) {
  const cleanTerm = String(term || '').trim();
  const id = normalizeCardId(cleanTerm);
  if (!id) return null;
  const nowIso = new Date(now).toISOString();
  const empty = createEmptyCard(new Date(now));
  return {
    id,
    term: cleanTerm,
    meaning: String(meaning || '').trim(),
    example: String(example || '').trim(),
    source, // 'neon' | 'favorite' | 'drill_wrong'
    createdAt: nowIso,
    updatedAt: nowIso,
    fsrs: serializeFsrsState(empty),
  };
}

export function scheduleFsrsReview(record, ratingKey = 'good', now = new Date()) {
  const rating = FSRS_RATINGS[String(ratingKey || 'good').toLowerCase()] || Rating.Good;
  const currentCard = deserializeFsrsState(record?.fsrs);
  const outcomes = scheduler.repeat(currentCard, new Date(now));
  const nextCard = outcomes[rating]?.card || currentCard;
  return {
    ...record,
    updatedAt: new Date(now).toISOString(),
    fsrs: serializeFsrsState(nextCard),
  };
}

export function formatIntervalTr(fromDate, toDate) {
  const diffMs = Math.max(0, new Date(toDate).getTime() - new Date(fromDate).getTime());
  const mins = Math.round(diffMs / 60000);
  if (mins < 60) return `${Math.max(1, mins)} dk`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} sa`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} gün`;
  const months = Math.round(days / 30);
  return `${months} ay`;
}

export function previewReviewIntervals(record, now = new Date()) {
  const base = deserializeFsrsState(record?.fsrs);
  const outcomes = scheduler.repeat(base, new Date(now));
  return {
    again: formatIntervalTr(now, outcomes[Rating.Again]?.card?.due || now),
    hard: formatIntervalTr(now, outcomes[Rating.Hard]?.card?.due || now),
    good: formatIntervalTr(now, outcomes[Rating.Good]?.card?.due || now),
    easy: formatIntervalTr(now, outcomes[Rating.Easy]?.card?.due || now),
  };
}

export function getDueCardsFromList(cards = [], now = new Date()) {
  const nowMs = new Date(now).getTime();
  return (cards || [])
    .filter((c) => {
      if (!c?.id || !c?.term) return false;
      const dueMs = c?.fsrs?.due ? new Date(c.fsrs.due).getTime() : 0;
      return dueMs <= nowMs;
    })
    .sort((a, b) => {
      const da = a?.fsrs?.due ? new Date(a.fsrs.due).getTime() : 0;
      const db = b?.fsrs?.due ? new Date(b.fsrs.due).getTime() : 0;
      return da - db;
    });
}

export function mergeCardLists(localCards = [], cloudCards = []) {
  const map = new Map();
  for (const c of [...(localCards || []), ...(cloudCards || [])]) {
    if (!c?.id) continue;
    const prev = map.get(c.id);
    if (!prev || String(c.updatedAt || '') > String(prev.updatedAt || '')) {
      map.set(c.id, c);
    }
  }
  return Array.from(map.values());
}
