// src/services/fsrsService.js - Firestore + Local Cache Synchronized FSRS Spaced Repetition Queue
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import Storage from './storage';
import NotificationService from './notifications';
import {
  createFsrsCardRecord,
  getDueCardsFromList,
  mergeCardLists,
  normalizeCardId,
  previewReviewIntervals,
  scheduleFsrsReview,
} from './fsrsEngine';

const FSRS_LOCAL_PREFIX = '@lingua_fsrs_deck_v1_';
const MAX_DECK_CARDS = 600;

function getLocalKey(username) {
  const slug = String(username || 'guest').trim().toLowerCase() || 'guest';
  return `${FSRS_LOCAL_PREFIX}${slug}`;
}

async function syncDeckToFirestore(cards) {
  const uid = auth?.currentUser?.uid;
  if (!uid || !db) return;
  try {
    const trimmed = (cards || []).slice(-MAX_DECK_CARDS);
    await setDoc(
      doc(db, 'fsrs_decks', uid),
      {
        uid,
        cards: trimmed,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  } catch (err) {
    console.warn('Firestore FSRS sync notice:', err?.message || err);
  }
}

async function fetchDeckFromFirestore() {
  const uid = auth?.currentUser?.uid;
  if (!uid || !db) return null;
  try {
    const snap = await getDoc(doc(db, 'fsrs_decks', uid));
    if (snap.exists() && Array.isArray(snap.data()?.cards)) {
      return snap.data().cards;
    }
  } catch (_) {}
  return null;
}

export const FsrsService = {
  async loadDeck(username, { syncCloud = true } = {}) {
    const key = getLocalKey(username);
    const localCards = (await Storage.get(key, [])) || [];
    if (!syncCloud) return localCards;

    const cloudCards = await fetchDeckFromFirestore();
    if (Array.isArray(cloudCards)) {
      const merged = mergeCardLists(localCards, cloudCards);
      await Storage.set(key, merged);
      return merged;
    }
    return localCards;
  },

  async saveDeck(username, cards) {
    const key = getLocalKey(username);
    const trimmed = (cards || []).slice(-MAX_DECK_CARDS);
    await Storage.set(key, trimmed);
    syncDeckToFirestore(trimmed).catch(() => {});

    // Keep "Bugün X kartın var" reminder synchronized
    const dueCount = getDueCardsFromList(trimmed).length;
    if (typeof NotificationService.syncDailyReviewReminder === 'function') {
      NotificationService.syncDailyReviewReminder(dueCount).catch(() => {});
    }
    return trimmed;
  },

  /**
   * Adds a neon-saved word/phrase, favorite word, or wrong Daily Drill item into the unified FSRS queue.
   */
  async enqueueCard(username, { term, meaning = '', example = '', source = 'neon' }) {
    const cleanTerm = String(term || '').trim();
    const id = normalizeCardId(cleanTerm);
    if (!id) return null;

    const deck = await this.loadDeck(username, { syncCloud: false });
    const now = new Date();
    const existingIdx = deck.findIndex((c) => c.id === id);

    let updatedCard;
    if (existingIdx >= 0) {
      const existing = deck[existingIdx];
      // If missed in Daily Drill, pull due date to now (lapse) so it enters today's Daily Review queue
      if (source === 'drill_wrong') {
        updatedCard = scheduleFsrsReview(
          {
            ...existing,
            meaning: meaning || existing.meaning,
            example: example || existing.example,
            source: 'drill_wrong',
          },
          'again',
          now
        );
        updatedCard.fsrs.due = now.toISOString();
      } else {
        updatedCard = {
          ...existing,
          meaning: meaning || existing.meaning,
          example: example || existing.example,
          updatedAt: now.toISOString(),
        };
      }
      deck[existingIdx] = updatedCard;
    } else {
      updatedCard = createFsrsCardRecord({ term: cleanTerm, meaning, example, source }, now);
      if (updatedCard) deck.push(updatedCard);
    }

    await this.saveDeck(username, deck);
    return updatedCard;
  },

  async getDueCards(username, { syncCloud = true } = {}) {
    const deck = await this.loadDeck(username, { syncCloud });
    return getDueCardsFromList(deck, new Date());
  },

  async getDeckSummary(username, { syncCloud = false } = {}) {
    const deck = await this.loadDeck(username, { syncCloud });
    const due = getDueCardsFromList(deck, new Date());
    return {
      totalCards: deck.length,
      dueCount: due.length,
      dueCards: due,
    };
  },

  async reviewCard(username, cardId, ratingKey = 'good') {
    const deck = await this.loadDeck(username, { syncCloud: false });
    const idx = deck.findIndex((c) => c.id === cardId);
    if (idx < 0) return null;

    const updated = scheduleFsrsReview(deck[idx], ratingKey, new Date());
    deck[idx] = updated;
    await this.saveDeck(username, deck);
    return updated;
  },

  previewIntervals(card) {
    return previewReviewIntervals(card, new Date());
  },
};

export default FsrsService;
