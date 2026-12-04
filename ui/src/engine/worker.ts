/// <reference lib="webworker" />
/**
 * The engine runs here and nowhere else. The main thread sends text and raw
 * form values and receives plain data back.
 */
import type { DomainIssue, LoadedDomain } from '../../../engine/types'
import { DomainError, engine } from '../../../engine/src/index'
import type { DomainEntry, FromWorker, LoadFailure, ToWorker } from './protocol'

const domains = new Map<string, LoadedDomain>()

function send(m: FromWorker): void {
  postMessage(m)
}

function issuesOf(e: unknown): readonly DomainIssue[] | null {
  return e instanceof DomainError ? e.issues : null
}

self.onmessage = (ev: MessageEvent<ToWorker>) => {
  const m = ev.data
  if (m.type === 'load') {
    const loaded: DomainEntry[] = []
    const failures: LoadFailure[] = []
    domains.clear()
    for (const f of m.files) {
      try {
        const d = engine.loadDomain(f.text, f.label)
        domains.set(d.file.id, d)
        loaded.push({ label: f.label, domain: d })
      } catch (e) {
        failures.push({ label: f.label, issues: issuesOf(e) ?? [{ path: '', pos: { line: 1, column: 1 }, message: String(e) }] })
      }
    }
    send({ type: 'loaded', id: m.id, domains: loaded, failures })
    return
  }
  const domain = domains.get(m.domainId)
  if (domain === undefined) {
    send({ type: 'failed', id: m.id, message: `The domain "${m.domainId}" is not loaded.` })
    return
  }
  try {
    let position
    try {
      position = engine.parsePosition(domain, m.form.position)
    } catch (e) {
      const issues = issuesOf(e)
      if (issues === null) throw e
      send({ type: 'issues', id: m.id, where: 'position', issues })
      return
    }
    let shocks
    try {
      shocks = engine.parseShocks(domain, m.form.shocks)
    } catch (e) {
      const issues = issuesOf(e)
      if (issues === null) throw e
      send({ type: 'issues', id: m.id, where: 'shocks', issues })
      return
    }
    const result = engine.solve({
      domain,
      position,
      shocks,
      seed: m.seed,
      mode: 'guarantee',
      onProgress: (p) => send({ type: 'progress', id: m.id, step: p.step, states: p.states }),
    })
    send({ type: 'done', id: m.id, result })
  } catch (e) {
    send({ type: 'failed', id: m.id, message: e instanceof Error ? e.message : String(e) })
  }
}

