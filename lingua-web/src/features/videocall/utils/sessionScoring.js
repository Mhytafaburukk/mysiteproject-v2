// src/features/videocall/utils/sessionScoring.js - Pure Realistic Voice Session Scoring Engine
export function computeRealisticSessionScores({
  conversation = [],
  username = '',
  scenario = {},
  completedTaskCount = 0,
  allUserMistakes = [],
}) {
  const userTurns = (conversation || []).filter(
    (m) => m.sender === 'You' || (username && m.sender === username)
  );
  const turnsCount = userTurns.length;
  const totalTasks = Math.max(1, (scenario?.tasks || []).length || 4);
  const taskRatio = scenario?.isFreeTalk
    ? Math.min(1, turnsCount / 6)
    : Math.min(1, Number(completedTaskCount || 0) / totalTasks);

  const allTexts = userTurns
    .map((u) => String(u.content || '').replace(/^"|"$/g, '').trim())
    .filter(Boolean);
  const totalWords = allTexts.reduce(
    (acc, txt) => acc + txt.split(/\s+/).filter(Boolean).length,
    0
  );
  const avgWords = turnsCount > 0 ? totalWords / turnsCount : 0;

  if (turnsCount === 0) {
    return {
      turnsCount: 0,
      totalWords: 0,
      fluencyScore: 0,
      grammarScore: 0,
      idiomScore: 0,
      toneScore: 0,
      performanceDelta: -6,
      verdictNote: 'No sentences spoken in this session.',
    };
  }

  const turnDepthFactor = Math.min(1, turnsCount / 5);
  const lengthDepthFactor = Math.min(1, avgWords / 9);
  const participationFactor = turnDepthFactor * 0.6 + lengthDepthFactor * 0.4;

  const mistakesLen = (allUserMistakes || []).length;
  const mistakePenalty = Math.min(48, mistakesLen * 9);
  const rawFluency = Math.round(
    12 + participationFactor * 52 + taskRatio * 34 - mistakePenalty * 0.45
  );
  const rawGrammar = Math.round(
    14 + participationFactor * 58 + taskRatio * 26 - mistakePenalty
  );

  const joinedLower = allTexts.join(' ').toLowerCase();
  const idiomMatches = (
    joinedLower.match(
      /\b(actually|honestly|to be honest|work out|sort out|on the same page|break the bank|touch base|figure out|make the most|perspective|ideally|appreciate)\b/g
    ) || []
  ).length;

  const rawIdiom = Math.round(
    10 + participationFactor * 42 + Math.min(44, idiomMatches * 15)
  );
  const rawTone = Math.round((rawFluency + rawGrammar) / 2);

  const fluencyScore = Math.max(8, Math.min(98, rawFluency));
  const grammarScore = Math.max(8, Math.min(98, rawGrammar));
  const idiomScore = Math.max(8, Math.min(96, rawIdiom));
  const toneScore = Math.max(10, Math.min(98, rawTone));

  let performanceDelta = 0;
  if (turnsCount <= 1 || fluencyScore < 48) {
    performanceDelta = -6;
  } else if (turnsCount <= 2 || fluencyScore < 64 || grammarScore < 64 || mistakesLen >= 2) {
    performanceDelta = -2;
  } else if (fluencyScore >= 80 && grammarScore >= 80 && turnsCount >= 4 && mistakesLen === 0) {
    performanceDelta = +4;
  } else if (fluencyScore >= 68 && grammarScore >= 68) {
    performanceDelta = +2;
  } else {
    performanceDelta = -1;
  }

  const verdictNote =
    turnsCount <= 1
      ? `Only 1 sentence spoken (${totalWords} words). Early exit lowered your session fluency score (${fluencyScore}%) and increased distance to your next CEFR level.`
      : turnsCount <= 2
        ? `Short session (${turnsCount} turns, ${totalWords} words). Complete more dialogue turns to boost your fluency rating.`
        : `Evaluated across ${turnsCount} spoken turns (${totalWords} total words, avg ${avgWords.toFixed(1)} words/turn) with ${mistakesLen} grammar adjustments.`;

  return {
    turnsCount,
    totalWords,
    fluencyScore,
    grammarScore,
    idiomScore,
    toneScore,
    performanceDelta,
    verdictNote,
  };
}
