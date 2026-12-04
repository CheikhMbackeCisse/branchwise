import { describe, expect, it } from 'vitest'
import { createHttpTransport } from '../transport'
import { startRecording, transcribe, voiceAvailable } from '../voice'
import { fakeTransport } from './fixtures'

const respond = (status: number, body: string, headers: Record<string, string> = {}) =>
  (async () => new Response(body, { status, headers })) as unknown as typeof fetch

describe('http transport', () => {
  it('maps each proxy answer to a failure the caller can act on', async () => {
    const cases: [number, string, string][] = [
      [503, 'nokey', 'nokey'],
      [429, 'busy', 'busy'],
      [413, 'toolarge', 'toolarge'],
      [422, 'invented', 'invented'],
      [502, 'failed', 'failed'],
      [404, '<html>', 'failed'],
    ]
    for (const [status, body, reason] of cases) {
      const t = createHttpTransport({ fetch: respond(status, body) })
      expect(await t.text('prose', 's', 'u')).toMatchObject({ ok: false, reason })
    }
  })

  it('reads the retry delay of a 429', async () => {
    const t = createHttpTransport({ fetch: respond(429, 'busy', { 'retry-after': '7' }) })
    expect(await t.text('prose', 's', 'u')).toEqual({ ok: false, reason: 'busy', retryAfterSeconds: 7 })
  })

  it('reports offline when the network is down, and never throws', async () => {
    const down = (async () => {
      throw new TypeError('fetch failed')
    }) as unknown as typeof fetch
    const t = createHttpTransport({ fetch: down })
    expect(await t.text('form', 's', 'u')).toEqual({ ok: false, reason: 'offline' })
    expect(await t.voice(new Blob(['x'], { type: 'audio/webm' }))).toEqual({ ok: false, reason: 'offline' })
    expect(await t.probe()).toEqual({ text: false, voice: false })
  })

  it('probes without sending any text', async () => {
    let seen: { url: string; method: string; body: unknown } | undefined
    const spy = (async (url: string, init: RequestInit) => {
      seen = { url, method: init.method ?? '', body: init.body }
      return new Response(JSON.stringify({ text: true, voice: true }), { status: 200 })
    }) as unknown as typeof fetch
    expect(await createHttpTransport({ fetch: spy }).probe()).toEqual({ text: true, voice: true })
    expect(seen).toEqual({ url: '/api/llm', method: 'GET', body: undefined })
  })

  it('treats a 503 probe and an HTML page as no model', async () => {
    expect(await createHttpTransport({ fetch: respond(503, 'nokey') }).probe()).toEqual({ text: false, voice: false })
    expect(await createHttpTransport({ fetch: respond(200, '<html>') }).probe()).toEqual({ text: false, voice: false })
  })

  it('sends only job, system and user, and reports a fallback model', async () => {
    let sent: unknown
    const spy = (async (_: string, init: RequestInit) => {
      sent = JSON.parse(String(init.body))
      return new Response(JSON.stringify({ text: 'hi', model: 'openai/gpt-oss-20b' }), { status: 200, headers: { 'x-llm-fallback': 'openai/gpt-oss-20b' } })
    }) as unknown as typeof fetch
    const r = await createHttpTransport({ fetch: spy }).text('form', 'S', 'U')
    expect(sent).toEqual({ job: 'form', system: 'S', user: 'U' })
    expect(r).toEqual({ ok: true, text: 'hi', model: 'openai/gpt-oss-20b', fellBack: true })
  })
})

describe('voice', () => {
  it('is available only when the proxy says so and the browser can record', async () => {
    const env = { mediaDevices: { getUserMedia: async () => ({}) as MediaStream }, MediaRecorder: class {} as unknown as typeof MediaRecorder }
    expect(await voiceAvailable(fakeTransport({ probe: { text: true, voice: true } }), env)).toBe(true)
    expect(await voiceAvailable(fakeTransport({ probe: { text: false, voice: false } }), env)).toBe(false)
    expect(await voiceAvailable(fakeTransport({ probe: { text: true, voice: true } }), {})).toBe(false)
    expect(await voiceAvailable(undefined, env)).toBe(false)
  })

  it('is hidden, not broken, when the probe throws', async () => {
    const env = { mediaDevices: { getUserMedia: async () => ({}) as MediaStream }, MediaRecorder: class {} as unknown as typeof MediaRecorder }
    const boom = { ...fakeTransport({}), probe: async () => Promise.reject(new Error('down')) }
    expect(await voiceAvailable(boom, env)).toBe(false)
  })

  it('returns the transcript as text and does nothing else with it', async () => {
    const t = fakeTransport({ voice: { ok: true, text: '  I owe fifteen thousand on a card.  ' } })
    expect(await transcribe(new Blob(['x']), t)).toEqual({ ok: true, text: 'I owe fifteen thousand on a card.' })
    expect(t.calls).toHaveLength(0)
  })

  it('says so in one line when the transcription fails or is empty', async () => {
    const down = await transcribe(new Blob(['x']), fakeTransport({ voice: { ok: false, reason: 'busy' } }))
    expect(down).toMatchObject({ ok: false, reason: 'busy' })
    const silent = await transcribe(new Blob(['x']), fakeTransport({ voice: { ok: true, text: ' ' } }))
    expect(silent).toMatchObject({ ok: false, note: 'Nothing was heard. Type it instead.' })
  })

  it('refuses to record where the browser cannot', async () => {
    await expect(startRecording({})).rejects.toThrow()
  })
})
