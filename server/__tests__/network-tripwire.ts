/**
 * Replaces every way code can reach the network, in the browser's globals and
 * in Node's modules, with a trap that records the attempt and throws. A call
 * that catches the throw is still recorded, so a silent fallback is caught too.
 */
import dgram from 'node:dgram'
import dns from 'node:dns'
import http from 'node:http'
import http2 from 'node:http2'
import https from 'node:https'
import net from 'node:net'
import tls from 'node:tls'

export interface Tripwire {
  /** One line per attempt: what was called and, where known, where to. */
  readonly calls: string[]
  restore(): void
}

function target(args: unknown[]): string {
  const a = args[0]
  if (typeof a === 'string') return a
  if (a instanceof URL) return a.href
  if (typeof a === 'object' && a !== null) {
    const o = a as { url?: unknown; href?: unknown; host?: unknown; hostname?: unknown; port?: unknown; path?: unknown }
    if (typeof o.url === 'string') return o.url
    if (typeof o.href === 'string') return o.href
    return `${String(o.hostname ?? o.host ?? '?')}:${String(o.port ?? '')}${String(o.path ?? '')}`
  }
  return String(a)
}

export function installTripwire(): Tripwire {
  const calls: string[] = []
  const undo: (() => void)[] = []

  const trap = (name: string) =>
    function trapped(...args: unknown[]): never {
      calls.push(`${name} ${target(args)}`)
      throw new Error(`network call during a sample scenario: ${name} ${target(args)}`)
    }

  const replace = (owner: object, key: string, name: string): void => {
    const had = Object.prototype.hasOwnProperty.call(owner, key)
    const before = (owner as Record<string, unknown>)[key]
    Object.defineProperty(owner, key, { value: trap(name), configurable: true, writable: true })
    undo.push(() => {
      if (had) Object.defineProperty(owner, key, { value: before, configurable: true, writable: true })
      else delete (owner as Record<string, unknown>)[key]
    })
  }

  // The browser's ways out. Constructors are traps too: `new WebSocket(url)` records and throws.
  replace(globalThis, 'fetch', 'fetch')
  for (const name of ['XMLHttpRequest', 'WebSocket', 'EventSource']) replace(globalThis, name, name)
  if (typeof navigator === 'object' && navigator !== null) replace(navigator, 'sendBeacon', 'navigator.sendBeacon')

  // Node's ways out.
  replace(http, 'request', 'http.request')
  replace(http, 'get', 'http.get')
  replace(https, 'request', 'https.request')
  replace(https, 'get', 'https.get')
  replace(http2, 'connect', 'http2.connect')
  replace(net, 'connect', 'net.connect')
  replace(net, 'createConnection', 'net.createConnection')
  replace(net.Socket.prototype, 'connect', 'net.Socket.connect')
  replace(tls, 'connect', 'tls.connect')
  replace(dns, 'lookup', 'dns.lookup')
  replace(dns, 'resolve', 'dns.resolve')
  replace(dns.promises, 'lookup', 'dns.promises.lookup')
  replace(dgram, 'createSocket', 'dgram.createSocket')

  return {
    calls,
    restore() {
      for (const u of undo.reverse()) u()
      undo.length = 0
    },
  }
}

/** Runs fn with the tripwire set. Returns what it returned (or threw) and every network attempt. */
export async function withoutNetwork<T>(fn: () => T | Promise<T>): Promise<{ value?: T; error?: unknown; calls: string[] }> {
  const wire = installTripwire()
  try {
    return { value: await fn(), calls: wire.calls }
  } catch (error) {
    return { error, calls: wire.calls }
  } finally {
    wire.restore()
  }
}
