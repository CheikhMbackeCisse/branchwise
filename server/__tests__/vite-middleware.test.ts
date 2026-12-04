/**
 * The real Vite dev server with the proxy plugin, and the real node:http adapter.
 * No key, so nothing here can reach the provider.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { AddressInfo } from 'node:net'
import { createServer as createViteServer, type ViteDevServer } from 'vite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createGroqProvider } from '../groq.ts'
import { createLlmHandler } from '../llm-handler.ts'
import { createNodeMiddleware } from '../node-adapter.ts'
import { llmProxy } from '../vite-plugin.ts'
import { DOMAINS, guaranteed, proseBody } from './helpers.ts'

const savedKey = process.env.GROQ_API_KEY

describe('vite dev middleware with no key', () => {
  let dir: string
  let vite: ViteDevServer
  let base: string
  const warnings: string[] = []

  beforeAll(async () => {
    // A key in the environment, even an empty one, wins over a key in a .env file.
    process.env.GROQ_API_KEY = ''
    dir = mkdtempSync(join(tmpdir(), 'llm-vite-'))
    writeFileSync(join(dir, 'index.html'), '<!doctype html><title>app</title>')
    writeFileSync(join(dir, '.env'), 'GROQ_API_KEY=gsk_from_a_file_that_must_not_win\n')
    vite = await createViteServer({
      root: dir,
      configFile: false,
      logLevel: 'silent',
      customLogger: { info() {}, warn: (m) => void warnings.push(m), warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false },
      plugins: [llmProxy()],
      server: { port: 0, host: '127.0.0.1' },
    })
    await vite.listen()
    const a = vite.httpServer!.address() as AddressInfo
    base = `http://127.0.0.1:${a.port}`
  })

  afterAll(async () => {
    await vite?.close()
    rmSync(dir, { recursive: true, force: true })
    if (savedKey === undefined) delete process.env.GROQ_API_KEY
    else process.env.GROQ_API_KEY = savedKey
  })

  it('starts, and says on the console that there is no key', () => {
    expect(warnings.join('\n')).toMatch(/GROQ_API_KEY is not set/)
  })

  it('answers 503 with the word nokey to a probe and to a job', async () => {
    const probe = await fetch(`${base}/api/llm`)
    expect([probe.status, await probe.text()]).toEqual([503, 'nokey'])
    const job = await fetch(`${base}/api/llm`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ job: 'form', system: 'S', user: 'U' }) })
    expect([job.status, await job.text()]).toEqual([503, 'nokey'])
    const voice = await fetch(`${base}/api/llm?job=voice`, { method: 'POST', headers: { 'content-type': 'audio/webm' }, body: new Uint8Array(8) })
    expect([voice.status, await voice.text()]).toEqual([503, 'nokey'])
  })

  it('leaves the rest of the app to Vite', async () => {
    const page = await fetch(`${base}/`)
    expect(page.status).toBe(200)
    expect(await page.text()).toContain('<title>app</title>')
  })
})

describe('node adapter', () => {
  let server: Server
  let base: string

  beforeAll(async () => {
    const handle = createLlmHandler({
      provider: createGroqProvider({
        getKey: () => 'gsk_x',
        fetch: (async () => new Response(JSON.stringify({ choices: [{ message: { content: 'hi' } }] }), { status: 200 })) as unknown as typeof fetch,
      }),
      domains: () => DOMAINS,
      warn: () => {},
    })
    const mw = createNodeMiddleware(handle)
    server = createServer((req, res) => mw(req, res))
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })
  afterAll(() => new Promise<void>((r) => server.close(() => r())))

  it('serves /api/llm and nothing else', async () => {
    const ok = await fetch(`${base}/api/llm`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(proseBody(guaranteed())) })
    expect(await ok.json()).toEqual({ text: 'hi', model: 'openai/gpt-oss-20b' })
    const free = await fetch(`${base}/api/llm`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ job: 'prose', system: 'S', user: 'U' }) })
    expect([free.status, await free.text()]).toEqual([400, 'badrequest'])
    expect((await fetch(`${base}/other`)).status).toBe(404)
  })

  it('refuses a body above the cap', async () => {
    const big = await fetch(`${base}/api/llm?job=voice`, { method: 'POST', headers: { 'content-type': 'audio/webm' }, body: new Uint8Array(5 * 1024 * 1024) }).catch(() => null)
    // either a clean 413 or a closed connection: never an answer from the provider
    if (big !== null) expect(big.status).toBe(413)
  })

  it('refuses a cross origin browser request', async () => {
    const r = await fetch(`${base}/api/llm`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://evil.example' }, body: '{}' })
    expect([r.status, await r.text()]).toEqual([403, 'origin'])
  })
})
