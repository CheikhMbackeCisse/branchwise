/**
 * Projections: the stored policy of the table replayed against one scripted
 * adversary (favourable or typical), on exact values. A projection is never a
 * guarantee; only the table's own value at the root is.
 *
 * At each exact state the move is the table's stored move for the bucket that
 * holds it. Where the exact rules leave more than one transition, the first is
 * taken (ties in list order, types.ts Model).
 */
import type { Game, GameTable, Model, ScriptedReading, TableEntry, Transition } from '../../types'
import type { TableSolver } from './table'
import { FRONTIER, RUIN, WIN, entryValue, sameValue, type Value } from './value'

export interface ProjectionStep {
  readonly user: number
  readonly adversary: number
}

export interface Projection {
  readonly kind: 'projection'
  readonly reading: ScriptedReading
  readonly value: Value
  readonly line: readonly ProjectionStep[]
}

export interface LineStep {
  readonly user: number
  readonly adversary: number
  /** Which of the transitions next returned. */
  readonly branch: number
}

/**
 * The line the table proves: the stored move at every state, and at every
 * step the first adversary move and branch, in declaration order, that holds
 * the user to the stored value. Every state on it is in the table.
 */
export function guaranteedLine<S>(game: Game<S>, table: GameTable, root: S): { line: LineStep[]; end: number } {
  const line: LineStep[] = []
  let s = root
  for (;;) {
    const e = table.lookup(game.key(s))
    if (e === undefined) throw new Error(`state ${game.key(s)} is on the guaranteed line but not in the table`)
    const target = entryValue(e)
    if (e.move < 0 || target.d === 0) return { line, end: target.o }
    let found: { a: number; k: number; next: S | null } | null = null
    const na = game.adversaryMoves(s).length
    for (let a = 0; a < na && found === null; a++) {
      const trs = game.next(s, e.move, a)
      for (let k = 0; k < trs.length; k++) {
        const tr = trs[k]!
        let v: Value
        if (tr.kind === 'goal') v = { o: WIN, d: 1, sc: 0 }
        else if (tr.kind === 'ruin') v = { o: RUIN, d: 1, sc: 0 }
        else if (game.step(tr.next) >= game.horizon && !game.isGoal(tr.next)) v = { o: FRONTIER, d: 1, sc: game.evaluate(tr.next) }
        else {
          const c = table.lookup(game.key(tr.next))
          if (c === undefined) throw new Error('a successor of a stored move is missing from the table')
          const cv = entryValue(c)
          v = { o: cv.o, d: cv.d + 1, sc: cv.sc }
        }
        if (sameValue(v, target)) { found = { a, k, next: tr.kind === 'continue' && game.step(tr.next) < game.horizon ? tr.next : null }; break }
      }
    }
    if (found === null) throw new Error(`no adversary answer at ${game.key(s)} realises the stored value`)
    line.push({ user: e.move, adversary: found.a, branch: found.k })
    if (found.next === null) return { line, end: target.o }
    s = found.next
  }
}

/**
 * The plan is a function of what the user observes. Alongside the exact
 * state the replay carries the plan's own state: the bucketed state the
 * table reaches under the same moves and the same shocks. The move at each
 * step is the one stored for that state, so the projection never leaves the
 * solved table. Only if that state ends (the table line reaches the goal or
 * ruin before the exact one does) is the exact state's own bucket looked up,
 * and solved if it is missing.
 */
export function replayProjection<S>(model: Model<S>, table: TableSolver<S>, reading: ScriptedReading): Projection {
  const exact = model.exact
  const game = model.game
  const line: ProjectionStep[] = []
  let s = exact.initial
  let plan: S | null = game.initial
  const done = (o: number, sc: number): Projection => ({ kind: 'projection', reading, value: { o, d: line.length, sc }, line })
  for (;;) {
    if (exact.isGoal(s)) return done(WIN, 0)
    if (exact.step(s) >= exact.horizon) return done(FRONTIER, exact.evaluate(s))
    const stored: TableEntry | undefined = plan === null ? undefined : table.lookup(game.key(plan))
    const user: number = stored !== undefined && stored.move >= 0 ? stored.move : table.ensure(model.toBucket(s)).move
    const adversary = exact.scripted(reading, s)
    line.push({ user, adversary })
    if (plan !== null) {
      const p: Transition<S> = game.next(plan, user, adversary)[0]
      plan = p.kind === 'continue' && game.step(p.next) < game.horizon ? p.next : null
    }
    const tr = exact.next(s, user, adversary)[0]
    if (tr.kind === 'goal') return done(WIN, 0)
    if (tr.kind === 'ruin') return done(RUIN, 0)
    s = tr.next
  }
}
