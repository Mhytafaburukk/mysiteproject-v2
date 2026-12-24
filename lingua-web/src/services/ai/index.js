// src/services/ai/index.js - Backward-Compatible Composed AI Service Facade
import { PROMPT_VERSION as CONVERSATION_PROMPT_VERSION } from './prompts/conversation.v2.js';
import { PROMPT_VERSION as WORD_TOOLS_PROMPT_VERSION } from './prompts/wordTools.v1.js';
import { PROMPT_VERSION as PLACEMENT_PROMPT_VERSION } from './prompts/placement.v1.js';
import {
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
  AICache,
  executeValidatedJson,
};

export const AI_PROMPT_VERSIONS = Object.freeze({
  conversation: CONVERSATION_PROMPT_VERSION,
  wordTools: WORD_TOOLS_PROMPT_VERSION,
  placement: PLACEMENT_PROMPT_VERSION,
});

export const AIService = {
  // Client methods (exact backward-compatible names)
  getAiProxyConfig,
  getAiProxyHeaders,
  _callGroqWhisperViaProxy: callGroqWhisperViaProxy,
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
