// src/features/progress/utils/progressMetrics.js - Pure CEFR Skill Profile & SVG Path Builders
import comprehensiveWordList from '../../../data/words.js';

export function computeAiSkillProfile({
  knownWords = 0,
  streak = 0,
  masteredCount = 0,
  performanceAdjustment = 0,
  lastPerformanceDelta = 0,
  placementCefr = null,
  skillBaseline = null,
}) {
  const adj = Math.max(-45, Math.min(60, Number(performanceAdjustment) || 0));
  const delta = Number(lastPerformanceDelta) || 0;

  // Knowing words alone must not artificially inflate user CEFR level/progress;
  // base level derives from verified placement CEFR + AI/quiz performance.
  const placementFloor =
    placementCefr === 'C1'
      ? 90
      : placementCefr === 'B2' || placementCefr === 'B2+'
      ? 77
      : placementCefr === 'B1'
      ? 62
      : placementCefr === 'A2'
      ? 45
      : 20;

  let baseVocab = placementFloor;
  if (skillBaseline?.vocab) baseVocab = Math.round(skillBaseline.vocab);
  const baseGrammar = skillBaseline?.grammar
    ? Math.round(skillBaseline.grammar)
    : Math.max(placementFloor >= 45 ? placementFloor - 2 : 18, Math.round(baseVocab * 0.96));
  const baseFluency = skillBaseline?.fluency
    ? Math.round(skillBaseline.fluency)
    : Math.max(placementFloor >= 45 ? placementFloor - 2 : 18, Math.round(baseVocab * 0.95));
  const basePronunciation = skillBaseline?.pronunciation
    ? Math.round(skillBaseline.pronunciation)
    : Math.max(placementFloor >= 45 ? placementFloor - 2 : 18, Math.round((baseVocab + baseFluency) * 0.49 + 2));
  const baseComposite = Math.min(
    96,
    Math.round(
      baseVocab * 0.25 + baseGrammar * 0.27 + baseFluency * 0.28 + basePronunciation * 0.2
    )
  );

  const vocabScore = Math.min(98, Math.max(12, Math.round(baseVocab + adj * 0.18)));
  const grammarScore = Math.min(96, Math.max(12, Math.round(baseGrammar + adj * 0.48)));
  const fluencyScore = Math.min(95, Math.max(12, Math.round(baseFluency + adj * 0.52)));
  const pronunciationScore = Math.min(94, Math.max(14, Math.round(basePronunciation + adj * 0.35)));

  const rawAdjustedComposite = Math.min(
    98,
    Math.max(
      12,
      Math.round(
        vocabScore * 0.25 + grammarScore * 0.27 + fluencyScore * 0.28 + pronunciationScore * 0.2
      )
    )
  );

  const severeDropDetected = adj <= -12;
  const tierAnchorScore = adj < 0 ? rawAdjustedComposite : Math.max(baseComposite, rawAdjustedComposite);

  let cefr = 'A1';
  let prevWeekCefr = 'A1';
  let label = 'A1 • Foundation';
  let nextCefr = 'A2';
  let color = '#f472b6';
  let bracketMin = 0;
  let bracketSpan = 36;

  if (tierAnchorScore >= 87) {
    cefr = 'C1';
    prevWeekCefr = 'B2';
    label = 'C1 • Advanced Native Flow';
    nextCefr = 'C2';
    color = '#38bdf8';
    bracketMin = 87;
    bracketSpan = 13;
  } else if (tierAnchorScore >= 72) {
    cefr = 'B2';
    prevWeekCefr = 'B1';
    label = 'B2 • Upper Intermediate';
    nextCefr = 'C1';
    color = '#34d399';
    bracketMin = 72;
    bracketSpan = 15;
  } else if (tierAnchorScore >= 54) {
    cefr = 'B1';
    prevWeekCefr = 'A2';
    label = 'B1 • Intermediate Conversational';
    nextCefr = 'B2';
    color = '#22d3ee';
    bracketMin = 54;
    bracketSpan = 18;
  } else if (tierAnchorScore >= 36) {
    cefr = 'A2';
    prevWeekCefr = 'A1';
    label = 'A2 • Elementary Builder';
    nextCefr = 'B1';
    color = '#34d399';
    bracketMin = 36;
    bracketSpan = 18;
  }

  const rawProgressInBracket = Math.round(
    ((rawAdjustedComposite - bracketMin) / Math.max(1, bracketSpan)) * 100
  );
  const levelProgress = Math.min(96, Math.max(8, rawProgressInBracket));
  const remainingPct = Math.max(4, Math.min(92, 100 - levelProgress));

  return {
    cefr,
    prevWeekCefr,
    label,
    nextCefr,
    color,
    composite: rawAdjustedComposite,
    compositeScore: rawAdjustedComposite,
    levelProgress,
    remainingPct,
    severeDropDetected,
    performanceAdjustment: adj,
    lastPerformanceDelta: delta,
    vocabScore,
    grammarScore,
    fluencyScore,
    pronunciationScore,
  };
}

export function buildSmoothSvgPaths(
  points,
  width,
  height,
  padLeft = 36,
  padRight = 26,
  padTop = 18,
  padBottom = 28
) {
  if (!points || points.length < 2) return { linePath: '', areaPath: '', coords: [] };
  const minVal = 15;
  const maxVal = 98;
  const range = maxVal - minVal;
  const usableW = width - padLeft - padRight;
  const usableH = height - padTop - padBottom;
  const stepX = usableW / (points.length - 1);

  const coords = points.map((pt, i) => ({
    x: padLeft + i * stepX,
    y: padTop + usableH - ((pt.score - minVal) / range) * usableH,
    ...pt,
  }));

  let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  for (let i = 0; i < coords.length - 1; i++) {
    const curr = coords[i];
    const next = coords[i + 1];
    const ctrlX1 = curr.x + (next.x - curr.x) * 0.45;
    const ctrlY1 = curr.y;
    const ctrlX2 = curr.x + (next.x - curr.x) * 0.55;
    const ctrlY2 = next.y;
    d += ` C ${ctrlX1.toFixed(1)} ${ctrlY1.toFixed(1)}, ${ctrlX2.toFixed(1)} ${ctrlY2.toFixed(1)}, ${next.x.toFixed(1)} ${next.y.toFixed(1)}`;
  }

  const first = coords[0];
  const last = coords[coords.length - 1];
  const bottomY = height - padBottom;
  const areaPath = `${d} L ${last.x.toFixed(1)} ${bottomY} L ${first.x.toFixed(1)} ${bottomY} Z`;
  return { linePath: d, areaPath, coords };
}

export function buildMiniSparkline(values, width = 84, height = 28) {
  if (!values || values.length < 2) return '';
  const min = Math.min(...values) - 3;
  const max = Math.max(...values) + 3;
  const range = Math.max(1, max - min);
  const stepX = width / (values.length - 1);
  const pts = values.map((v, i) => ({
    x: i * stepX,
    y: 4 + (height - 8) - ((v - min) / range) * (height - 8),
  }));
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const c = pts[i];
    const n = pts[i + 1];
    const cx1 = c.x + (n.x - c.x) * 0.45;
    const cx2 = c.x + (n.x - c.x) * 0.55;
    d += ` C ${cx1.toFixed(1)} ${c.y.toFixed(1)}, ${cx2.toFixed(1)} ${n.y.toFixed(1)}, ${n.x.toFixed(1)} ${n.y.toFixed(1)}`;
  }
  return d;
}
