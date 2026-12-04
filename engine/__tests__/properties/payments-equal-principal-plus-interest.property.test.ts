/**
 * Requirement 10, property 5. The sum of payments equals principal plus
 * interest, within rounding.
 *
 * Domains are selected by structure, never by id: a list field whose item has
 * a rate field and a money field that the accrual writes. If no shipped domain
 * has that structure the property fails rather than passing on nothing.
 *
 * Each held move is replayed on exact values with the favourable and the
 * typical adversary. Over the items of the list, payments are what every rule
 * other than the accrual removed, interest is what the accrual added. Every
 * write is rounded to an integer before it becomes a delta, so the rounding is
 * already inside each delta and the balance must hold exactly:
 *   payments = principal + interest - what is still owed.
 * When the line ends with nothing owed, that is payments = principal + interest.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { accruedList, engineEntry, replayPaid, shippedDomains } from '../shipped'
import { positionFor } from '../generators/domains'
import { DOMAIN_RUNS } from '../runs'

describe('payments equal principal plus interest', () => {
  it('on every shipped domain with an accrued list', async () => {
    const engine = await engineEntry()
    const selected = shippedDomains()
      .map((d) => accruedList(engine, d.text, d.file))
      .filter((x) => x !== null)
    expect(selected.length, 'no shipped domain has a list item with a rate field and an accrued money field').toBeGreaterThan(0)
    for (const { domain, target } of selected) {
      fc.assert(
        fc.property(positionFor(domain.file.position_schema), (raw) => {
          const position = engine.parsePosition(domain, raw)
          const model = engine.compile(domain, position, engine.defaultShocks(domain))
          const moves = model.exact.userMoves(model.exact.initial).length
          for (let u = 0; u < moves; u++) {
            for (const reading of ['favourable', 'typical'] as const) {
              const p = replayPaid(model, position, target, u, reading)
              if (p.paid !== p.principal + p.interest - p.final) {
                throw new Error(`move ${u}, ${reading}: paid ${p.paid}, principal ${p.principal} + interest ${p.interest} - owed ${p.final}`)
              }
            }
          }
        }),
        { numRuns: DOMAIN_RUNS },
      )
    }
  })
})
