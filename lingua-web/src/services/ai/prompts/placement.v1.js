// src/services/ai/prompts/placement.v1.js - Versioned Prompts for Placement Exam & Progress Insights
export const PROMPT_VERSION = 'placement/1.0.0';

export function buildPlacementWritingPrompt({ taskPrompt, userText, targetLevel = 'B1' }) {
  return `You are a certified CEFR examiner evaluating an English writing sample (target level: ${targetLevel}).
Prompt: "${taskPrompt}"
User response: "${userText}"
Return ONLY valid JSON:
{ "cefr": "A1|A2|B1|B2|C1", "score": 0-100, "grammarScore": 0-100, "vocabScore": 0-100, "coherenceScore": 0-100, "feedback": "concise actionable Turkish feedback", "corrected": "polished natural version of the user's text", "mistakes": [{ "original": "...", "corrected": "...", "explanation": "..." }] }`;
}
