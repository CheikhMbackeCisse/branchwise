/**
 * Bucketing, on a real domain file, through the real loader and compiler.
 *
 * For a generated position and generated shock limits, the bucketed table's
 * value at the root is never better for the user than the exact table's value
 * at the root. A bucketed value that beats the exact one means the rounding
 * went the wrong way, and "guaranteed" would be false.
 *
 * Which shipped files are checked is listed in config/bucketing-property-domains.json,
 * outside engine/. Every shipped file must be in exactly one of its two lists,
 * so a new domain forces a decision instead of being skipped.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { Engine, LoadedDomain, Model } from '../../types'
import { solveGame } from '../../src/solve/table'
import { compareValues, entryValue } from '../../src/solve/value'
import { nearEdgePositions, positionFor } from '../generators/domains'
import { NUM_RUNS } from '../runs'
import { ROOT, engineEntry, shippedDomains } from '../shipped'

interface Listing {
  readonly covered: readonly string[]
  readonly not_covered: readonly { readonly file: string; readonly reason: string }[]
}

const listing = JSON.parse(readFileSync(join(ROOT, 'config', 'bucketing-property-domains.json'), 'utf8')) as Listing

/** Shock limits inside what the file allows, small enough to keep the exact table finite. */
function shocksFor(domain: LoadedDomain): fc.Arbitrary<Record<string, { times: number; lasts: number }>> {
  const parts: Record<string, fc.Arbitrary<{ times: number; lasts: number }>> = {}
  for (const sh of domain.file.adversary.shocks) {
    parts[sh.id] = fc.record({
      times: fc.integer({ min: 0, max: Math.min(2, sh.times.max ?? 2) }),
      lasts: fc.integer({ min: 1, max: Math.min(3, sh.lasts.max ?? 3) }),
    })
  }
  return fc.record(parts)
}

function rootValue<S>(game: Model<S>['game']) {
  const table = solveGame(game, { seed: 0 })
  return entryValue(table.lookup(table.rootKey)!)
}

describe('bucketed never beats exact', () => {
  it('lists every shipped domain file in exactly one list', () => {
    const files = shippedDomains().map((d) => d.file)
    const listed = [...listing.covered, ...listing.not_covered.map((x) => x.file)]
    expect([...listed].sort()).toEqual([...files].sort())
    expect(new Set(listed).size).toBe(listed.length)
    for (const x of listing.not_covered) expect(x.reason.length).toBeGreaterThan(0)
  })

  for (const file of listing.covered) {
    it(`on ${file}, loaded and compiled by the real path`, async () => {
      const engine: Engine = await engineEntry()
      const text = shippedDomains().find((d) => d.file === file)!.text
      const domain = engine.loadDomain(text, file)
      await fc.assert(
        fc.asyncProperty(fc.oneof(positionFor(domain.file.position_schema), nearEdgePositions(domain.file.position_schema)), shocksFor(domain), async (raw, rawShocks) => {
          const position = engine.parsePosition(domain, raw)
          const shocks = engine.parseShocks(domain, rawShocks)
          const model = engine.compile(domain, position, shocks) as Model<unknown>
          const bucketed = rootValue(model.game)
          const exact = rootValue(model.exact)
          if (compareValues(bucketed, exact) > 0) {
            throw new Error(
              `bucketed ${JSON.stringify(bucketed)} beats exact ${JSON.stringify(exact)} on ${JSON.stringify(raw)} with ${JSON.stringify(rawShocks)}`,
            )
          }
        }),
        { numRuns: NUM_RUNS },
      )
    }, 120_000)
  }
})
