/**
 * The client side of /api/llm. The browser never sees the key and never talks
 * to the provider. Every call resolves, none throws: a failure is a value, and
 * the caller falls back to the offline path.
 *
 * No retry here. The proxy makes the one allowed extra attempt.
 */
export type TextJob = 'form' | 'prose'

/** 'invented' is the proxy's 422: the prose held a figure that is not in the result, and the guard dropped it. */
export type LlmFailure = 'nokey' | 'offline' | 'busy' | 'failed' | 'toolarge' | 'invented'

export type LlmReply =
  | { readonly ok: true; readonly text: string; readonly model?: string; readonly fellBack?: boolean }
  | { readonly ok: false; readonly reason: LlmFailure; readonly retryAfterSeconds?: number }

export interface Availability {
  readonly text: boolean
  readonly voice: boolean
}

export interface LlmTransport {
  probe(): Promise<Availability>
  text(job: TextJob, system: string, user: string): Promise<LlmReply>
  voice(audio: Blob): Promise<LlmReply>
}

export interface HttpTransportOptions {
  readonly endpoint?: string
  readonly fetch?: typeof fetch
  readonly timeoutMs?: number
}

export const OFF: Availability = { text: false, voice: false }

function failureFor(status: number, retryAfter: string | null): LlmReply {
  if (status === 503) return { ok: false, reason: 'nokey' }
  if (status === 429) {
    const seconds = retryAfter === null ? Number.NaN : Number.parseFloat(retryAfter)
    return Number.isFinite(seconds) ? { ok: false, reason: 'busy', retryAfterSeconds: seconds } : { ok: false, reason: 'busy' }
  }
  if (status === 413) return { ok: false, reason: 'toolarge' }
  if (status === 422) return { ok: false, reason: 'invented' }
  return { ok: false, reason: 'failed' }
}

export function createHttpTransport(options: HttpTransportOptions = {}): LlmTransport {
  const endpoint = options.endpoint ?? '/api/llm'
  const timeoutMs = options.timeoutMs ?? 30_000

  const call = async (url: string, init: RequestInit, ms: number): Promise<Response | null> => {
    try {
      const doFetch = options.fetch ?? fetch
      return await doFetch(url, { ...init, signal: AbortSignal.timeout(ms) })
    } catch {
      return null
    }
  }

  const read = async (res: Response | null): Promise<LlmReply> => {
    if (res === null) return { ok: false, reason: 'offline' }
    if (!res.ok) return failureFor(res.status, res.headers.get('retry-after'))
    try {
      const body = (await res.json()) as { text?: unknown; model?: unknown }
      if (typeof body.text !== 'string') return { ok: false, reason: 'failed' }
      const fellBack = res.headers.get('x-llm-fallback') !== null
      return { ok: true, text: body.text, ...(typeof body.model === 'string' ? { model: body.model } : {}), ...(fellBack ? { fellBack } : {}) }
    } catch {
      return { ok: false, reason: 'failed' }
    }
  }

  return {
    async probe() {
      const res = await call(endpoint, { method: 'GET', cache: 'no-store' }, 4000)
      if (res === null || !res.ok) return OFF
      try {
        const body = (await res.json()) as { text?: unknown; voice?: unknown }
        return { text: body.text === true, voice: body.voice === true }
      } catch {
        return OFF
      }
    },
    async text(job, system, user) {
      const res = await call(
        endpoint,
        { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ job, system, user }) },
        timeoutMs,
      )
      return read(res)
    },
    async voice(audio) {
      const res = await call(
        `${endpoint}?job=voice`,
        { method: 'POST', headers: { 'content-type': audio.type || 'audio/webm' }, body: audio },
        timeoutMs,
      )
      return read(res)
    },
  }
}

/** One line for the screen, the same wording for every job. */
export function offlineNote(reason: LlmFailure, whatNext: string): string {
  switch (reason) {
    case 'busy':
      return `The model is busy. ${whatNext}`
    case 'toolarge':
      return `That is too long for the model. ${whatNext}`
    case 'invented':
      return `The model wrote a figure that is not in the result, so its text was discarded. ${whatNext}`
    case 'failed':
      return `The model did not answer. ${whatNext}`
    case 'nokey':
    case 'offline':
      return `The model is off. ${whatNext}`
  }
}
