import { describe, expect, it } from 'vitest'
import { createGroqProvider } from '../groq.ts'

const KEY = 'gsk_provider_test'

function provider(status: number, body: unknown, headers: Record<string, string> = {}, options: { key: string | undefined } = { key: KEY }) {
  const { key } = options
  const calls: { url: string; init: RequestInit }[] = []
  const p = createGroqProvider({
    getKey: () => key,
    fetch: (async (url: string, init: RequestInit) => {
      calls.push({ url, init })
      return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers })
    }) as unknown as typeof fetch,
  })
  return { p, calls }
}

const req = { model: 'm', system: 'S', user: 'U', json: false, maxTokens: 10 }

describe('the Groq provider', () => {
  it('is not configured, and calls nothing, without a key', async () => {
    for (const key of [undefined, '', '  ']) {
      const { p, calls } = provider(200, {}, {}, { key })
      expect(p.configured()).toBe(false)
      expect((await p.chat(req)).ok).toBe(false)
      expect(calls).toHaveLength(0)
    }
  })

  it('posts an OpenAI compatible chat request to the Groq base URL', async () => {
    const { p, calls } = provider(200, { choices: [{ message: { content: 'hi' } }] })
    expect(await p.chat({ ...req, json: true })).toEqual({ ok: true, text: 'hi' })
    expect(calls[0]!.url).toBe('https://api.groq.com/openai/v1/chat/completions')
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe(`Bearer ${KEY}`)
    const body = JSON.parse(String(calls[0]!.init.body))
    expect(body).toMatchObject({ model: 'm', temperature: 0, max_completion_tokens: 10, stream: false, response_format: { type: 'json_object' } })
  })

  it('maps the provider answers to the interface', async () => {
    expect(await provider(429, '', { 'retry-after': '3' }).p.chat(req)).toEqual({ ok: false, reason: 'rate_limited', status: 429, retryAfter: '3' })
    expect(await provider(404, '').p.chat(req)).toMatchObject({ ok: false, reason: 'model_rejected' })
    expect(await provider(400, { error: { code: 'model_decommissioned' } }).p.chat(req)).toMatchObject({ ok: false, reason: 'model_rejected' })
    expect(await provider(400, { error: { code: 'invalid_request_error' } }).p.chat(req)).toMatchObject({ ok: false, reason: 'failed', status: 400 })
    expect(await provider(200, 'not json').p.chat(req)).toMatchObject({ ok: false, reason: 'failed' })
    expect(await provider(200, { choices: [] }).p.chat(req)).toMatchObject({ ok: false, reason: 'failed' })
  })

  it('never throws when the network fails', async () => {
    const p = createGroqProvider({
      getKey: () => KEY,
      fetch: (async () => {
        throw new TypeError('offline')
      }) as unknown as typeof fetch,
    })
    expect(await p.chat(req)).toEqual({ ok: false, reason: 'failed', status: 0 })
    expect(await p.transcribe({ model: 'w', audio: new Uint8Array(1), contentType: 'audio/webm', filename: 'v.webm' })).toEqual({ ok: false, reason: 'failed', status: 0 })
  })
})
