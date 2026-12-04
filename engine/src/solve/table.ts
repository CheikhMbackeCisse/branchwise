/**
 * Backward induction over the finite state space of a Game.
 *
 * Each state is solved once, after every successor it depends on (a depth
 * first post order over the reachable graph, which is acyclic because every
 * step advances the clock). The two absorbing sets are the goal and ruin;
 * the horizon closes the rest, scored by the explicit evaluation function.
 *
 * A state is winning if one user move makes every adversary move lead to the
 * goal or to a winning state. For every state the table stores the outcome,
 * the distance and the move.
 *
 * A move is abandoned as soon as one adversary answer shows it cannot beat
 * the best move found so far. This skips states, never changes a stored
 * value: every state in the table is solved exactly, and every successor of
 * a stored move is in the table, because a stored move is never abandoned.
 *
 * States at the horizon are leaves: they are scored by the evaluation
 * function where they are reached and not stored. They are the largest layer
 * and nothing is ever decided at them.
 */
import type { Game, GameTable, Progress, StateKey, TableEntry } from '../../types'
import { EngineError, mix32 } from '../numeric'
import { FRONTIER, OUTCOME_NAMES, RUIN, WIN, compare } from './value'
import { stateIndex, type StateIndex } from './index'

export class Unresolved extends Error {
  constructor(readonly states: number) {
    super(`the table would hold more than ${states} states`)
    this.name = 'Unresolved'
  }
}

export interface SolverOptions {
  readonly seed?: number
  readonly maxStates?: number
  readonly onProgress?: (p: Progress) => void
  /** Tests only: explore adversary moves in a seeded order instead of the last declared first. */
  readonly seededAdversaryOrder?: boolean
}

export class TableSolver<S> implements GameTable {
  readonly horizon: number
  rootKey: StateKey = ''

  private readonly index: StateIndex<S>
  private readonly steps: number[] = []
  private readonly outcomes: number[] = []
  private readonly distances: number[] = []
  private readonly moves: number[] = []
  private readonly scores: number[] = []
  private readonly killer: number[] = []
  private readonly orders = new Map<number, number[]>()
  private readonly seed: number
  private readonly maxStates: number
  private readonly onProgress: ((p: Progress) => void) | undefined
  private readonly seededAdversary: boolean

  constructor(readonly game: Game<S>, options: SolverOptions = {}) {
    this.horizon = game.horizon
    this.index = stateIndex(game)
    this.seed = (options.seed ?? 0) >>> 0
    this.maxStates = options.maxStates ?? Number.MAX_SAFE_INTEGER
    this.onProgress = options.onProgress
    this.seededAdversary = options.seededAdversaryOrder ?? false
  }

  get size(): number {
    return this.index.size
  }

  /** Solves the initial state and records it as the root. */
  solveRoot(): this {
    const i = this.solve(this.game.initial)
    this.rootKey = this.index.key(i)
    return this
  }

  /** Adds entries solved elsewhere (a shipped table), so later lookups and extensions reuse them. */
  preload(entries: Iterable<TableEntry>, rootKey: StateKey): void {
    for (const e of entries) {
      if (this.index.findKey(e.key) >= 0) continue
      this.push(this.game.decode(e.key), e.step, OUTCOME_NAMES.indexOf(e.outcome), e.distance, e.move, e.score ?? 0)
    }
    this.rootKey = rootKey
  }

  entry(i: number): TableEntry {
    const o = this.outcomes[i]!
    const e: { key: string; step: number; outcome: TableEntry['outcome']; distance: number; move: number; score?: number } = {
      key: this.index.key(i),
      step: this.steps[i]!,
      outcome: OUTCOME_NAMES[o]!,
      distance: this.distances[i]!,
      move: this.moves[i]!,
    }
    if (o === FRONTIER) e.score = this.scores[i]!
    return e
  }

  lookup(key: StateKey): TableEntry | undefined {
    const i = this.index.findKey(key)
    return i < 0 ? undefined : this.entry(i)
  }

