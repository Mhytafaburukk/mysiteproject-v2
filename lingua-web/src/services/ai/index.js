// src/services/ai/index.js - Backward-Compatible Composed AI Service Facade
import {
  CASUAL_CHAT_SYSTEM_PROMPT,
  PROMPT_VERSION as CASUAL_PROMPT_VERSION,
} from './prompts/casualChat.v1.js';
import {
  PROMPT_VERSION as ROLEPLAY_PROMPT_VERSION,
  buildRemainingTasksText,
  buildRoleplaySystemPrompt,
  sanitizeSirRepetition,
} from './prompts/roleplay.v1.js';
import { PROMPT_VERSION as WORD_TOOLS_PROMPT_VERSION } from './prompts/wordTools.v1.js';
import { PROMPT_VERSION as PLACEMENT_PROMPT_VERSION } from './prompts/placement.v1.js';
import {
  callGeminiViaProxy,
  callGroqWhisperViaProxy,
  fetchPracticeTrialStatusViaProxy,
  getAiProxyConfig,
  getAiProxyHeaders,
} from './clients/proxy.js';
import {
  callGroqChatRaw,
  getGroqApiKey,
  getGroqApiKeys,
  getGroqChatModels,
  testGroqApiKey,
} from './clients/groq.js';
import { getGeminiApiKey } from './clients/gemini.js';
import { roleplayFeatures } from './features/roleplay.js';
import { wordgenFeatures } from './features/wordgen.js';
import { sentenceCheckFeatures } from './features/sentenceCheck.js';
import { placementFeatures } from './features/placement.js';
import AICache from './cache.js';
import { executeValidatedJson } from './schemas.js';

export {
  CASUAL_CHAT_SYSTEM_PROMPT,
  sanitizeSirRepetition,
  buildRemainingTasksText,
  buildRoleplaySystemPrompt,
  AICache,
  executeValidatedJson,
};

export const AI_PROMPT_VERSIONS = Object.freeze({
  casualChat: CASUAL_PROMPT_VERSION,
  roleplay: ROLEPLAY_PROMPT_VERSION,
  wordTools: WORD_TOOLS_PROMPT_VERSION,
  placement: PLACEMENT_PROMPT_VERSION,
});

export const AIService = {
  // Client methods (exact backward-compatible names)
  getAiProxyConfig,
  getAiProxyHeaders,
  _callGroqWhisperViaProxy: callGroqWhisperViaProxy,
  _callGeminiViaProxy: callGeminiViaProxy,
  fetchPracticeTrialStatus: fetchPracticeTrialStatusViaProxy,
  getGroqApiKeys,
  getGroqApiKey,
  testGroqApiKey,
  _getGroqChatModels: getGroqChatModels,
  _callGroqChatRaw: callGroqChatRaw,
  getGeminiApiKey,

  // Modular Feature Domains
  ...roleplayFeatures,
  ...wordgenFeatures,
  ...sentenceCheckFeatures,
  ...placementFeatures,

  // Utilities
  cache: AICache,
  promptVersions: AI_PROMPT_VERSIONS,
};

export default AIService;
