// src/utils/placementEngine.js - Adaptive Staircase Engine, Scoring, Confidence & Unified Error Analysis
import {
  ADAPTIVE_CONFIG,
  CEFR_THRESHOLDS,
  PLACEMENT_SECTION_WEIGHTS,
  SECTION_LABELS_TR,
  getCategoryLabelTr,
} from '../config/placementConfig.js';
import { ADAPTIVE_QUESTION_BANK } from '../data/placementQuestionBank.js';

const LEVELS = ADAPTIVE_CONFIG.levels; // ['A2', 'B1', 'B2', 'C1']
const LEVEL_NUM = { A1: 1, A2: 2, B1: 3, B2: 4, C1: 5, C2: 6 };

export function scoreToCefr(score) {
  const s = Number(score) || 0;
  for (const row of CEFR_THRESHOLDS) {
    if (s >= row.minScore) return row;
  }
  return CEFR_THRESHOLDS[CEFR_THRESHOLDS.length - 1];
}

export function getAllowedLevelsForTarget(levelUpTarget = null) {
  if (levelUpTarget?.from && levelUpTarget?.to) {
    const minIdx = LEVELS.indexOf(levelUpTarget.from);
    const maxIdx = LEVELS.indexOf(levelUpTarget.to);
    if (minIdx !== -1 && maxIdx !== -1 && minIdx <= maxIdx) {
      return LEVELS.slice(minIdx, maxIdx + 1);
    }
  }
  return [...LEVELS];
}

export function createAdaptiveSession(levelUpTarget = null) {
  const allowedLevels = getAllowedLevelsForTarget(levelUpTarget);
  const start = levelUpTarget?.from && allowedLevels.includes(levelUpTarget.from)
    ? levelUpTarget.from
    : ADAPTIVE_CONFIG.startLevel;
  return {
    currentLevel: start,
    askedIds: [],
    history: [],
    levelCounts: { A2: 0, B1: 0, B2: 0, C1: 0 },
    levelUpTarget: levelUpTarget || null,
  };
}

export function pickNextAdaptiveQuestion(session, bank = ADAPTIVE_QUESTION_BANK, recentExcludeIds = []) {
  const asked = new Set(session.askedIds || []);
  const recentSet = new Set(recentExcludeIds || []);
  const allowedLevels = getAllowedLevelsForTarget(session?.levelUpTarget);
  const curIdx = Math.max(0, allowedLevels.indexOf(session.currentLevel));
  const rawOrder = [
    allowedLevels[curIdx],
    allowedLevels[curIdx - 1],
    allowedLevels[curIdx + 1],
    ...allowedLevels,
  ].filter(Boolean);
  const searchOrder = [...new Set(rawOrder)].filter((lvl) => allowedLevels.includes(lvl));

  for (const lvl of searchOrder) {
    const allCandidates = bank.filter((q) => q.level === lvl && !asked.has(q.id));
    if (allCandidates.length > 0) {
      const freshCandidates = allCandidates.filter((q) => !recentSet.has(q.id));
      const pool = freshCandidates.length > 0 ? freshCandidates : allCandidates;
      const chosen = pool[Math.floor(Math.random() * pool.length)];
      return {
        ...chosen,
        options: [...chosen.options].sort(() => Math.random() - 0.5),
      };
    }
  }
  return null;
}

export function computeAdaptiveConfidence(history = [], levelCounts = {}) {
  if (!Array.isArray(history) || history.length < 8) return 35;
  const recent = history.slice(-ADAPTIVE_CONFIG.recentWindowSize);
  const recentCorrectRate =
    recent.filter((h) => h.isCorrect).length / Math.max(1, recent.length);
  const levelIndices = recent.map((h) => LEVELS.indexOf(h.level)).filter((i) => i >= 0);
  const minIdx = Math.min(...levelIndices);
  const maxIdx = Math.max(...levelIndices);
  const spread = maxIdx - minIdx; // 0 or 1 means stable convergence

  // Estimate dominant level from recent window
  const avgIdx = levelIndices.reduce((a, b) => a + b, 0) / Math.max(1, levelIndices.length);
  const dominantLevel = LEVELS[Math.round(avgIdx)] || 'B1';
  const countAtDominant = levelCounts[dominantLevel] || 0;

  let conf = 52;
  if (spread <= 1) conf += 20;
  else if (spread === 2) conf += 8;
  if (countAtDominant >= ADAPTIVE_CONFIG.minQuestionsPerDecidedLevel) conf += 14;
  if (recentCorrectRate >= 0.6 || recentCorrectRate <= 0.4) conf += 8;
  if (history.length >= 24) conf += 6;
  return Math.min(96, Math.max(25, Math.round(conf)));
}

