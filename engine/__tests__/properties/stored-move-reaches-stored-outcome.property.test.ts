/**
 * Requirement 10, property 4. For every state in the solved region, playing
 * the stored move reaches the stored outcome in the stored number of steps.
 *
 * From every state in the table, the stored move is played at that state and
 * at every state after it, against every adversary move and every transition
 * the rules leave open. The worst of those lines must equal the stored
 * outcome, distance and score, and every state on them must be in the table.
 */
import fc from 'fast-check'
import { describe, it } from 'vitest'
import type { Game, GameTable } from '../../types'
import { solveGame } from '../../src/solve/table'
import { FRONTIER, RUIN, WIN, compareValues, entryValue, sameValue, type Value } from '../../src/solve/value'
import { buildGame, gameSpec } from '../generators/games'
import { domainCase } from '../generators/domains'
import { NUM_RUNS, DOMAIN_RUNS } from '../runs'

function playStored<S>(game: Game<S>, table: GameTable, s: S, memo: Map<string, Value>): Value {
  const key = game.key(s)
  const known = memo.get(key)
  if (known !== undefined) return known
  let v: Value
  if (game.isGoal(s)) v = { o: WIN, d: 0, sc: 0 }
  // states at the horizon are scored where they are reached, never stored (table.ts)
  else if (game.step(s) >= game.horizon) v = { o: FRONTIER, d: 0, sc: game.evaluate(s) }
  else {
    const e = table.lookup(key)
    if (e === undefined) throw new Error(`state ${key} is reached by stored moves but is not in the table`)
    if (e.move < 0) throw new Error(`state ${key} is open but stores no move`)
    let worst: Value | null = null
    for (let a = 0; a < game.adversaryMoves(s).length; a++) {
      for (const tr of game.next(s, e.move, a)) {
        let line: Value
        if (tr.kind === 'goal') line = { o: WIN, d: 1, sc: 0 }
        else if (tr.kind === 'ruin') line = { o: RUIN, d: 1, sc: 0 }
        else {
          const c = playStored(game, table, tr.next, memo)
          line = { o: c.o, d: c.d + 1, sc: c.o === FRONTIER ? c.sc : 0 }
        }
        if (worst === null || compareValues(line, worst) < 0) worst = line
      }
    }
    v = worst!
  }
  memo.set(key, v)
  return v
}

function check<S>(game: Game<S>, seed: number, seeded = false): void {
  const table = solveGame(game, { seed, seededAdversaryOrder: seeded })
  const memo = new Map<string, Value>()
  for (let i = 0; i < table.size; i++) {
    const e = table.entry(i)
    const played = playStored(game, table, game.decode(e.key), memo)
    if (!sameValue(played, entryValue(e))) {
      throw new Error(`state ${e.key}: stored ${e.outcome}/${e.distance}/${e.score}, playing move ${e.move} gives ${played.o}/${played.d}/${played.sc}`)
    }
  }
}

describe('stored move reaches stored outcome', () => {
  it('on abstract games, both adversary orders', () => {
    fc.assert(
      fc.property(gameSpec, fc.nat(), fc.boolean(), (spec, seed, seeded) => check(buildGame(spec), seed, seeded)),
      { numRuns: NUM_RUNS },
    )
  })

  it('on generated domains', () => {
    fc.assert(
      fc.property(domainCase, fc.nat(), (c, seed) => check(c.model().game, seed)),
      { numRuns: DOMAIN_RUNS },
    )
  })
})
