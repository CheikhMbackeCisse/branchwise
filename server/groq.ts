/**
 * Groq, through its OpenAI compatible endpoint. The only LlmProvider.
 *
 * The key is read here, on every call, through getKey. It goes into the
 * Authorization header of the upstream request and nowhere else: not into a
 * reply, not into a log line. This module writes no log at all.
 */
import type { ChatRequest, LlmProvider, ProviderReply, TranscriptionRequest } from './provider.ts'

export const GROQ_BASE_URL = 'https://api.groq.com/openai/v1'

/** The environment variable that holds the key. Server side only. */
export const GROQ_KEY_NAME = 'GROQ_API_KEY'

export interface GroqOptions {
  /** Read on every call. Empty or whitespace counts as absent. */
  readonly getKey: () => string | undefined
  readonly fetch?: typeof fetch
  readonly baseUrl?: string
  readonly timeoutMs?: number
}

/** Error codes Groq and OpenAI use when the model id itself is refused. */
const REJECTED_MODEL_CODES = new Set([
  'model_not_found',
  'model_decommissioned',
  'model_not_active',
  'model_permission_blocked_org',
  'model_permission_blocked_project',
])

function errorCode(text: string): string | undefined {
  try {
    const parsed = JSON.parse(text) as { error?: { code?: unknown } }
    return typeof parsed.error?.code === 'string' ? parsed.error.code : undefined
  } catch {
    return undefined
  }
}

export function createGroqProvider(options: GroqOptions): LlmProvider {
  const doFetch = options.fetch ?? fetch
  const base = options.baseUrl ?? GROQ_BASE_URL
  const timeoutMs = options.timeoutMs ?? 30_000
  const key = (): string | undefined => options.getKey()?.trim() || undefined

  async function post(path: string, body: BodyInit, contentType: string | undefined, read: (json: unknown) => string | undefined): Promise<ProviderReply> {
    const k = key()
    if (k === undefined) return { ok: false, reason: 'failed', status: 0 }
    let status = 0
    let text = ''
    let retryAfter: string | null = null
    try {
      const headers: Record<string, string> = { authorization: `Bearer ${k}` }
      if (contentType !== undefined) headers['content-type'] = contentType
      const res = await doFetch(`${base}${path}`, { method: 'POST', headers, body, signal: AbortSignal.timeout(timeoutMs) })
      status = res.status
      retryAfter = res.headers.get('retry-after')
      text = await res.text()
    } catch {
      return { ok: false, reason: 'failed', status: 0 }
    }
    if (status === 429) return { ok: false, reason: 'rate_limited', status, retryAfter }
    if (status !== 200) {
      const code = errorCode(text)
      const rejected = status === 404 || (code !== undefined && REJECTED_MODEL_CODES.has(code))
      return rejected ? { ok: false, reason: 'model_rejected', status } : { ok: false, reason: 'failed', status }
    }
    try {
      const out = read(JSON.parse(text))
      return out === undefined ? { ok: false, reason: 'failed', status } : { ok: true, text: out }
    } catch {
      return { ok: false, reason: 'failed', status }
    }
  }

  return {
    name: 'groq',
    configured: () => key() !== undefined,

    chat(req: ChatRequest) {
      const body = JSON.stringify({
        model: req.model,
        messages: [
          { role: 'system', content: req.system },
          { role: 'user', content: req.user },
        ],
        temperature: 0,
        reasoning_effort: 'low',
        max_completion_tokens: req.maxTokens,
        stream: false,
        ...(req.json ? { response_format: { type: 'json_object' } } : {}),
      })
      return post('/chat/completions', body, 'application/json', (json) => {
        const c = (json as { choices?: { message?: { content?: unknown } }[] }).choices?.[0]?.message?.content
        return typeof c === 'string' ? c : undefined
      })
    },

    transcribe(req: TranscriptionRequest) {
      const form = new FormData()
      form.append('file', new Blob([new Uint8Array(req.audio)], { type: req.contentType }), req.filename)
      form.append('model', req.model)
      form.append('response_format', 'json')
      form.append('temperature', '0')
      // No content-type: fetch writes the multipart boundary itself.
      return post('/audio/transcriptions', form, undefined, (json) => {
        const t = (json as { text?: unknown }).text
        return typeof t === 'string' ? t : ''
      })
    },
  }
}