export function recordAdaptiveAnswer(session, question, selectedOption, responseMs = 4000) {
  const isDontKnow = selectedOption === ADAPTIVE_CONFIG.dontKnowOptionValue;
  const isCorrect = !isDontKnow && selectedOption === question.correct;
  const isFastGuess = !isDontKnow && Number(responseMs) < ADAPTIVE_CONFIG.fastGuessMs;

  const entry = {
    id: question.id,
    level: question.level,
    skill: question.skill,
    category: question.category,
    q: question.q,
    correct: question.correct,
    selectedOption,
    isCorrect,
    isDontKnow,
    isFastGuess,
    responseMs: Number(responseMs) || 4000,
    trExplanation: question.trExplanation || '',
  };

  const nextHistory = [...session.history, entry];
  const nextCounts = {
    ...session.levelCounts,
    [question.level]: (session.levelCounts[question.level] || 0) + 1,
  };

  const curIdx = Math.max(0, LEVELS.indexOf(question.level));
  let nextIdx = curIdx;
  if (isCorrect && !isFastGuess) {
    nextIdx = Math.min(LEVELS.length - 1, curIdx + 1);
  } else if (!isCorrect) {
    nextIdx = Math.max(0, curIdx - 1);
  }

  // If levelUpTarget is active, keep questions centered around [from, to]
  if (session.levelUpTarget?.from && session.levelUpTarget?.to) {
    const minAllowed = Math.max(0, LEVELS.indexOf(session.levelUpTarget.from));
    const maxAllowed = Math.min(LEVELS.length - 1, LEVELS.indexOf(session.levelUpTarget.to));
    nextIdx = Math.max(minAllowed, Math.min(maxAllowed, nextIdx));
  }

  const nextLevel = LEVELS[nextIdx] || 'B1';
  const confidence = computeAdaptiveConfidence(nextHistory, nextCounts);
  const shouldStop =
    nextHistory.length >= ADAPTIVE_CONFIG.maxAdaptiveQuestions ||
    (nextHistory.length >= ADAPTIVE_CONFIG.minAdaptiveQuestions &&
      (nextCounts[nextLevel] || 0) >= ADAPTIVE_CONFIG.minQuestionsPerDecidedLevel &&
      confidence >= ADAPTIVE_CONFIG.earlyStopConfidenceThreshold);

  return {
    nextSession: {
      ...session,
      currentLevel: nextLevel,
      askedIds: [...session.askedIds, question.id],
      history: nextHistory,
      levelCounts: nextCounts,
    },
    entry,
    confidence,
    shouldStop,
  };
}

function scoreAdaptiveHistory(history = []) {
  if (!history.length) return 35;
  const levelWeight = { A2: 1.0, B1: 1.35, B2: 1.75, C1: 2.15 };
  let earned = 0;
  let maxPossible = 0;

  for (const h of history) {
    const lw = levelWeight[h.level] || 1.3;
    const itemWeight = h.isFastGuess ? ADAPTIVE_CONFIG.fastGuessPenaltyWeight : 1.0;
    maxPossible += lw * itemWeight;
    if (h.isCorrect) {
      earned += lw * itemWeight;
    }
  }
  const rawPct = maxPossible > 0 ? (earned / maxPossible) * 100 : 35;
  // Adjust by average reached level in last 8 questions
  const recent = history.slice(-8);
  const avgLvlScore =
    recent.reduce((acc, h) => {
      const base = h.level === 'C1' ? 88 : h.level === 'B2' ? 72 : h.level === 'B1' ? 54 : 36;
      return acc + (h.isCorrect ? base + 8 : base - 10);
    }, 0) / Math.max(1, recent.length);

  return Math.min(98, Math.max(15, Math.round(rawPct * 0.45 + avgLvlScore * 0.55)));
}

function scoreChoiceList(answers = []) {
  if (!answers.length) return 40;
  const levelWeight = { A2: 1.0, B1: 1.35, B2: 1.7, C1: 2.1 };
  let earned = 0;
  let total = 0;
  for (const a of answers) {
    const w = (levelWeight[a.level] || 1.3) * (a.isFastGuess ? ADAPTIVE_CONFIG.fastGuessPenaltyWeight : 1);
    total += w;
    if (a.isCorrect) earned += w;
  }
  return total > 0 ? Math.min(98, Math.max(15, Math.round((earned / total) * 100))) : 40;
}

