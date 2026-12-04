/**
 * Offline after the first load (requirement 8.1).
 *
 * A Vite build plugin, with no dependency beyond Vite. Add it to vite.config.ts:
 *   import { offlineCache } from './service-worker/plugin'
 *   export default defineConfig({ plugins: [offlineCache(), llmProxy()] })
 *
 * On `vite build` it:
 *   - copies every domains/*.json file into the build as domains/<name>.json,
 *   - adds register-sw.js and a script tag for it to index.html,
 *   - once everything is written, lists every file of the output directory
 *     (the app, the engine worker chunk, the domain files, the fonts from
 *     public/, the sample artefacts) and writes sw.js from service-worker/sw.js
 *     with that list and a version made of the files' hashes.
 *
 * Nothing runs in dev: a service worker would serve stale modules under HMR.
 * Use `vite build && vite preview` to try it.
 */
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin, ResolvedConfig } from 'vite'

export const SW_FILE = 'sw.js'
export const REGISTER_FILE = 'register-sw.js'
const TEMPLATE_PATH = fileURLToPath(new URL('./sw.js', import.meta.url))
const TOKEN = 'self.__PRECACHE_MANIFEST__'
const DEFAULT_DOMAINS_DIR = fileURLToPath(new URL('../domains/', import.meta.url))

/** Files in the output that are never precached: the worker itself, source maps, dotfiles, host config. */
const EXCLUDED = (path: string): boolean =>
  path === SW_FILE || path.endsWith('.map') || path.split('/').some((p) => p.startsWith('.')) || /^(_headers|_redirects|_routes\.json)$/.test(path)

export interface PrecacheManifest {
  /** Changes whenever any precached file's content or name changes. */
  readonly version: string
  /** Paths relative to the service worker's scope, sorted. */
  readonly files: readonly string[]
}

export interface OfflineCacheOptions {
  /** Where the domain files are. Defaults to the repository's domains/. */
  readonly domainsDir?: string
}

const REGISTER_SOURCE = `/* Registers the offline cache. Written by service-worker/plugin.ts. */
(function () {
  if (!('serviceWorker' in navigator) || !document.currentScript) return
  var url = new URL('${SW_FILE}', document.currentScript.src)
  addEventListener('load', function () {
    navigator.serviceWorker.register(url).catch(function (error) {
      console.warn('The offline cache could not be installed. The app needs the network.', error)
    })
  })
})()
`

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    return statSync(p).isDirectory() ? walk(p) : [p]
  })
}

/** The precache list of a written build directory. Deterministic: same files, same manifest. */
export function manifestFor(outDir: string): PrecacheManifest {
  const files = walk(outDir)
    .map((p) => relative(outDir, p).split(sep).join('/'))
    .filter((p) => !EXCLUDED(p))
    .sort()
  const hash = createHash('sha256')
  for (const f of files) hash.update(`${f}\n${createHash('sha256').update(readFileSync(join(outDir, f))).digest('hex')}\n`)
  return { version: hash.digest('hex').slice(0, 16), files }
}

/** The service worker source for a manifest. */
export function serviceWorkerSource(manifest: PrecacheManifest): string {
  const template = readFileSync(TEMPLATE_PATH, 'utf8')
  if (template.split(TOKEN).length !== 2) throw new Error(`${TEMPLATE_PATH} must contain ${TOKEN} exactly once`)
  return template.replace(TOKEN, JSON.stringify(manifest))
}

export function offlineCache(options: OfflineCacheOptions = {}): Plugin {
  const domainsDir = options.domainsDir ?? DEFAULT_DOMAINS_DIR
  let config: ResolvedConfig
  const isClient = (env: { name: string } | undefined): boolean => env === undefined || env.name === 'client'

  return {
    name: 'offline-cache',
    apply: 'build',

    configResolved(resolved) {
      config = resolved
    },

    transformIndexHtml: {
      order: 'post',
      handler() {
        return [{ tag: 'script', attrs: { src: `${config.base}${REGISTER_FILE}`, defer: true }, injectTo: 'head' }]
      },
    },

    generateBundle(_output, bundle) {
      if (!isClient(this.environment)) return
      const domainFiles = existsSync(domainsDir) ? readdirSync(domainsDir).filter((n) => n.endsWith('.json')).sort() : []
      if (domainFiles.length === 0) this.warn(`no domain file found in ${domainsDir}`)
      for (const name of domainFiles) {
        const fileName = `domains/${name}`
        if (!(fileName in bundle)) this.emitFile({ type: 'asset', fileName, source: readFileSync(join(domainsDir, name)) })
      }
      this.emitFile({ type: 'asset', fileName: REGISTER_FILE, source: REGISTER_SOURCE })
    },

    closeBundle: {
      order: 'post',
      sequential: true,
      handler(error?: Error) {
        if (error !== undefined || !isClient(this.environment) || !config.build.write) return
        const outDir = resolve(config.root, config.build.outDir)
        const manifest = manifestFor(outDir)
        if (!manifest.files.includes('index.html')) config.logger.warn('offline: the build has no index.html, so a page opened offline will not load.')
        if (!manifest.files.some((f) => f.endsWith('.woff2'))) config.logger.warn('offline: the build holds no font file, so text falls back to system fonts offline.')
        writeFileSync(join(outDir, SW_FILE), serviceWorkerSource(manifest))
        const bytes = manifest.files.reduce((n, f) => n + statSync(join(outDir, f)).size, 0)
        config.logger.info(`offline: ${SW_FILE} precaches ${manifest.files.length} files, ${Math.round(bytes / 1024)} kB, version ${manifest.version}`)
      },
    },
  }
}
