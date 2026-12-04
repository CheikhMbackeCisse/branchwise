/**
 * Requirement 10, property 2. The same seed produces the same tree: two solves
 * of the same game with the same seed hold the same entries, in the same
 * order, byte for byte, with the same root.
 */
import fc from 'fast-check'
import { describe, it } from 'vitest'
import type { Game } from '../../types'
import { canonicalStringify } from '../../src/canonical'
import { solveGame, type SolverOptions } from '../../src/solve/table'
import { buildGame, gameSpec } from '../generators/games'
import { domainCase } from '../generators/domains'
import { NUM_RUNS, DOMAIN_RUNS } from '../runs'

function tree<S>(game: Game<S>, options: SolverOptions): string {
  const table = solveGame(game, options)
  const entries = Array.from({ length: table.size }, (_, i) => table.entry(i))
  return canonicalStringify({ root: table.rootKey, entries })
}

function check<S>(make: () => Game<S>, options: SolverOptions): void {
  // A fresh game each time, so no cache inside a game can carry over.
  const a = tree(make(), options)
  const b = tree(make(), options)
  if (a !== b) throw new Error(`two solves with seed ${options.seed} differ:\n${a}\n${b}`)
}

describe('same seed same tree', () => {
  it('on abstract games, both adversary orders', () => {
    fc.assert(
      fc.property(gameSpec, fc.nat(), fc.boolean(), (spec, seed, seeded) => {
        check(() => buildGame(spec), { seed, seededAdversaryOrder: seeded })
      }),
      { numRuns: NUM_RUNS },
    )
  })

  it('on generated domains', () => {
    fc.assert(
      fc.property(domainCase, fc.nat(), (c, seed) => {
        check(() => c.model().game, { seed })
      }),
      { numRuns: DOMAIN_RUNS },
    )
  })
})