export function computeFinalPlacementResult({
  adaptiveHistory = [],
  readingAnswers = [],
  listeningAnswers = [],
  writingResults = [],
  speakingResults = [],
  skippedSections = [],
  levelUpTarget = null,
}) {
  const skipped = new Set(skippedSections);
  const gvScore = scoreAdaptiveHistory(adaptiveHistory);
  const readScore = scoreChoiceList(readingAnswers);
  const listenScore = scoreChoiceList(listeningAnswers);

  const writeScore =
    !skipped.has('writing') && writingResults.length > 0
      ? Math.round(
          writingResults.reduce((a, b) => a + Number(b.overallScore || 50), 0) /
            writingResults.length
        )
      : null;

  const speakScore =
    !skipped.has('speaking') && speakingResults.length > 0
      ? Math.round(
          speakingResults.reduce((a, b) => a + Number(b.overallScore || 50), 0) /
            speakingResults.length
        )
      : null;

  const sectionScores = {
    grammarVocab: gvScore,
    reading: readScore,
    listening: listenScore,
    writing: writeScore,
    speaking: speakScore,
  };

  // Weighted composite across completed sections
  const activeEntries = [
    ['grammarVocab', gvScore],
    ['reading', readScore],
    ['listening', listenScore],
    ...(writeScore !== null ? [['writing', writeScore]] : []),
    ...(speakScore !== null ? [['speaking', speakScore]] : []),
  ];

  let weightSum = 0;
  let weightedTotal = 0;
  for (const [k, val] of activeEntries) {
    const w = PLACEMENT_SECTION_WEIGHTS[k] || 0.2;
    weightSum += w;
    weightedTotal += val * w;
  }
  const compositeScore = weightSum > 0 ? Math.round(weightedTotal / weightSum) : gvScore;

  // Confidence calculation
  let confidenceScore = computeAdaptiveConfidence(adaptiveHistory);
  if (skipped.has('writing')) confidenceScore -= 12;
  if (skipped.has('speaking')) confidenceScore -= 12;
  const isPartialConfidence = skipped.has('writing') || skipped.has('speaking');
  confidenceScore = Math.max(32, Math.min(97, confidenceScore));

  // Inter-section gap check
  const sortedSections = [...activeEntries].sort((a, b) => b[1] - a[1]);
  const bestSec = sortedSections[0];
  const worstSec = sortedSections[sortedSections.length - 1];
  const bestCefr = scoreToCefr(bestSec[1]).cefr;
  const worstCefr = scoreToCefr(worstSec[1]).cefr;
  const cefrDiff = (LEVEL_NUM[bestCefr] || 3) - (LEVEL_NUM[worstCefr] || 3);
  const sectionGapNote =
    cefrDiff >= 2 || bestSec[1] - worstSec[1] >= 26
      ? `${SECTION_LABELS_TR[bestSec[0]]} (${bestCefr}) ile ${SECTION_LABELS_TR[worstSec[0]]} (${worstCefr}) arasında belirgin fark var; genel seviye ağırlıklı ortalamayla belirlendi.`
      : '';

  // Unified mistakes & categoryStats
  const categoryStats = {};
  const mistakes = [];
  const examSource = levelUpTarget?.to ? 'Seviye Atlama Sınavı' : 'Seviye Sınavı';

  const recordCat = (category, level, isError) => {
    const catKey = String(category || 'general').trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (!categoryStats[catKey]) {
      categoryStats[catKey] = { attempts: 0, errors: 0, levelBreakdown: {} };
    }
    categoryStats[catKey].attempts += 1;
    if (isError) categoryStats[catKey].errors += 1;
    const lvl = level || 'B1';
    if (!categoryStats[catKey].levelBreakdown[lvl]) {
      categoryStats[catKey].levelBreakdown[lvl] = { attempts: 0, errors: 0 };
    }
    categoryStats[catKey].levelBreakdown[lvl].attempts += 1;
    if (isError) categoryStats[catKey].levelBreakdown[lvl].errors += 1;
  };

  for (const h of adaptiveHistory) {
    recordCat(h.category, h.level, !h.isCorrect);
    if (!h.isCorrect) {
      mistakes.push({
        id: `ex_${h.id}_${mistakes.length}`,
        source: examSource,
        level: h.level,
        skill: h.skill,
        category: h.category,
        original: h.q,
        userAnswer: h.isDontKnow ? 'Bilmiyorum' : h.selectedOption,
        corrected: h.correct,
        explanation: h.trExplanation || '',
        createdAt: new Date().toISOString(),
      });
    }
  }

  for (const r of [...readingAnswers, ...listeningAnswers]) {
    recordCat(r.category, r.level, !r.isCorrect);
    if (!r.isCorrect) {
      mistakes.push({
        id: `ex_${r.id}_${mistakes.length}`,
        source: examSource,
        level: r.level,
        skill: r.skill,
        category: r.category,
        original: r.q,
        userAnswer: r.isDontKnow ? 'Bilmiyorum' : r.selectedOption,
        corrected: r.correct,
        explanation: r.trExplanation || '',
        createdAt: new Date().toISOString(),
      });
    }
  }

  for (const w of writingResults) {
    for (const m of w.mistakes || []) {
      recordCat(m.category || 'grammar_accuracy', w.cefrEstimate || 'B1', true);
      mistakes.push({
        id: `ex_wr_${mistakes.length}`,
        source: examSource,
        level: w.cefrEstimate || 'B1',
        skill: 'writing',
        category: m.category || 'grammar_accuracy',
        original: m.original || '',
        userAnswer: m.original || '',
        corrected: m.corrected || '',
        explanation: m.explanation || '',
        createdAt: new Date().toISOString(),
      });
    }
  }

  for (const s of speakingResults) {
    for (const m of s.mistakes || []) {
      recordCat(m.category || 'pronunciation', s.cefrEstimate || 'B1', true);
      mistakes.push({
        id: `ex_sp_${mistakes.length}`,
        source: examSource,
        level: s.cefrEstimate || 'B1',
        skill: 'speaking',
        category: m.category || 'pronunciation',
        original: m.original || s.transcript || '',
        userAnswer: m.original || '',
        corrected: m.corrected || '',
        explanation: m.explanation || '',
        createdAt: new Date().toISOString(),
      });
    }
  }

  // Skill baseline for the 4 Progress skill cards
  const vocabHist = adaptiveHistory.filter((h) => h.skill === 'vocabulary');
  const gramHist = adaptiveHistory.filter((h) => h.skill === 'grammar');
  const vocabBase = vocabHist.length ? scoreAdaptiveHistory(vocabHist) : gvScore;
  const gramBase =
    writeScore !== null
      ? Math.round((gramHist.length ? scoreAdaptiveHistory(gramHist) : gvScore) * 0.65 + writeScore * 0.35)
      : (gramHist.length ? scoreAdaptiveHistory(gramHist) : gvScore);
  const avgFluency =
    speakingResults.length > 0
      ? Math.round(speakingResults.reduce((a, b) => a + Number(b.fluencyScore || 50), 0) / speakingResults.length)
      : Math.round((listenScore + gvScore) * 0.45);
  const avgPron =
    speakingResults.length > 0
      ? Math.round(speakingResults.reduce((a, b) => a + Number(b.pronunciationScore || 50), 0) / speakingResults.length)
      : Math.round((listenScore + gvScore) * 0.45);

  const skillBaseline = {
    vocab: vocabBase,
    grammar: gramBase,
    fluency: avgFluency,
    pronunciation: avgPron,
  };

  const weakCategories = computeWeakCategoryList(categoryStats);

  // Final CEFR or Level-Up outcome
  let cefr = 'A1';
  let title = '';
  let nextCefr = 'A2';
  let remainingPct = 70;
  let passedLevelUp = null;

  if (levelUpTarget?.to) {
    const passed = compositeScore >= ADAPTIVE_CONFIG.levelUpPassThreshold;
    passedLevelUp = passed;
    cefr = passed ? levelUpTarget.to : levelUpTarget.from;
    const tierOrder = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
    const curIdx = tierOrder.indexOf(cefr);
    nextCefr = tierOrder[Math.min(tierOrder.length - 1, curIdx + 1)] || 'C1';
    remainingPct = passed
      ? Math.max(42, Math.min(86, Math.round(86 - (compositeScore - 60) * 1.1)))
      : Math.min(92, Math.max(25, 100 - compositeScore));
    title = passed
      ? `Tebrikler! ${levelUpTarget.to} Seviyesine Geçtin`
      : `${levelUpTarget.to} için %${ADAPTIVE_CONFIG.levelUpPassThreshold}+ Gerekli (Skorun: %${compositeScore})`;
  } else {
    const tier = scoreToCefr(compositeScore);
    cefr = tier.cefr;
    title = tier.title;
    nextCefr = tier.nextCefr;
    const nextRow = CEFR_THRESHOLDS.find((r) => r.cefr === nextCefr);
    const nextMin = nextRow ? nextRow.minScore : 100;
    const span = Math.max(12, nextMin - tier.minScore);
    remainingPct = Math.max(15, Math.min(90, Math.round(((nextMin - compositeScore) / span) * 100)));
  }

  return {
    schemaVersion: 2,
    cefr,
    title,
    nextCefr,
    remainingPct,
    passedLevelUp,
    compositeScore,
    confidenceScore,
    isPartialConfidence,
    skippedSections: Array.from(skipped),
    sectionScores,
    sectionCefrs: {
      grammarVocab: scoreToCefr(gvScore).cefr,
      reading: scoreToCefr(readScore).cefr,
      listening: scoreToCefr(listenScore).cefr,
      writing: writeScore !== null ? scoreToCefr(writeScore).cefr : null,
      speaking: speakScore !== null ? scoreToCefr(speakScore).cefr : null,
    },
    skillBaseline,
    strongArea: { key: bestSec[0], label: SECTION_LABELS_TR[bestSec[0]], score: bestSec[1], cefr: bestCefr },
    weakArea: { key: worstSec[0], label: SECTION_LABELS_TR[worstSec[0]], score: worstSec[1], cefr: worstCefr },
    sectionGapNote,
    categoryStats,
    weakCategories,
    mistakes,
    adaptiveQuestionsCount: adaptiveHistory.length,
    summary: `${adaptiveHistory.length} adaptif Gramer/Kelime sorusu ve 5 bölüm üzerinden %${confidenceScore} güvenle ${cefr} seviyesi belirlendi.`,
  };
}

