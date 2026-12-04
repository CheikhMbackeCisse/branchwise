/**
 * A real `vite build` of a small app with the offline plugin and the model
 * proxy plugin, then the built sw.js run against that output: once online to
 * install, then with the network off.
 *
 * The app stands in for ui/: an index page, the self hosted fonts from
 * public/, a module Web Worker (where the engine runs), a lazy chunk and a
 * JSON artefact. The domain files come from domains/.
 */
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { llmProxy } from '../../server/vite-plugin.ts'
import { manifestFor, offlineCache, REGISTER_FILE, serviceWorkerSource, SW_FILE } from '../plugin.ts'
import { loadServiceWorker, networkServing, ORIGIN, type Scope } from './fake-scope.ts'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const PUBLIC = join(ROOT, 'public')
const DOMAINS = join(ROOT, 'domains')
const CANARY_ENV = 'gsk_canary_from_the_environment_0123456789'
const CANARY_FILE = 'gsk_canary_from_a_dotenv_file_0123456789'

let dir: string
let dist: string
const savedKey = process.env.GROQ_API_KEY

async function buildApp(outDir: string): Promise<void> {
  await build({
    root: dir,
    configFile: false,
    logLevel: 'silent',
    publicDir: PUBLIC,
    plugins: [offlineCache(), llmProxy()],
    build: { outDir, emptyOutDir: true },
  })
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'bw-offline-'))
  dist = join(dir, 'dist')
  mkdirSync(join(dir, 'src'))
  writeFileSync(join(dir, '.env'), `GROQ_API_KEY=${CANARY_FILE}\n`)
  process.env.GROQ_API_KEY = CANARY_ENV
  writeFileSync(
    join(dir, 'index.html'),
    '<!doctype html><html><head><title>app</title><link rel="stylesheet" href="/fonts/ibm-plex.css"></head><body><script type="module" src="/src/main.js"></script></body></html>',
  )
  writeFileSync(
    join(dir, 'src', 'main.js'),
    [
      "import artefact from './sample.json'",
      "const worker = new Worker(new URL('./engine-worker.js', import.meta.url), { type: 'module' })",
      'worker.postMessage(artefact)',
      "document.title = String(import.meta.env.GROQ_API_KEY) + String(import.meta.env.VITE_GROQ_API_KEY)",
      "addEventListener('click', () => import('./lazy.js'))",
    ].join('\n'),
  )
  writeFileSync(join(dir, 'src', 'engine-worker.js'), 'self.onmessage = (e) => self.postMessage(e.data)\n')
  writeFileSync(join(dir, 'src', 'lazy.js'), 'export const lazy = 1\n')
  writeFileSync(join(dir, 'src', 'sample.json'), JSON.stringify({ table: Array.from({ length: 2000 }, (_, i) => i) }))
  await buildApp(dist)
}, 120_000)

afterAll(() => {
  rmSync(dir, { recursive: true, force: true })
  if (savedKey === undefined) delete process.env.GROQ_API_KEY
  else process.env.GROQ_API_KEY = savedKey
})

function allFiles(d: string, prefix = ''): string[] {
  return readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? allFiles(join(d, e.name), `${prefix}${e.name}/`) : [`${prefix}${e.name}`]))
}

async function installed(): Promise<Scope> {
  const scope = loadServiceWorker(readFileSync(join(dist, SW_FILE), 'utf8'), networkServing(dist))
  await scope.install()
  await scope.activate()
  return scope
}

describe('the build', () => {
  it('writes sw.js, the registration script and every domain file, and links the script from index.html', () => {
    const files = allFiles(dist)
    expect(files).toContain(SW_FILE)
    expect(files).toContain(REGISTER_FILE)
    for (const name of readdirSync(DOMAINS).filter((n) => n.endsWith('.json'))) {
      expect(readFileSync(join(dist, 'domains', name))).toEqual(readFileSync(join(DOMAINS, name)))
    }
    expect(readFileSync(join(dist, 'index.html'), 'utf8')).toContain(`<script src="/${REGISTER_FILE}" defer></script>`)
  })

  it('lists every built file but the worker itself, fonts and the engine worker chunk included', () => {
    const manifest = manifestFor(dist)
    expect(manifest.files).toEqual(allFiles(dist).filter((f) => f !== SW_FILE).sort())
    expect(manifest.files.filter((f) => f.startsWith('fonts/') && f.endsWith('.woff2')).length).toBeGreaterThanOrEqual(14)
    expect(manifest.files).toContain('fonts/ibm-plex.css')
    expect(manifest.files.some((f) => /^assets\/engine-worker-.+\.js$/.test(f))).toBe(true)
    expect(readFileSync(join(dist, SW_FILE), 'utf8')).toContain(JSON.stringify(manifest))
  })

  it('carries no key and no provider address, whether the key came from the environment or from .env', () => {
    for (const f of allFiles(dist)) {
      const text = readFileSync(join(dist, f)).toString('latin1')
      expect(text, f).not.toContain(CANARY_ENV)
      expect(text, f).not.toContain(CANARY_FILE)
      expect(text, f).not.toContain('gsk_')
      expect(text, f).not.toContain('api.groq.com')
    }
  })

  it('gives the same version for the same files, and a new one when a file changes', async () => {
    const again = join(dir, 'dist-again')
    await buildApp(again)
    expect(manifestFor(again)).toEqual(manifestFor(dist))
    writeFileSync(join(again, 'fonts', 'ibm-plex.css'), '/* changed */')
    expect(manifestFor(again).version).not.toBe(manifestFor(dist).version)
    expect(serviceWorkerSource(manifestFor(again))).not.toBe(serviceWorkerSource(manifestFor(dist)))
  }, 120_000)

  it('does nothing in dev, where a worker would serve stale modules', () => {
    expect(offlineCache().apply).toBe('build')
  })
})

