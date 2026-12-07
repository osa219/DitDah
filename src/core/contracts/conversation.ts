/**
 * Transport-agnostic contract for conversational Morse AI partners.
 * Supports free-tier BYOK cloud APIs, local OpenAI-compatible servers,
 * and a zero-key offline bot behind a single interface.
 */

export type LLMProviderKind =
  | 'gemini'
  | 'groq'
  | 'openrouter'
  | 'ollama'
  | 'lmstudio'
  | 'offline-bot';

export interface LLMProviderPreset {
  kind: LLMProviderKind;
  label: string;
  requiresApiKey: boolean;
  defaultBaseUrl: string;
  defaultModel: string;
  notes: string;
}

export interface LLMProviderConfig {
  kind: LLMProviderKind;
  displayName: string;
  baseUrl?: string;
  model: string;
  apiKey?: string;
  temperature?: number;
  maxTokens?: number;
}

export interface ConversationPersona {
  id: string;
  name: string;
  role: string;
  systemPrompt: string;
  flavorTags?: string[];
}

export interface ConversationMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  /** Raw decoded hand-keyed text prior to sympathetic interpretation, if any. */
  rawKeyedText?: string;
  timestampMs: number;
}

export interface ConversationContext {
  unlockedCharacters: string[];
  characterWpm: number;
  effectiveWpm: number;
  maxWords: number;
  persona: ConversationPersona;
  history: ConversationMessage[];
}

export interface LLMReply {
  text: string;
  provider: LLMProviderKind;
  model: string;
  latencyMs?: number;
  constrainedToVocabulary?: boolean;
}

export interface ILLMProvider {
  readonly kind: LLMProviderKind;
  readonly label: string;
  isConfigured(): boolean;
  generateReply(
    userMessage: string,
    context: ConversationContext,
    signal?: AbortSignal,
  ): Promise<LLMReply>;
}

export const CLOUD_BYOK_PRESETS: readonly LLMProviderPreset[] = [
  {
    kind: 'gemini',
    label: 'Google Gemini (Free Tier BYOK)',
    requiresApiKey: true,
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-2.5-flash',
    notes: 'Free-tier API key stored locally in your browser or desktop app data.',
  },
  {
    kind: 'groq',
    label: 'Groq (Free Tier BYOK)',
    requiresApiKey: true,
    defaultBaseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.1-8b-instant',
    notes: 'Low-latency OpenAI-compatible inference using a local API key.',
  },
  {
    kind: 'openrouter',
    label: 'OpenRouter (Free Models BYOK)',
    requiresApiKey: true,
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'meta-llama/llama-3.2-3b-instruct:free',
    notes: 'Routes to free community endpoints with your own OpenRouter key.',
  },
] as const;

export const LOCAL_PRESETS: readonly LLMProviderPreset[] = [
  {
    kind: 'ollama',
    label: 'Ollama (Local)',
    requiresApiKey: false,
    defaultBaseUrl: 'http://localhost:11434/v1',
    defaultModel: 'llama3.2:3b',
    notes: 'Local OpenAI-compatible endpoint running on this machine.',
  },
  {
    kind: 'lmstudio',
    label: 'LM Studio (Local)',
    requiresApiKey: false,
    defaultBaseUrl: 'http://localhost:1234/v1',
    defaultModel: 'local-model',
    notes: 'Local OpenAI-compatible server managed by LM Studio.',
  },
  {
    kind: 'offline-bot',
    label: 'Offline Telegraph Bot',
    requiresApiKey: false,
    defaultBaseUrl: '',
    defaultModel: 'builtin-rule-bot',
    notes: 'Built-in deterministic telegraph responder requiring no network or key.',
  },
] as const;
