/**
 * Not one of the six properties: a check on the domain generator they use.
 * A generator that only makes winnable games proves nothing, so over 200
 * seeds it must produce all three kinds of game:
 *   guaranteed  the root is a win against every allowed adversary line
 *   partial     no guarantee, but the goal is reached on some adversary lines
 *   hopeless    no line of play reaches the goal at all
 */
import { describe, expect, it } from 'vitest'
import type { Game } from '../../types'
import { solveGame } from '../../src/solve/table'
import { domainFromSeed, domainModel } from '../generators/domains'

const DRAWS = 200
/** Each kind must make up at least this share of the draws. */
const MIN_EACH = 20

type Kind = 'guaranteed' | 'partial' | 'hopeless'

/** True when some user move and some adversary move reach the goal from s. */
function reachable<S>(game: Game<S>, s: S, memo: Map<string, boolean>): boolean {
  const k = game.key(s)
  const known = memo.get(k)
  if (known !== undefined) return known
  let r = false
  if (game.isGoal(s)) r = true
  else if (game.step(s) < game.horizon) {
    outer: for (let u = 0; u < game.userMoves(s).length; u++) {
      for (let a = 0; a < game.adversaryMoves(s).length; a++) {
        for (const tr of game.next(s, u, a)) {
          if (tr.kind === 'goal' || (tr.kind === 'continue' && reachable(game, tr.next, memo))) {
            r = true
            break outer
          }
        }
      }
    }
  }
  memo.set(k, r)
  return r
}

function kindOf<S>(game: Game<S>): Kind {
  const table = solveGame(game)
  if (table.lookup(table.rootKey)!.outcome === 'win') return 'guaranteed'
  return reachable(game, game.initial, new Map()) ? 'partial' : 'hopeless'
}

describe('generated domains', () => {
  it('are deterministic from the seed', () => {
    for (let seed = 0; seed < DRAWS; seed++) expect(domainFromSeed(seed)).toEqual(domainFromSeed(seed))
  })

  it(`mix guaranteed, partial and hopeless games over ${DRAWS} draws`, () => {
    const counts: Record<Kind, number> = { guaranteed: 0, partial: 0, hopeless: 0 }
    for (let seed = 0; seed < DRAWS; seed++) counts[kindOf(domainModel(domainFromSeed(seed)).game)]++
    expect(counts.guaranteed, JSON.stringify(counts)).toBeGreaterThanOrEqual(MIN_EACH)
    expect(counts.partial, JSON.stringify(counts)).toBeGreaterThanOrEqual(MIN_EACH)
    expect(counts.hopeless, JSON.stringify(counts)).toBeGreaterThanOrEqual(MIN_EACH)
  })
})
