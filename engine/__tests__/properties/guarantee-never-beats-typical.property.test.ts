/**
 * Requirement 10, property 3. The guaranteed value is never better for the
 * user than the typical reading of the same plan. The guaranteed value is the
 * table's value at the root; the typical reading is the projection that
 * replays the table's stored moves with each shock firing once, halfway.
 *
 * Shipped domains join this property once the engine can compile a domain
 * file (tasks.md 2.5); until then only generated games are checked.
 */
import fc from 'fast-check'
import { describe, it } from 'vitest'
import type { Model } from '../../types'
import { solveGame } from '../../src/solve/table'
import { replayProjection } from '../../src/solve/replay'
import { compareValues, entryValue } from '../../src/solve/value'
import { buildGame, gameSpec } from '../generators/games'
import { domainCase } from '../generators/domains'
import { NUM_RUNS, DOMAIN_RUNS } from '../runs'

function check<S>(model: Model<S>, seed: number): void {
  const table = solveGame(model.game, { seed })
  const guaranteed = entryValue(table.lookup(table.rootKey)!)
  const typical = replayProjection(model, table, 'typical')
  if (compareValues(guaranteed, typical.value) > 0) {
    throw new Error(
      `guaranteed ${JSON.stringify(guaranteed)} beats typical ${JSON.stringify(typical.value)} on line ${JSON.stringify(typical.line)}`,
    )
  }
}

describe('guarantee never beats typical', () => {
  it('on abstract games', () => {
    fc.assert(
      fc.property(gameSpec, fc.nat(), (spec, seed) => {
        const game = buildGame(spec)
        check({ game, exact: game, toBucket: (s) => s }, seed)
      }),
      { numRuns: NUM_RUNS },
    )
  })

  it('on generated domains', () => {
    fc.assert(
      fc.property(domainCase, fc.nat(), (c, seed) => check(c.model(), seed)),
      { numRuns: DOMAIN_RUNS },
    )
  })
})
