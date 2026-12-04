/**
 * Just enough of a ServiceWorkerGlobalScope to run the built sw.js in Node:
 * an in memory CacheStorage, the three events, and a network that serves a
 * directory and can be switched off. Every network call is recorded.
 */
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

export const ORIGIN = 'https://branchwise.test'

class FakeCache {
  readonly entries = new Map<string, Response>()
  async put(key: string | Request, response: Response): Promise<void> {
    this.entries.set(typeof key === 'string' ? key : key.url, response)
  }
  /** A browser cache keeps a response's redirected flag; clone() in Node does not, so it is copied over. */
  async match(key: string | Request): Promise<Response | undefined> {
    const stored = this.entries.get(typeof key === 'string' ? key : key.url)
    if (stored === undefined) return undefined
    const copy = stored.clone()
    if (stored.redirected) Object.defineProperty(copy, 'redirected', { value: true })
    return copy
  }
}

export class FakeCacheStorage {
  readonly stores = new Map<string, FakeCache>()
  async open(name: string): Promise<FakeCache> {
    let c = this.stores.get(name)
    if (c === undefined) this.stores.set(name, (c = new FakeCache()))
    return c
  }
  async keys(): Promise<string[]> {
    return [...this.stores.keys()]
  }
  async delete(name: string): Promise<boolean> {
    return this.stores.delete(name)
  }
}

/** A request as the browser hands it to the worker. Node's Request refuses mode navigate, so this is a plain object. */
export interface FakeRequest {
  readonly url: string
  readonly method: string
  readonly mode: 'navigate' | 'cors' | 'no-cors' | 'same-origin'
}

export interface Network {
  online: boolean
  readonly calls: string[]
  /** Answers by path; a path that is not a file is a 404. */
  readonly fetch: (input: string | Request | FakeRequest) => Promise<Response>
  /** Paths answered as if they had been reached through a redirect. */
  readonly redirected: Set<string>
  /** Paths answered with this status instead of the file. */
  readonly status: Map<string, number>
}

export function networkServing(dir: string): Network {
  const net: Network = {
    online: true,
    calls: [],
    redirected: new Set(),
    status: new Map(),
    async fetch(input) {
      const url = new URL(typeof input === 'string' ? input : input.url)
      net.calls.push(url.href)
      if (!net.online) throw new TypeError('Failed to fetch')
      const path = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1))
      const forced = net.status.get(path)
      const file = join(dir, path)
      const found = existsSync(file) && statSync(file).isFile()
      const res = forced !== undefined ? new Response('forced', { status: forced }) : found ? new Response(readFileSync(file)) : new Response('not found', { status: 404 })
      if (net.redirected.has(path)) Object.defineProperty(res, 'redirected', { value: true })
      return res
    },
  }
  return net
}

type Listener = (event: unknown) => void

export interface Scope {
  readonly caches: FakeCacheStorage
  readonly network: Network
  readonly claimed: () => number
  install(): Promise<void>
  activate(): Promise<void>
  /** The response the worker gives, or 'passthrough' when it does not answer and the browser goes to the network itself. */
  request(path: string, init?: Partial<Omit<FakeRequest, 'url'>> & { origin?: string }): Promise<Response | 'passthrough'>
}

/** Evaluates a built sw.js inside a fresh fake scope at ORIGIN/. */
export function loadServiceWorker(source: string, network: Network, caches = new FakeCacheStorage()): Scope {
  const listeners = new Map<string, Listener>()
  let claims = 0
  const self = {
    location: new URL(`${ORIGIN}/sw.js`),
    registration: { scope: `${ORIGIN}/` },
    clients: { claim: async () => void (claims += 1) },
    addEventListener: (type: string, fn: Listener) => void listeners.set(type, fn),
  }
  new Function('self', 'caches', 'fetch', source)(self, caches, network.fetch)

  async function lifecycle(type: string): Promise<void> {
    const waits: Promise<unknown>[] = []
    listeners.get(type)!({ waitUntil: (p: Promise<unknown>) => void waits.push(p) })
    await Promise.all(waits)
  }

  return {
    caches,
    network,
    claimed: () => claims,
    install: () => lifecycle('install'),
    activate: () => lifecycle('activate'),
    async request(path, init = {}) {
      const request: FakeRequest = { url: new URL(path, `${init.origin ?? ORIGIN}/`).href, method: init.method ?? 'GET', mode: init.mode ?? 'cors' }
      let answer: Promise<Response> | undefined
      listeners.get('fetch')!({ request, respondWith: (p: Promise<Response>) => void (answer = p) })
      return answer === undefined ? 'passthrough' : await answer
    },
  }
}
