// Gemini key used by the sentence and level tools. Conversations do not use Gemini.
import { firebaseConfig } from '../../firebase.js';

export function getGeminiApiKey() {
  const envKey = String(process.env.EXPO_PUBLIC_PRO_GEMINI_API_KEY || '').trim();
  return envKey || firebaseConfig?.apiKey || '';
}