export function computeWeakCategoryList(categoryStats = {}, limit = 10) {
  const rows = [];
  for (const [cat, stat] of Object.entries(categoryStats || {})) {
    const attempts = Number(stat?.attempts || 0);
    const errors = Number(stat?.errors || 0);
    if (attempts < ADAPTIVE_CONFIG.minCategoryAttemptsForWeakList || errors <= 0) continue;
    const errorRate = Math.round((errors / attempts) * 100);
    const recentBoost = Number(stat?.recentErrors || 0) * 0.35;
    const priorityScore = errors * 1.4 + (errors / attempts) * 3 + recentBoost;
    rows.push({
      category: cat,
      label: getCategoryLabelTr(cat),
      attempts,
      errors,
      accuracyPct: Math.max(0, 100 - errorRate),
      errorRate,
      levelBreakdown: stat?.levelBreakdown || {},
      priorityScore,
    });
  }
  return rows.sort((a, b) => b.priorityScore - a.priorityScore).slice(0, limit);
}

/**
 * Merges placement categoryStats with live telemetry mistakes for Pro users;
 * returns exam-only stats for free users, or { isLegacyV1: true } for v1 results without categoryStats.
 */
export function computeUnifiedWeakCategories({ placementState, telemetry, isPro = false }) {
  const hasV2Stats =
    placementState?.schemaVersion >= 2 &&
    placementState?.categoryStats &&
    Object.keys(placementState.categoryStats).length > 0;

  if (!hasV2Stats && placementState?.completed) {
    return { isLegacyV1: true, top3: [], allCategories: [] };
  }

  const merged = {};
  const baseStats = placementState?.categoryStats || {};
  for (const [cat, st] of Object.entries(baseStats)) {
    merged[cat] = {
      attempts: Number(st.attempts || 0),
      errors: Number(st.errors || 0),
      recentErrors: 0,
      levelBreakdown: { ...(st.levelBreakdown || {}) },
    };
  }

  if (isPro && telemetry) {
    const liveMistakes = [
      ...(telemetry.scenarioMistakes || []),
      ...(telemetry.quizMistakes || []),
      ...(telemetry.gapFillMistakes || []),
    ];
    liveMistakes.slice(0, 30).forEach((m, idx) => {
      const cat = String(m?.category || (m?.word ? 'topic_vocabulary' : 'grammar_accuracy'))
        .trim()
        .toLowerCase()
        .replace(/[\s-]+/g, '_');
      if (!merged[cat]) {
        merged[cat] = { attempts: 0, errors: 0, recentErrors: 0, levelBreakdown: {} };
      }
      merged[cat].attempts += 1;
      merged[cat].errors += 1;
      if (idx < 10) merged[cat].recentErrors += 1;
      const lvl = m?.level || 'B1';
      if (!merged[cat].levelBreakdown[lvl]) {
        merged[cat].levelBreakdown[lvl] = { attempts: 0, errors: 0 };
      }
      merged[cat].levelBreakdown[lvl].attempts += 1;
      merged[cat].levelBreakdown[lvl].errors += 1;
    });
  }

  const allCategories = computeWeakCategoryList(merged, 20);
  return {
    isLegacyV1: false,
    top3: allCategories.slice(0, 3),
    allCategories,
  };
}
