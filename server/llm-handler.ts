/**
 * The model proxy, independent of any server framework and of any provider.
 *
 * The browser calls /api/llm on its own origin. This handler accepts exactly
 * the two text operations of operations.ts, plus the voice note of
 * steering/llm.md, and hands them to an LlmProvider. The provider holds the
 * key; this file never sees it.
 *
 * Request bodies, prompts, transcripts and model answers are never logged.
 * The only log lines carry a job name, a model id and a status.
 *
 * One attempt at most is added to a failed call: either one retry after a 429
 * (after the delay the response header gives) or one call with the fallback
 * model when a model id is rejected. Never both, never more.
 *
 * Answers, as a status and one word:
 *   200  JSON { text, model } (form adds dropped)
 *   400  badrequest   not one of the operations
 *   403  origin       a browser request from another origin
 *   405  method
 *   413  toolarge
 *   415  badtype      voice that is not audio
 *   422  invented     prose that held a figure absent from the result
 *   429  busy         after the one retry, with retry-after when known
 *   502  failed
 *   503  nokey        the provider is not configured
 */
import { FALLBACK_TEXT_MODEL, MODELS, type TextJob } from './models.ts'
import type { DomainSpec } from './domains.ts'
import { checkFormReply, checkProseReply, recogniseForm, recogniseProse, type FormOperation, type ProseOperation } from './operations.ts'
import type { LlmProvider, ProviderReply } from './provider.ts'

export const MAX_JSON_BYTES = 32 * 1024
export const MAX_AUDIO_BYTES = 4 * 1024 * 1024
const MAX_FIELD_CHARS = 24_000

export interface LlmRequest {
  readonly method: string
  readonly query: URLSearchParams
  readonly contentType: string
  readonly body: Uint8Array
  /** Value of the Origin header, when the browser sent one. */
  readonly origin?: string | undefined
  /** Value of the Host header. */
  readonly host?: string | undefined
}

export interface LlmResponse {
  readonly status: number
  readonly headers: Readonly<Record<string, string>>
  readonly body: string
}

export interface LlmHandlerOptions {
  readonly provider: LlmProvider
  /** The shipped domain files. Read on every text request, so an edited file is picked up. */
  readonly domains: () => readonly DomainSpec[]
  readonly sleep?: (ms: number) => Promise<void>
  /** Receives short status lines only, never a body. */
  readonly warn?: (line: string) => void
  /** A 429 asking for a longer wait than this is not retried. */
  readonly maxRetryDelayMs?: number
}

const MAX_TOKENS: Readonly<Record<TextJob, number>> = { form: 2048, prose: 1024 }

function word(status: number, body: string, extra: Record<string, string> = {}): LlmResponse {
  return { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', ...extra }, body }
}

function json(status: number, value: unknown, extra: Record<string, string> = {}): LlmResponse {
  return { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra }, body: JSON.stringify(value) }
}

function retryDelayMs(header: string | null): number | null {
  if (header === null) return null
  const seconds = Number.parseFloat(header)
  if (!Number.isFinite(seconds) || seconds < 0) return null
  return Math.ceil(seconds * 1000)
}

function extensionFor(contentType: string): string {
  const type = contentType.split(';')[0]!.trim().toLowerCase()
  if (type.includes('webm')) return 'webm'
  if (type.includes('ogg')) return 'ogg'
  if (type.includes('mp4') || type.includes('m4a') || type.includes('aac')) return 'm4a'
  if (type.includes('mpeg') || type.includes('mp3')) return 'mp3'
  if (type.includes('wav')) return 'wav'
  if (type.includes('flac')) return 'flac'
  return 'webm'
}

