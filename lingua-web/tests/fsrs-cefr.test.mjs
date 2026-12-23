// Same assertions as the mobile repo's server/tests/fsrs-cefr.test.js - Unit Tests for ts-fsrs Queue Scheduling & Moving-Average CEFR Estimator
import test from 'node:test';
import assert from 'node:assert/strict';

test('FSRS engine schedules reviews, prioritizes due cards, and merges local + cloud decks cleanly', async () => {
  const {
    createFsrsCardRecord,
    scheduleFsrsReview,
    getDueCardsFromList,
    mergeCardLists,
    previewReviewIntervals,
  } = await import('../src/services/fsrsEngine.js');

  const t0 = new Date('2026-06-01T10:00:00.000Z');
  const neonCard = createFsrsCardRecord(
    { term: 'illuminate', meaning: 'aydınlatmak', example: 'Lights illuminate the street.', source: 'neon' },
    t0
  );
  const favCard = createFsrsCardRecord(
    { term: 'resilient', meaning: 'dayanıklı', source: 'favorite' },
    t0
  );
  const drillCard = createFsrsCardRecord(
    { term: 'inevitable', meaning: 'kaçınılmaz', source: 'drill_wrong' },
    t0
  );

  assert.equal(neonCard.id, 'illuminate');
  assert.equal(neonCard.source, 'neon');
  assert.equal(getDueCardsFromList([neonCard, favCard, drillCard], t0).length, 3);

  // Reviewing a card with Easy pushes due date into the future (no longer due right now)
  const reviewedEasy = scheduleFsrsReview(neonCard, 'easy', t0);
  assert.ok(new Date(reviewedEasy.fsrs.due).getTime() > t0.getTime());
  assert.equal(reviewedEasy.fsrs.reps, 1);
  assert.equal(getDueCardsFromList([reviewedEasy, favCard], t0).length, 1);

  // Interval previews produce Turkish human labels
  const previews = previewReviewIntervals(favCard, t0);
  assert.match(previews.again, /(dk|sa|gün|ay)/);
  assert.match(previews.easy, /(dk|sa|gün|ay)/);

  // Merge prefers newer updatedAt between local & cloud
  const olderLocal = { ...favCard, meaning: 'eski', updatedAt: '2026-06-01T10:00:00.000Z' };
  const newerCloud = { ...favCard, meaning: 'dayanıklı (güncel)', updatedAt: '2026-06-01T12:00:00.000Z' };
  const merged = mergeCardLists([olderLocal], [newerCloud]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].meaning, 'dayanıklı (güncel)');
});

test('computeMovingAverageCefr smooths across multiple sessions and attaches "yaklaşık" label', async () => {
  const { computeMovingAverageCefr } = await import('../src/utils/cefrMovingAvg.js');

  // Single outlier high session (95) after four A2/B1 sessions (~50) should NOT jump user to C1!
  const smoothed = computeMovingAverageCefr({
    sessionScores: [48, 52, 50, 54, 95],
    baseCompositeScore: 52,
    placementCefr: 'B1',
    windowSize: 5,
  });
  assert.notEqual(smoothed.userCefr, 'C1');
  assert.equal(smoothed.isApproximate, true);
  assert.match(smoothed.userCefrDisplay, /^Yaklaşık /);
  assert.match(smoothed.userCefrShortApprox, /\(yaklaşık\)$/);

  // Consistently strong B2/C1 sessions lift the moving average cleanly
  const advanced = computeMovingAverageCefr({
    sessionScores: [86, 88, 90, 91, 92],
    baseCompositeScore: 86,
    placementCefr: 'B2',
    windowSize: 5,
  });
  assert.equal(advanced.userCefr, 'C1');
  assert.equal(advanced.userCefrDisplay, 'Yaklaşık C1');
});

test('Placement B2 stability, Level-Up strict bounds, and curated B2/C1 word CEFR detection', async () => {
  const { computeMovingAverageCefr } = await import('../src/utils/cefrMovingAvg.js');
  const { getWordCefrLevel } = await import('../src/utils/cefrWords.js');
  const { createAdaptiveSession, pickNextAdaptiveQuestion, getAllowedLevelsForTarget } = await import('../src/utils/placementEngine.js');

  // 1. User placed in B2 with empty next-day sessionScores or low knownWords must NEVER drop to B1
  const nextDayB2 = computeMovingAverageCefr({
    sessionScores: [],
    baseCompositeScore: 45,
    placementCefr: 'B2',
    windowSize: 5,
  });
  assert.equal(nextDayB2.userCefr, 'B2');

  // 2. Saved short upper-intermediate words must not downgrade to B1
  assert.equal(getWordCefrLevel({ word: 'plunge' }), 'B2');
  assert.equal(getWordCefrLevel({ word: 'badge' }), 'B2');
  assert.equal(getWordCefrLevel({ word: 'lash' }), 'B2');

  // 3. Level-Up A2 -> B1 must strictly exclude B2/C1 questions
  assert.deepEqual(getAllowedLevelsForTarget({ from: 'A2', to: 'B1' }), ['A2', 'B1']);
  const lvlSession = createAdaptiveSession({ from: 'A2', to: 'B1' });
  const picked = pickNextAdaptiveQuestion({ ...lvlSession, currentLevel: 'B2' });
  assert.ok(picked && ['A2', 'B1'].includes(picked.level));
});
