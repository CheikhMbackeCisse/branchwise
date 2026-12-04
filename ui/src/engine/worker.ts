/// <reference lib="webworker" />
/**
 * The engine runs here and nowhere else. The main thread sends text and raw
 * form values and receives plain data back.
 */
import type { DomainIssue, Figure, LoadedDomain, Reading } from '../../../engine/types'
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
    if (m.type === 'refute') {
      // The user's strategy against every line the declared limits allow.
      const result = engine.solve({ domain, position, shocks, seed: m.seed, mode: 'replay', strategy: m.strategy })
      // Its favourable reading. When the strategy survives every line, the
      // result already carries it. Otherwise the engine replays the same
      // strategy with every shock's budget at zero, which is the favourable
      // reading's own definition: no shock fires. Only that reading is kept.
      let calm: Reading | null = null
      let calmFailsAt: Figure | null = null
      if (result.kind === 'guaranteed') calm = result.readings.favourable
      else if (result.kind === 'refuted') {
        const quiet = shocks.map((s) => ({ ...s, times: 0 }))
        const r = engine.solve({ domain, position, shocks: quiet, seed: m.seed, mode: 'replay', strategy: m.strategy })
        if (r.kind === 'guaranteed') calm = r.readings.favourable
        else if (r.kind === 'refuted') calmFailsAt = r.failsAt
      }
      send({ type: 'replayed', id: m.id, replay: { result, calm, calmFailsAt } })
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

