/**
 * The only place a model id is written. The provider address lives in
 * groq.ts. Provider: Groq, OpenAI compatible. Never add a second one
 * (steering/llm.md).
 */

/** The default text model. The prose job uses it, and both text jobs fall back to it. */
export const DEFAULT_MODEL = 'openai/gpt-oss-20b'

/**
 * Which model answers which job (steering/llm.md). The form job runs on the
 * larger model; splitting the two text jobs across two models doubles the
 * per minute budget of the free plan.
 */
export const MODELS = {
  form: 'openai/gpt-oss-120b',
  prose: DEFAULT_MODEL,
  voice: 'whisper-large-v3-turbo',
} as const

export type TextJob = 'form' | 'prose'

/** Used for both text jobs when a model id is rejected. The caller is told. */
export const FALLBACK_TEXT_MODEL = DEFAULT_MODEL