describe('with the network on, installing', () => {
  it('fetches each listed file once, bypassing the HTTP cache, and stores all of them', async () => {
    const scope = await installed()
    const manifest = manifestFor(dist)
    expect(scope.network.calls.sort()).toEqual(manifest.files.map((f) => `${ORIGIN}/${f}`).sort())
    const [name, ...others] = await scope.caches.keys()
    expect(others).toEqual([])
    expect(name).toBe(`branchwise-precache-${manifest.version}`)
    expect((await scope.caches.open(name!)).entries.size).toBe(manifest.files.length)
    expect(scope.claimed()).toBe(1)
  })

  it('is all or nothing: one failed file fails the install and leaves no partial cache', async () => {
    const network = networkServing(dist)
    network.status.set('fonts/ibm-plex.css', 500)
    const scope = loadServiceWorker(readFileSync(join(dist, SW_FILE), 'utf8'), network)
    await expect(scope.install()).rejects.toThrow(/fonts\/ibm-plex\.css answered 500/)
    expect(await scope.caches.keys()).toEqual([])
  })

  it('stores a redirected index.html without its redirect, so it can answer a navigation', async () => {
    const network = networkServing(dist)
    network.redirected.add('index.html')
    const scope = loadServiceWorker(readFileSync(join(dist, SW_FILE), 'utf8'), network)
    await scope.install()
    network.online = false
    const page = await scope.request('/', { mode: 'navigate' })
    expect(page).not.toBe('passthrough')
    expect((page as Response).redirected).toBe(false)
  })

  it('removes the caches of older builds on activate, and leaves caches it does not own', async () => {
    const network = networkServing(dist)
    const scope = loadServiceWorker(readFileSync(join(dist, SW_FILE), 'utf8'), network)
    await scope.caches.open('branchwise-precache-0000000000000000')
    await scope.caches.open('someone-else')
    await scope.install()
    await scope.activate()
    expect((await scope.caches.keys()).sort()).toEqual([`branchwise-precache-${manifestFor(dist).version}`, 'someone-else'].sort())
  })
})

describe('with the network off, after the first load', () => {
  it('serves every built file from the cache, byte for byte, without one network call', async () => {
    const scope = await installed()
    scope.network.online = false
    scope.network.calls.length = 0
    for (const f of manifestFor(dist).files) {
      const r = await scope.request(`/${f}`)
      expect(r, f).not.toBe('passthrough')
      expect(Buffer.from(await (r as Response).arrayBuffer()), f).toEqual(readFileSync(join(dist, f)))
    }
    expect(scope.network.calls).toEqual([])
  })

  it('opens the app at any address inside the scope', async () => {
    const scope = await installed()
    scope.network.online = false
    const index = readFileSync(join(dist, 'index.html'), 'utf8')
    for (const path of ['/', '/index.html', '/workspace/42', '/?sample=1']) {
      const r = await scope.request(path, { mode: 'navigate' })
      expect(r, path).not.toBe('passthrough')
      expect(await (r as Response).text(), path).toBe(index)
    }
  })

  it('serves the domain files and the fonts as shipped', async () => {
    const scope = await installed()
    scope.network.online = false
    for (const name of readdirSync(DOMAINS).filter((n) => n.endsWith('.json'))) {
      const r = (await scope.request(`/domains/${name}`)) as Response
      expect(Buffer.from(await r.arrayBuffer())).toEqual(readFileSync(join(DOMAINS, name)))
    }
    for (const name of readdirSync(join(PUBLIC, 'fonts'))) {
      const r = (await scope.request(`/fonts/${name}`)) as Response
      expect(Buffer.from(await r.arrayBuffer()), name).toEqual(readFileSync(join(PUBLIC, 'fonts', name)))
    }
  })

  it('never answers the model proxy from the cache, nor stores it', async () => {
    const scope = await installed()
    const cases = [
      ['/api/llm', 'GET', 'cors'],
      ['/api/llm', 'POST', 'cors'],
      ['/api/llm?job=voice', 'POST', 'cors'],
      ['/api/anything', 'GET', 'cors'],
      // opened in a tab: still the network, never the app shell
      ['/api/llm', 'GET', 'navigate'],
    ] as const
    for (const [path, method, mode] of cases) {
      expect(await scope.request(path, { method, mode }), `${method} ${mode} ${path}`).toBe('passthrough')
    }
    const cached = [...(await scope.caches.open((await scope.caches.keys())[0]!)).entries.keys()]
    expect(cached.filter((u) => u.includes('/api/'))).toEqual([])
  })

  it('leaves other origins and other methods to the browser', async () => {
    const scope = await installed()
    expect(await scope.request('/index.html', { method: 'POST' })).toBe('passthrough')
    expect(await scope.request('/fonts/ibm-plex.css', { origin: 'https://elsewhere.test' })).toBe('passthrough')
    expect(await scope.request('/not-built.js')).toBe('passthrough')
  })
})
