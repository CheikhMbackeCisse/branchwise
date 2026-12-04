/**
 * Abstract games with no domain at all: random horizon, branching, terminal
 * transitions, merges between lines (the same state reached two ways),
 * several outcomes for one move pair, and frontier scores.
 */
import fc from 'fast-check'
import type { AdversaryMove, ExplainedTransition, Game, NonEmpty, Snapshot, Transition, UserMove } from '../../types'
import { mix32 } from '../../src/numeric'

export interface GameSpec {
  readonly seed: number
  readonly horizon: number
  readonly users: number
  readonly adversaries: number
  /** States per step. Small values force lines to merge. */
  readonly width: number
  /** Out of 100. */
  readonly goalChance: number
  readonly ruinChance: number
  readonly splitChance: number
}

export const gameSpec: fc.Arbitrary<GameSpec> = fc.record({
  seed: fc.nat(),
  horizon: fc.integer({ min: 1, max: 5 }),
  users: fc.integer({ min: 1, max: 4 }),
  adversaries: fc.integer({ min: 1, max: 3 }),
  width: fc.integer({ min: 1, max: 5 }),
  goalChance: fc.integer({ min: 0, max: 40 }),
  ruinChance: fc.integer({ min: 0, max: 40 }),
  splitChance: fc.integer({ min: 0, max: 30 }),
})

/** A state is [step, slot]. */
export type AbstractState = readonly [number, number]

export function buildGame(spec: GameSpec): Game<AbstractState> {
  const h = (...xs: number[]) => xs.reduce((acc, x) => mix32(acc, x, 0x5bd1e995), spec.seed)
  const users: UserMove[] = Array.from({ length: spec.users }, (_, i) => ({ id: `u${i}`, params: {} }))
  const advs: AdversaryMove[] = Array.from({ length: spec.adversaries }, (_, i) => ({ fire: i === 0 ? [] : [`a${i}`] }))

  const one = (s: AbstractState, u: number, a: number, k: number): Transition<AbstractState> => {
    const r = h(s[0], s[1], u, a, k) % 100
    if (r < spec.goalChance) return { kind: 'goal', next: s }
    if (r < spec.goalChance + spec.ruinChance) return { kind: 'ruin', next: s }
    return { kind: 'continue', next: [s[0] + 1, h(s[0], s[1], u, a, k, 7) % spec.width] }
  }
  const next = (s: AbstractState, u: number, a: number): NonEmpty<Transition<AbstractState>> => {
    const first = one(s, u, a, 0)
    if (h(s[0], s[1], u, a, 99) % 100 < spec.splitChance) return [first, one(s, u, a, 1)]
    return [first]
  }

  return {
    initial: [0, 0],
    horizon: spec.horizon,
    key: (s) => `${s[0]},${s[1]}`,
    decode: (k) => {
      const [a, b] = k.split(',').map(Number)
      return [a!, b!]
    },
    step: (s) => s[0],
    isGoal: () => false,
    userMoves: () => users,
    adversaryMoves: () => advs,
    next,
    explain: (s, u, a) => next(s, u, a).map((transition) => ({ transition, deltas: [] })) as unknown as NonEmpty<ExplainedTransition<AbstractState>>,
    scripted: (reading, s) => (reading === 'favourable' ? 0 : h(s[0], s[1], 31) % spec.adversaries),
    evaluate: (s) => (h(s[0], s[1], 13) % 41) - 20,
    snapshot: (s): Snapshot => ({ step: s[0], fields: { slot: s[1] }, shocks: {} }),
  }
}
