import type { LoadedDomain, ReadingName, Result, Trace, TraceStep, UserMove } from '../../../engine/types'

/** A run of consecutive steps with the same move and the same shocks starting. */
export interface Run {
  readonly from: number
  readonly to: number
  readonly move: UserMove
  readonly fire: readonly string[]
  readonly last: TraceStep
}

function sameMove(a: UserMove, b: UserMove): boolean {
  return a.id === b.id && JSON.stringify(a.params) === JSON.stringify(b.params)
}

export function groupTrace(trace: Trace): Run[] {
  const runs: Run[] = []
  for (const s of trace.steps) {
    const prev = runs[runs.length - 1]
    const fire = s.adversaryMove.fire
    if (prev !== undefined && sameMove(prev.move, s.userMove) && prev.fire.length === 0 && fire.length === 0 && prev.to + 1 === s.step) {
      runs[runs.length - 1] = { ...prev, to: s.step, last: s }
    } else {
      runs.push({ from: s.step, to: s.step, move: s.userMove, fire, last: s })
    }
  }
  return runs
}

export function rangeText(r: { from: number; to: number }): string {
  return r.from === r.to ? String(r.from) : `${r.from} to ${r.to}`
}

/** The line a reading follows, or null when the result carries no readings. */
export function traceFor(result: Result, name: ReadingName): Trace | null {
  if (result.kind === 'guaranteed' || result.kind === 'not_guaranteed') return result.readings[name].trace
  return null
}

export interface Point {
  readonly step: number
  readonly value: number
  readonly shock: boolean
}

/** The series of one state field along a trace, with the starting value first when the position holds it. */
export function series(trace: Trace, path: string, start: number | undefined): Point[] {
  const pts: Point[] = []
  if (start !== undefined) pts.push({ step: 0, value: start, shock: false })
  for (const s of trace.steps) {
    const v = s.after.fields[path]
    if (v !== undefined) pts.push({ step: s.step, value: v, shock: s.adversaryMove.fire.length > 0 })
  }
  return pts
}

export function startValue(domain: LoadedDomain, position: Readonly<Record<string, unknown>>, path: string): number | undefined {
  if (domain.file.position_schema[path] === undefined) return undefined
  const v = position[path]
  return typeof v === 'number' ? v : undefined
}

export function extreme(points: readonly Point[], take: 'min' | 'max'): Point | undefined {
  let best: Point | undefined
  for (const p of points) if (best === undefined || (take === 'min' ? p.value < best.value : p.value > best.value)) best = p
  return best
}
