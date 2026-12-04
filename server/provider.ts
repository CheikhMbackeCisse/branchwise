/**
 * The one interface between the proxy and a model provider. The handler knows
 * only this; groq.ts is the one implementation. Swapping the provider means
 * writing another implementation of this interface and nothing else.
 *
 * A provider never logs and never throws. Every failure is a value.
 */

export interface ChatRequest {
  readonly model: string
  readonly system: string
  readonly user: string
  /** Ask for a single JSON object. */
  readonly json: boolean
  readonly maxTokens: number
}

export interface TranscriptionRequest {
  readonly model: string
  readonly audio: Uint8Array
  /** The audio MIME type, e.g. "audio/webm". */
  readonly contentType: string
  readonly filename: string
}

export type ProviderReply =
  | { readonly ok: true; readonly text: string }
  /** retryAfter is the provider's Retry-After header as sent, in seconds, or null. */
  | { readonly ok: false; readonly reason: 'rate_limited'; readonly status: number; readonly retryAfter: string | null }
  /** The model id was refused: unknown, decommissioned or not allowed. */
  | { readonly ok: false; readonly reason: 'model_rejected'; readonly status: number }
  /** Anything else. Status 0 means no answer at all: network, timeout, abort. */
  | { readonly ok: false; readonly reason: 'failed'; readonly status: number }

export interface LlmProvider {
  /** Short name for log lines. */
  readonly name: string
  /** False when the provider cannot be called at all, for example with no key. Read on every request. */
  configured(): boolean
  chat(req: ChatRequest): Promise<ProviderReply>
  transcribe(req: TranscriptionRequest): Promise<ProviderReply>
}
