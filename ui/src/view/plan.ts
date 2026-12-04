/**
 * The plan tab, read off one Reading. Pure: it groups the reading's trace into
 * phases and picks values out of the snapshots. It never computes a figure;
 * every value it returns is a field of a snapshot or a Figure of the reading.
 */
import type { Assumptions, DomainFile, Figure, Int, Reading, Ref, TraceStep, UserMove } from '../../../engine/types'

export type PhaseKind = 'build' | 'rebuild' | 'pay' | 'shock' | 'goal'

export interface Phase {
  readonly kind: PhaseKind
  readonly from: Int
  readonly to: Int
  readonly label: string
  /** The reserve field at the end of the phase, and the rule that last wrote it. */
  readonly reserve: { readonly value: Int; readonly ref?: Ref } | null
  /** Shock phases only: whether the line came through it. */
  readonly absorbed?: boolean
}

export interface PlanView {
  readonly phases: readonly Phase[]
  readonly lowest: { readonly label: string; readonly figure: Figure }
  /** Index into phases after which the lowest point row is drawn. */
  readonly lowestAfter: Int
}

function moveKey(m: UserMove): string {
  const params = Object.keys(m.params).sort().map((k) => `${k}=${m.params[k]}`)
  return `${m.id}(${params.join(',')})`
}

function moveLabel(file: DomainFile, m: UserMove): string {
  const label = file.moves.find((x) => x.id === m.id)?.label ?? m.id
  const params = Object.entries(m.params)
  return params.length === 0 ? label : `${label} (${params.map(([k, v]) => `${k.replace(/_/g, ' ')} ${v}`).join(', ')})`
}

/** For every step number, the shock in force during it, if any. */
function shockWindows(steps: readonly TraceStep[], assumptions: Assumptions): Map<Int, string> {
  const inForce = new Map<Int, string>()
  for (const s of steps) {
    for (const id of s.adversaryMove.fire) {
      const lasts = assumptions.shocks.find((d) => d.id === id)?.lasts ?? 1
      for (let m = s.step; m < s.step + lasts; m++) if (!inForce.has(m)) inForce.set(m, id)
    }
  }
  return inForce
}

export function shockWindowsOf(reading: Reading, assumptions: Assumptions): { id: string; from: Int; to: Int }[] {
  const map = shockWindows(reading.trace.steps, assumptions)
  const out: { id: string; from: Int; to: Int }[] = []
  for (const [m, id] of [...map.entries()].sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1]
    if (last !== undefined && last.id === id && last.to === m - 1) last.to = m
    else out.push({ id, from: m, to: m })
  }
  return out
}

export function planView(reading: Reading, assumptions: Assumptions, file: DomainFile): PlanView {
  const steps = reading.trace.steps
  const reserveField = file.readout.tight_point.of
  const windows = shockWindows(steps, assumptions)
  const initialReserve = assumptions.position[reserveField]
  const lastIndex = steps.length - 1

  const keyOf = (s: TraceStep, i: Int): string => {
    const shock = windows.get(s.step)
    if (shock !== undefined) return `shock:${shock}`
    if (i === lastIndex && reading.trace.end === 'win') return 'goal'
    return `move:${moveKey(s.userMove)}`
  }

  const groups: { key: string; steps: TraceStep[] }[] = []
  steps.forEach((s, i) => {
    const key = keyOf(s, i)
    const last = groups[groups.length - 1]
    if (last !== undefined && last.key === key) last.steps.push(s)
    else groups.push({ key, steps: [s] })
  })

  let seenShock = false
  let before = typeof initialReserve === 'number' ? initialReserve : 0
  const phases: Phase[] = groups.map((g, gi) => {
    const first = g.steps[0]!
    const last = g.steps[g.steps.length - 1]!
    const end = last.after.fields[reserveField]
    const writer = [...g.steps].reverse().flatMap((s) => [...s.deltas].reverse()).find((d) => d.path === reserveField)
    const reserve = end === undefined ? null : writer === undefined ? { value: end } : { value: end, ref: writer.ref }
    const start = before
    if (end !== undefined) before = end
    const base = { from: first.step, to: last.step, reserve }

    if (g.key.startsWith('shock:')) {
      seenShock = true
      const id = g.key.slice('shock:'.length)
      const label = file.adversary.shocks.find((x) => x.id === id)?.label ?? id
      const absorbed = gi < groups.length - 1 || reading.trace.end !== 'ruin'
      return { ...base, kind: 'shock', label, absorbed }
    }
    if (g.key === 'goal') return { ...base, kind: 'goal', label: file.goal.label }
    const grew = end !== undefined && end > start
    const kind: PhaseKind = grew ? (seenShock ? 'rebuild' : 'build') : 'pay'
    return { ...base, kind, label: moveLabel(file, first.userMove) }
  })

  const at = reading.tightest.at ?? 0
  const containing = phases.findIndex((p) => at >= p.from && at <= p.to)
  return {
    phases,
    lowest: { label: file.readout.tight_point.label, figure: reading.tightest },
    lowestAfter: containing === -1 ? phases.length - 1 : containing,
  }
}