  /** Solves s if it is not in the table yet, and returns its entry. */
  ensure(s: S): TableEntry {
    return this.entry(this.solve(s))
  }

  private push(s: S, step: number, o: number, d: number, move: number, sc: number): number {
    if (this.index.size >= this.maxStates) throw new Unresolved(this.maxStates)
    const i = this.index.insert(s)
    this.steps.push(step)
    this.outcomes.push(o)
    this.distances.push(d)
    this.moves.push(move)
    this.scores.push(sc)
    if (this.onProgress !== undefined && (i & 0xffff) === 0xffff) this.onProgress({ step, states: i + 1 })
    return i
  }

  private order(t: number, n: number): number[] {
    const id = t * 4096 + n
    let o = this.orders.get(id)
    if (o === undefined) {
      const keyed = Array.from({ length: n }, (_, i) => ({ i, k: mix32(this.seed, t, i) }))
      keyed.sort((a, b) => a.k - b.k || a.i - b.i)
      o = keyed.map((x) => x.i)
      this.orders.set(id, o)
    }
    return o
  }

  /** fromStep: s came out of next() as a continuing state, so it is known not to be at the goal. */
  private solve(s: S, fromStep = false): number {
    const game = this.game
    const known = this.index.find(s)
    if (known >= 0) return known
    const t = game.step(s)
    if (!fromStep && game.isGoal(s)) return this.push(s, t, WIN, 0, -1, 0)
    if (t >= this.horizon) return this.push(s, t, FRONTIER, 0, -1, game.evaluate(s))

    const nu = game.userMoves(s).length
    const na = game.adversaryMoves(s).length
    if (nu === 0 || na === 0) throw new EngineError('a state has no user move or no adversary move')

    const base = this.order(t, nu)
    const k0 = this.killer[t]
    const killer = k0 !== undefined && k0 >= 0 && k0 < nu ? k0 : -1
    const aOrder = this.seededAdversary ? this.order(t + 2048, na) : null

    let have = false
    let bo = 0, bd = 0, bsc = 0, bu = -1
    // the killer move first, then the seeded order without it
    for (let ui = killer < 0 ? 0 : -1; ui < nu; ui++) {
      const u = ui < 0 ? killer : base[ui]!
      if (ui >= 0 && u === killer) continue
      let wo = 3, wd = 0, wsc = 0
      let cut = false
      for (let j = 0; j < na && !cut; j++) {
        const a = aOrder === null ? na - 1 - j : aOrder[j]!
        const trs = game.next(s, u, a)
        for (let k = 0; k < trs.length; k++) {
          const tr = trs[k]!
          let o: number, d: number, sc = 0
          if (tr.kind === 'goal') { o = WIN; d = 1 }
          else if (tr.kind === 'ruin') { o = RUIN; d = 1 }
          else if (t + 1 >= this.horizon) { o = FRONTIER; d = 1; sc = game.evaluate(tr.next) }
          else {
            const c = this.solve(tr.next, true)
            o = this.outcomes[c]!
            d = this.distances[c]! + 1
            sc = this.scores[c]!
          }
          if (wo === 3 || compare(o, d, sc, wo, wd, wsc) < 0) { wo = o; wd = d; wsc = sc }
          if (have) {
            const c = compare(wo, wd, wsc, bo, bd, bsc)
            if (c < 0 || (c === 0 && u > bu)) { cut = true; break }
          }
        }
      }
      if (cut) continue
      const c = have ? compare(wo, wd, wsc, bo, bd, bsc) : 1
      if (c > 0 || (c === 0 && u < bu)) { have = true; bo = wo; bd = wd; bsc = wsc; bu = u }
    }
    this.killer[t] = bu
    return this.push(s, t, bo, bd, bu, bo === FRONTIER ? bsc : 0)
  }
}

export function solveGame<S>(game: Game<S>, options: SolverOptions = {}): TableSolver<S> {
  return new TableSolver(game, options).solveRoot()
}
