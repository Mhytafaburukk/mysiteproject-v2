// src/services/ai/schemas.js - Zod Schema Validation + 1 Retry + Safe Fallback for All JSON AI Calls
import { z } from 'zod';

/**
 * Strips markdown code fences and locates the first JSON object or array substring.
 */
export function extractJsonSubstring(rawText, expectArray = false) {
  const cleaned = String(rawText || '')
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();
  if (!cleaned) return null;
  const match = expectArray ? cleaned.match(/\[[\s\S]*\]/) : cleaned.match(/\{[\s\S]*\}/);
  return match ? match[0] : cleaned;
}

/**
 * Executes an AI call that returns JSON text, validates against a Zod schema,
 * retries up to `maxRetries` (default: 1) on invalid JSON / schema mismatch,
 * and falls back safely to `fallback` if all attempts fail.
 */
export async function executeValidatedJson({
  callFn,
  schema,
  fallback,
  expectArray = false,
  maxRetries = 1,
  label = 'ai_json',
}) {
  let lastError = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await callFn(attempt, lastError);
      if (res && res.quotaExceeded) {
        return { ok: false, quotaExceeded: true, detail: res.detail, data: fallback };
      }
      const rawText = typeof res === 'string' ? res : res?.content || '';
      if (!rawText) {
        lastError = `${label}: empty response`;
        continue;
      }
      const jsonStr = extractJsonSubstring(rawText, expectArray);
      if (!jsonStr) {
        lastError = `${label}: no JSON found`;
        continue;
      }
      const parsed = JSON.parse(jsonStr);
      const validated = schema.safeParse(parsed);
      if (validated.success) {
        return { ok: true, data: validated.data, attempts: attempt + 1 };
      }
      lastError = validated.error?.issues?.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') || 'schema mismatch';
    } catch (err) {
      lastError = err?.message || 'JSON parse failed';
    }
  }
  return { ok: false, data: fallback, error: lastError, usedFallback: true };
}

// ── Shared Sub-Schemas ──
export const MistakeSchema = z.object({
  original: z.string().default(''),
  corrected: z.string().default(''),
  explanation: z.string().default(''),
});

export const UpdatedTaskSchema = z.object({
  id: z.coerce.number().int(),
  description: z.string().min(1),
  hints: z.array(z.string()).default([]),
});

// 1. Roleplay turn JSON
export const RoleplayResponseSchema = z.object({
  userTranscript: z.string().optional().default(''),
  reply: z.string().min(1),
  completedTaskIds: z.array(z.coerce.number().int()).default([]),
  allTasksCompleted: z.boolean().default(false),
  userMistakes: z.array(MistakeSchema).default([]),
  updatedTasks: z.array(UpdatedTaskSchema).optional().default([]),
});

// 2. Custom Scenario Blueprint JSON
export const CustomScenarioBlueprintSchema = z.object({
  title: z.string().min(2),
  role: z.string().min(2),
  setting: z.string().min(2),
  difficulty: z.string().default('Intermediate'),
  initialReply: z.string().min(4),
  tasks: z
    .array(
      z.object({
        id: z.coerce.number().int(),
        description: z.string().min(2),
        hints: z.array(z.string()).default([]),
      })
    )
    .min(1),
});

// 3. Word Lookup JSON (matches WordLookupModal UI contract)
export const WordLookupSchema = z.object({
  meaning: z.string().min(1),
  partOfSpeech: z.string().optional().default(''),
  note: z.string().optional().default(''),
  examples: z
    .array(
      z.object({
        en: z.string().default(''),
        tr: z.string().default(''),
      })
    )
    .optional()
    .default([]),
});

// 4. Word Examples JSON (accepts string[] or { en, tr }[])
export const WordExamplesSchema = z.object({
  examples: z
    .array(
      z.union([
        z.string().min(3),
        z.object({ en: z.string().min(3), tr: z.string().optional().default('') }),
      ])
    )
    .min(1),
});

// 5. Custom Word Pack JSON
export const CustomWordPackSchema = z.object({
  words: z
    .array(
      z.object({
        word: z.string().min(1),
        meaning: z.string().min(1),
        example: z.string().optional().default(''),
        level: z.string().optional().default('B1'),
      })
    )
    .min(1),
});

// 6. Spoken Sentences Audit JSON
export const SentenceAuditSchema = z.object({
  mistakes: z.array(MistakeSchema).default([]),
});

// 7. Single Sentence Evaluation JSON
export const SentenceEvalSchema = z.object({
  isCorrect: z.boolean().default(false),
  score: z.coerce.number().min(0).max(100).default(70),
  feedback: z.string().default(''),
  betterVersion: z.string().optional().default(''),
  corrected: z.string().optional().default(''),
});

// 8. Quiz Words Array JSON
export const QuizWordsArraySchema = z
  .array(
    z.object({
      word: z.string().min(1),
      meaning: z.string().min(1),
      distractors: z.array(z.string()).optional().default([]),
      wrongOptions: z.array(z.string()).optional().default([]),
      example: z.string().optional().default(''),
    })
  )
  .min(1);

// 9. Gap-Fill Questions Array JSON
export const GapFillArraySchema = z
  .array(
    z.object({
      sentence: z.string().min(4),
      answer: z.string().min(1),
      options: z.array(z.string()).optional().default([]),
      distractors: z.array(z.string()).optional().default([]),
      hint: z.string().optional().default(''),
      translation: z.string().optional().default(''),
    })
  )
  .min(1);

// 10. Sentence Correction JSON
export const SentenceCorrectionSchema = z.object({
  hasMistake: z.boolean().default(false),
  corrected: z.string().optional().default(''),
  explanation: z.string().optional().default(''),
});

// 11. Daily Power Pack JSON
export const DailyPowerPackSchema = z.object({
  idiom: z.string().min(1),
  idiomTr: z.string().default(''),
  idiomEx: z.string().default(''),
  basicWord: z.string().default(''),
  powerWord: z.string().min(1),
  powerWordTr: z.string().default(''),
  powerWordEx: z.string().default(''),
  grammarTitle: z.string().default(''),
  grammarTip: z.string().default(''),
  grammarEx: z.string().min(1),
});

// 12. Placement Writing Evaluation JSON
export const PlacementWritingSchema = z.object({
  cefrEstimate: z.string().default('B1'),
  overallScore: z.coerce.number().min(15).max(100),
  subScores: z.object({
    grammarAccuracy: z.coerce.number().min(0).max(100).default(60),
    vocabularyRange: z.coerce.number().min(0).max(100).default(60),
    coherence: z.coerce.number().min(0).max(100).default(60),
    taskCompletion: z.coerce.number().min(0).max(100).default(60),
  }),
  mistakes: z
    .array(
      z.object({
        category: z.string().optional().default('grammar_accuracy'),
        skill: z.string().optional().default('writing'),
        original: z.string().default(''),
        corrected: z.string().default(''),
        explanation: z.string().default(''),
      })
    )
    .optional()
    .default([]),
});

// 13. Progress Insights JSON
export const ProgressInsightsSchema = z.object({
  headline: z.string().optional().default(''),
  summary: z.string().default(''),
  strengths: z.array(z.string()).default([]),
  focusAreas: z.array(z.string()).default([]),
  actionPlan: z.array(z.string()).optional().default([]),
});
