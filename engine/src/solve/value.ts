/** Values of states and their order. Shared by the solver, the reference minimax and the replays. */
import type { Outcome, TableEntry } from '../../types'

export const RUIN = 0
export const FRONTIER = 1
export const WIN = 2

export interface Value {
  /** RUIN, FRONTIER or WIN. */
  readonly o: number
  /** Steps to the outcome. */
  readonly d: number
  /** Evaluation score, meaningful only for FRONTIER. */
  readonly sc: number
}

export const OUTCOME_NAMES: readonly Outcome[] = ['ruin', 'frontier', 'win']

/** Positive when a is better for the user than b. */
export function compare(ao: number, ad: number, asc: number, bo: number, bd: number, bsc: number): number {
  if (ao !== bo) return ao - bo
  if (ao === WIN) return bd - ad
  if (ao === RUIN) return ad - bd
  return asc === bsc ? 0 : asc > bsc ? 1 : -1
}

export function compareValues(a: Value, b: Value): number {
  return compare(a.o, a.d, a.sc, b.o, b.d, b.sc)
}

export function entryValue(e: TableEntry): Value {
  return { o: OUTCOME_NAMES.indexOf(e.outcome), d: e.distance, sc: e.score ?? 0 }
}

export function sameValue(a: Value, b: Value): boolean {
  return a.o === b.o && a.d === b.d && (a.o !== FRONTIER || a.sc === b.sc)
}
