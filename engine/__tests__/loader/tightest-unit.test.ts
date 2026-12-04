/**
 * The unit of the tightest figure comes from the declared type of the field
 * the readout reads, not from a fixed choice inside the engine.
 */
import { describe, expect, it } from 'vitest'
import type { Result } from '../../types'
import { engine } from '../../src/index'
import { text, tinyDomain, tinyPosition } from './tiny'

function tightestUnits(fieldType: 'money' | 'int' | 'rate'): { unit: string; reading: string }[] {
  const d = tinyDomain() as any
  d.position_schema.probe = { type: fieldType, label: 'Probe', default: 0, ...(fieldType === 'rate' ? { max: 0.3 } : {}) }
  d.state.push({ path: 'probe', bucket: 1, round: 'down' })
  d.readout.tight_point.of = 'probe'
  const domain = engine.loadDomain(text(d), 'tiny.json')
  const position = engine.parsePosition(domain, { ...tinyPosition, probe: 0 })
  const result: Result = engine.solve({ domain, position, shocks: engine.defaultShocks(domain), seed: 1, mode: 'guarantee' })
  if (result.kind !== 'guaranteed' && result.kind !== 'not_guaranteed') throw new Error(`unexpected result ${result.kind}`)
  const out: { unit: string; reading: string }[] = Object.values(result.readings).map((r) => ({ unit: r.tightest.unit, reading: r.name }))
  if (result.kind === 'guaranteed') out.push({ unit: result.tightest.unit, reading: 'result' })
  return out
}

describe('unit of tightest', () => {
  it('is count for an int field', () => {
    for (const x of tightestUnits('int')) expect(x.unit, x.reading).toBe('count')
  })
  it('is rate for a rate field', () => {
    for (const x of tightestUnits('rate')) expect(x.unit, x.reading).toBe('rate')
  })
  it('is money for a money field', () => {
    for (const x of tightestUnits('money')) expect(x.unit, x.reading).toBe('money')
  })
})
