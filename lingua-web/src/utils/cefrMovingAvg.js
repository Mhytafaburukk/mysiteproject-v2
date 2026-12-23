// src/utils/cefrMovingAvg.js - Rolling Moving-Average CEFR Estimator with "Yaklaşık" Label
const CEFR_BANDS = [
  { level: 'C1', next: 'C2', min: 85 },
  { level: 'B2', next: 'C1', min: 70 },
  { level: 'B1', next: 'B2', min: 54 },
  { level: 'A2', next: 'B1', min: 36 },
  { level: 'A1', next: 'A2', min: 0 },
];

export function cefrToScoreAnchor(cefr) {
  switch (String(cefr || '').toUpperCase()) {
    case 'C2':
      return 96;
    case 'C1':
      return 88;
    case 'B2+':
    case 'B2':
      return 75;
    case 'B1':
      return 60;
    case 'A2':
      return 43;
    case 'A1':
    default:
      return 26;
  }
}

export function scoreToCefrBand(score) {
  const num = Number(score) || 0;
  for (const band of CEFR_BANDS) {
    if (num >= band.min) return band;
  }
  return CEFR_BANDS[CEFR_BANDS.length - 1];
}

/**
 * Computes a rolling moving-average CEFR level across the last `windowSize` sessions
 * (exponentially smoothed with recent sessions weighted slightly higher, preventing
 * wild single-session jumps) and returns a Turkish "Yaklaşık <CEFR>" display label.
 */
export function computeMovingAverageCefr({
  sessionScores = [],
  baseCompositeScore = 45,
  placementCefr = null,
  windowSize = 5,
} = {}) {
  const samples = [];

  if (placementCefr) {
    samples.push(cefrToScoreAnchor(placementCefr));
  }

  const validSessions = (sessionScores || [])
    .map((s) => Number(s))
    .filter((n) => Number.isFinite(n) && n > 0)
    .slice(-windowSize);

  for (const s of validSessions) {
    samples.push(Math.min(98, Math.max(12, s)));
  }

  if (samples.length === 0) {
    samples.push(Math.min(98, Math.max(12, Number(baseCompositeScore) || 45)));
  }

  // Weighted moving average: newer sessions carry linearly higher weight (1, 2, 3, ...)
  let weightedSum = 0;
  let totalWeight = 0;
  samples.forEach((val, idx) => {
    const w = idx + 1;
    weightedSum += val * w;
    totalWeight += w;
  });

  // Blend gently with long-term base score only when multiple sessions exist;
  // never let an unplaced/low base score downgrade a verified placementCefr.
  const rawMovingAvg = weightedSum / Math.max(1, totalWeight);
  const effectiveBase = placementCefr
    ? Math.max(cefrToScoreAnchor(placementCefr), Number(baseCompositeScore || rawMovingAvg))
    : Number(baseCompositeScore || rawMovingAvg);
  const blendedRaw =
    samples.length >= 3
      ? Math.round(rawMovingAvg * 0.8 + effectiveBase * 0.2)
      : validSessions.length === 0 && placementCefr
      ? cefrToScoreAnchor(placementCefr)
      : Math.round(rawMovingAvg * 0.65 + effectiveBase * 0.35);
  const blendedScore = placementCefr
    ? Math.max(cefrToScoreAnchor(placementCefr), blendedRaw)
    : blendedRaw;

  const band = scoreToCefrBand(blendedScore);
  return {
    userCefr: band.level,
    nextCefr: band.next,
    userCefrDisplay: `Yaklaşık ${band.level}`,
    userCefrShortApprox: `~${band.level} (yaklaşık)`,
    movingAvgScore: blendedScore,
    sampleCount: samples.length,
    isApproximate: true,
  };
}
