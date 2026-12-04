/**
 * Requirement 10, property 6. Raising a rate never lowers the total paid.
 *
 * Same structural selection as property 5, and it fails when nothing matches.
 * One item's rate is raised; each held move is replayed on exact values with
 * the favourable and the typical adversary, on both positions. The totals are
 * compared only where both replays reach the goal: a higher rate can cause an
 * earlier ruin, and a ruined line pays less (engine-notes.md, decision 8).
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { accruedList, engineEntry, replayPaid, shippedDomains } from '../shipped'
import { positionFor } from '../generators/domains'
import { DOMAIN_RUNS } from '../runs'

describe('higher rate never lowers total paid', () => {
  it('on every shipped domain with an accrued list', async () => {
    const engine = await engineEntry()
    const selected = shippedDomains()
      .map((d) => accruedList(engine, d.text, d.file))
      .filter((x) => x !== null)
    expect(selected.length, 'no shipped domain has a list item with a rate field and an accrued money field').toBeGreaterThan(0)
    for (const { domain, target } of selected) {
      fc.assert(
        // the rise is in basis points; positions reach parsePosition as decimals
        fc.property(positionFor(domain.file.position_schema), fc.nat(), fc.integer({ min: 1, max: 2000 }), (raw, pick, rise) => {
          const items = raw[target.list] as Record<string, unknown>[]
          if (items.length === 0) return
          const i = pick % items.length
          const listSpec = domain.file.position_schema[target.list]
          const rateSpec = listSpec?.type === 'list' ? listSpec.item[target.rate] : undefined
          const cap = rateSpec?.max === undefined ? 3000 : Math.round(rateSpec.max * 10000)
          const current = Math.round((items[i]![target.rate] as number) * 10000)
          const next = Math.min(current + rise, cap)
          if (next === current) return
          const raised = {
            ...raw,
            [target.list]: items.map((it, k) => (k === i ? { ...it, [target.rate]: next / 10000 } : it)),
          }
          const low = engine.parsePosition(domain, raw)
          const high = engine.parsePosition(domain, raised)
          const lowModel = engine.compile(domain, low, engine.defaultShocks(domain))
          const highModel = engine.compile(domain, high, engine.defaultShocks(domain))
          const moves = lowModel.exact.userMoves(lowModel.exact.initial).length
          for (let u = 0; u < moves; u++) {
            for (const reading of ['favourable', 'typical'] as const) {
              const a = replayPaid(lowModel, low, target, u, reading)
              const b = replayPaid(highModel, high, target, u, reading)
              if (a.outcome === 'goal' && b.outcome === 'goal' && b.paid < a.paid) {
                throw new Error(`move ${u}, ${reading}: item ${i} rate +${rise} pays ${b.paid}, less than ${a.paid}`)
              }
            }
          }
        }),
        { numRuns: DOMAIN_RUNS },
      )
    }
  })
})