export function createLlmHandler(options: LlmHandlerOptions): (req: LlmRequest) => Promise<LlmResponse> {
  const { provider } = options
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))
  const warn = options.warn ?? ((line: string) => console.warn(line))
  const maxRetryDelay = options.maxRetryDelayMs ?? 10_000

  /** The one extra attempt. A 429 waits and tries the same model again. A rejected model id tries the fallback. */
  async function withOneExtraAttempt(
    job: string,
    model: string,
    run: (model: string) => Promise<ProviderReply>,
    allowModelFallback: boolean,
  ): Promise<{ reply: ProviderReply; model: string; fellBack: boolean }> {
    let reply = await run(model)
    if (!reply.ok && reply.reason === 'rate_limited') {
      const delay = retryDelayMs(reply.retryAfter)
      if (delay !== null && delay <= maxRetryDelay) {
        await sleep(delay)
        reply = await run(model)
      }
      return { reply, model, fellBack: false }
    }
    if (!reply.ok && reply.reason === 'model_rejected' && allowModelFallback && model !== FALLBACK_TEXT_MODEL) {
      warn(`llm job=${job} model ${model} was rejected (status ${reply.status}), answering with ${FALLBACK_TEXT_MODEL}`)
      return { reply: await run(FALLBACK_TEXT_MODEL), model: FALLBACK_TEXT_MODEL, fellBack: true }
    }
    return { reply, model, fellBack: false }
  }

  function failure(job: string, reply: Exclude<ProviderReply, { ok: true }>): LlmResponse {
    warn(`llm job=${job} ${provider.name} status ${reply.status} ${reply.reason}`)
    if (reply.reason === 'rate_limited') {
      return word(429, 'busy', reply.retryAfter === null ? {} : { 'retry-after': reply.retryAfter })
    }
    return word(502, 'failed')
  }

  function recognise(job: TextJob, system: string, user: string): FormOperation | ProseOperation | null {
    const domains = options.domains()
    return job === 'form' ? recogniseForm(system, user, domains) : recogniseProse(system, user, domains)
  }

  async function text(req: LlmRequest): Promise<LlmResponse> {
    if (req.body.length > MAX_JSON_BYTES) return word(413, 'toolarge')
    let parsed: unknown
    try {
      parsed = JSON.parse(new TextDecoder().decode(req.body))
    } catch {
      return word(400, 'badrequest')
    }
    const p = parsed as { job?: unknown; system?: unknown; user?: unknown }
    if (p.job !== 'form' && p.job !== 'prose') return word(400, 'badrequest')
    if (typeof p.system !== 'string' || typeof p.user !== 'string') return word(400, 'badrequest')
    if (p.system.length > MAX_FIELD_CHARS || p.user.length > MAX_FIELD_CHARS) return word(413, 'toolarge')
    const job: TextJob = p.job
    const op = recognise(job, p.system, p.user)
    if (op === null) {
      warn(`llm job=${job} refused: not a ${job} operation`)
      return word(400, 'badrequest')
    }

    // Only the messages rebuilt from the checked parts are sent.
    const run = (model: string): Promise<ProviderReply> =>
      provider.chat({ model, system: op.system, user: op.user, json: job === 'form', maxTokens: MAX_TOKENS[job] })
    const out = await withOneExtraAttempt(job, MODELS[job], run, true)
    if (!out.reply.ok) return failure(job, out.reply)
    const extra: Record<string, string> = out.fellBack ? { 'x-llm-fallback': out.model } : {}

    if (op.job === 'form') {
      const checked = checkFormReply(op.domain, out.reply.text)
      if (checked === null) {
        warn(`llm job=form ${provider.name} answer was not a JSON object`)
        return word(502, 'failed')
      }
      return json(200, { text: JSON.stringify(checked.form), model: out.model, dropped: checked.dropped }, extra)
    }

    const verdict = checkProseReply(op, out.reply.text)
    if (!verdict.ok) {
      warn(`llm job=prose answer refused by the guard: ${verdict.reason}`)
      return word(422, 'invented', extra)
    }
    return json(200, { text: out.reply.text, model: out.model }, extra)
  }

  async function voice(req: LlmRequest): Promise<LlmResponse> {
    const type = req.contentType.split(';')[0]!.trim().toLowerCase()
    if (!type.startsWith('audio/') && type !== 'video/webm') return word(415, 'badtype')
    if (req.body.length === 0) return word(400, 'badrequest')
    if (req.body.length > MAX_AUDIO_BYTES) return word(413, 'toolarge')
    const filename = `voice.${extensionFor(req.contentType)}`
    const run = (model: string): Promise<ProviderReply> => provider.transcribe({ model, audio: req.body, contentType: type, filename })
    const out = await withOneExtraAttempt('voice', MODELS.voice, run, false)
    if (!out.reply.ok) return failure('voice', out.reply)
    return json(200, { text: out.reply.text })
  }

  return async function handle(req: LlmRequest): Promise<LlmResponse> {
    if (!provider.configured()) return word(503, 'nokey')
    if (req.origin !== undefined && req.host !== undefined) {
      let originHost = ''
      try {
        originHost = new URL(req.origin).host
      } catch {
        return word(403, 'origin')
      }
      if (originHost !== req.host) return word(403, 'origin')
    }
    if (req.method === 'GET') return json(200, { text: true, voice: true })
    if (req.method !== 'POST') return word(405, 'method')
    return req.query.get('job') === 'voice' ? voice(req) : text(req)
  }
}
