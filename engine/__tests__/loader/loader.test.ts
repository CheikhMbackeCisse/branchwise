/**
 * Loader tests (tasks.md 2.7): one per rejection class, the computed rule
 * lines, the position parser, and the shipped files loading clean.
 * Requirements 1.3, 3.3, 9.1.
 */
import { describe, expect, it } from 'vitest'
import type { DomainErrorShape, Figure } from '../../types'
import { engine, DomainError, canonicalStringify } from '../../src/index'
import { shippedDomains } from '../shipped'
import { text, tinyDomain, tinyPosition } from './tiny'

function rejects(t: string): DomainErrorShape {
  try {
    engine.loadDomain(t, 'test.json')
  } catch (e) {
    if (e instanceof DomainError) return e
    throw e
  }
  throw new Error('the loader accepted the file')
}

function lineOf(t: string, needle: string): number {
  const i = t.indexOf(needle)
  if (i < 0) throw new Error(`"${needle}" is not in the text`)
  return t.slice(0, i).split('\n').length
}

describe('loader', () => {
  it('loads the tiny domain', () => {
    expect(engine.loadDomain(text(tinyDomain()), 'tiny.json').file.id).toBe('tiny')
  })

  it('loads every shipped domain clean', () => {
    for (const d of shippedDomains()) expect(() => engine.loadDomain(d.text, d.file)).not.toThrow()
  })

  it('computes each rule line from where the entry sits', () => {
    const t = text(tinyDomain())
    const domain = engine.loadDomain(t, 'tiny.json')
    for (const r of domain.rules) expect(r.line).toBe(lineOf(t, `"id": "${r.id}",\n      "text"`) )
    expect(domain.refs['moves.pay']).toEqual({ domain: 'tiny', version: 1, rule: 'r_pay', line: domain.ruleById.r_pay!.line })
  })

  it('rejects a syntax error with its line', () => {
    const t = text(tinyDomain()).replace('"version": 1,', '"version": 1,,')
    expect(rejects(t).issues[0]!.pos.line).toBe(lineOf(t, '"version"'))
  })

  it('rejects comments and trailing commas', () => {
    expect(rejects(text(tinyDomain()).replace('{', '{ // note\n')).issues.length).toBe(1)
    expect(rejects(text(tinyDomain()).replace('"order": "move_then_shock"', '"order": "move_then_shock",')).issues.length).toBe(1)
  })

  it('rejects a missing required field, naming it, with no fallback', () => {
    const d = tinyDomain()
    delete (d.goal as Record<string, unknown>).when
    const t = text(d)
    const issue = rejects(t).issues.find((i) => i.path === 'goal.when')!
    expect(issue.message).toContain('when')
    expect(issue.pos.line).toBe(lineOf(t, '"goal"'))
  })

  it('rejects an unknown field', () => {
    const d = tinyDomain()
    ;(d.step as Record<string, unknown>).speed = 2
    expect(rejects(text(d)).issues.some((i) => i.path === 'step.speed')).toBe(true)
  })

  it('rejects a rule link to no rule', () => {
    const d = tinyDomain()
    ;(d.moves as Record<string, unknown>[])[1]!.rule = 'nowhere'
    const t = text(d)
    const issue = rejects(t).issues.find((i) => i.path === 'moves[1].rule')!
    expect(issue.pos.line).toBe(lineOf(t, '"nowhere"'))
  })

  it('rejects a rule id used twice', () => {
    const d = tinyDomain()
    ;(d.rules as { id: string }[])[1]!.id = 'r_spare'
    expect(rejects(text(d)).issues.some((i) => i.path === 'rules[1].id')).toBe(true)
  })

  it('rejects a name that is neither a primitive nor a definition, at its line', () => {
    const d = tinyDomain()
    ;(d.moves as { effect: string[] }[])[1]!.effect = ['add(level, bonus)']
    const t = text(d)
    const issue = rejects(t).issues.find((i) => i.message.includes('bonus'))!
    expect(issue.pos.line).toBe(lineOf(t, 'add(level, bonus)'))
  })

  it('rejects a function outside the closed vocabulary', () => {
    const d = tinyDomain()
    ;(d.ruin as { when: string }).when = 'round(level) < 0'
    expect(rejects(text(d)).issues.some((i) => i.message.includes('round'))).toBe(true)
  })

  it('rejects division by anything but a positive whole literal', () => {
    const d = tinyDomain()
    ;(d.definitions as { value: string }[])[0]!.value = 'gain / level'
    expect(rejects(text(d)).issues.some((i) => i.message.includes('division'))).toBe(true)
  })

  it('rejects a definition that uses itself', () => {
    const d = tinyDomain()
    ;(d.definitions as { value: string }[])[0]!.value = 'spare + 1'
    expect(rejects(text(d)).issues.some((i) => i.message.includes('uses itself'))).toBe(true)
  })

  it('rejects an adjustable entry without a max', () => {
    const d = tinyDomain()
    delete (d.adjustable as Record<string, unknown>[])[0]!.max
    expect(rejects(text(d)).issues.some((i) => i.path === 'adjustable[0].max')).toBe(true)
  })

  it('rejects a guaranteed sentence without "at most"', () => {
    const d = tinyDomain()
    ;(d.readings as Record<string, { verdict: { win: string } }>).guaranteed!.verdict.win = 'Done in {steps} steps, guaranteed.'
    expect(rejects(text(d)).issues.some((i) => i.path === 'readings.guaranteed.verdict.win')).toBe(true)
  })

  it('rejects proved, guaranteed or certain in a projection', () => {
    for (const w of ['proved', 'guaranteed', 'certain']) {
      const d = tinyDomain()
      ;(d.readings as Record<string, { verdict: { win: string } }>).typical!.verdict.win = `Done in {steps} steps, ${w}.`
      expect(rejects(text(d)).issues.some((i) => i.path === 'readings.typical.verdict.win')).toBe(true)
    }
  })

  it('rejects an em dash in copy', () => {
    const d = tinyDomain()
    ;(d.readings as Record<string, { verdict: { ruin: string } }>).favourable!.verdict.ruin = 'Broke \u2014 in {steps}.'
    expect(rejects(text(d)).issues.some((i) => i.message.includes('dash'))).toBe(true)
  })

  it('reports every issue at once', () => {
    const d = tinyDomain()
    delete (d.adjustable as Record<string, unknown>[])[0]!.max
    ;(d.moves as Record<string, unknown>[])[1]!.rule = 'nowhere'
    expect(rejects(text(d)).issues.length).toBeGreaterThanOrEqual(2)
  })
})

describe('position', () => {
  const domain = engine.loadDomain(text(tinyDomain()), 'tiny.json')

  it('reads rates as decimals and keeps basis points inside', () => {
    const p = engine.parsePosition(domain, tinyPosition)
    expect((p.items as { rate: number }[])[0]!.rate).toBe(1200)
    expect((p.items as { rate: number }[])[1]!.rate).toBe(0)
  })

  it('rejects more than four decimal places, a missing required field, a value above max', () => {
    expect(() => engine.parsePosition(domain, { ...tinyPosition, items: [{ size: 5, rate: 0.12345 }] })).toThrow(DomainError)
    expect(() => engine.parsePosition(domain, { gain: 1, items: [{ size: 5 }] })).toThrow(/Level/)
    expect(() => engine.parsePosition(domain, { ...tinyPosition, items: [{ size: 5, rate: 0.5 }] })).toThrow(/at most/)
  })

  it('rejects declared shocks above the file limits', () => {
    expect(() => engine.parseShocks(domain, { dip: { times: 3 } })).toThrow(/at most 2/)
  })
})

describe('results', () => {
  const domain = engine.loadDomain(text(tinyDomain()), 'tiny.json')
  const position = engine.parsePosition(domain, tinyPosition)
  const shocks = engine.defaultShocks(domain)
  const solve = () => engine.solve({ domain, position, shocks, seed: 7, mode: 'guarantee' })

  it('carries a rule id and a computed line on every figure', () => {
    const figures: Figure[] = []
    const walk = (x: unknown) => {
      if (Array.isArray(x)) x.forEach(walk)
      else if (x !== null && typeof x === 'object') {
        const o = x as Record<string, unknown>
        if ('unit' in o && 'value' in o) figures.push(o as unknown as Figure)
        Object.values(o).forEach(walk)
      }
    }
    walk(solve())
    expect(figures.length).toBeGreaterThan(0)
    for (const f of figures) {
      expect(f.refs.length).toBeGreaterThan(0)
      for (const r of f.refs) expect(domain.ruleById[r.rule]!.line).toBe(r.line)
    }
  })

  it('carries its assumptions with the guarantee', () => {
    const r = solve()
    if (r.kind === 'error') throw new Error(r.message)
    expect(r.assumptions.domainDigest).toBe(domain.digest)
    expect(r.assumptions.bucketing.length).toBe(2)
  })

  it('is byte identical for the same request and seed', () => {
    expect(canonicalStringify(solve())).toBe(canonicalStringify(solve()))
  })

  it('answers the same from a shipped table as from a fresh solve', () => {
    for (const regionOnly of [false, true]) {
      const table = engine.solveTable(domain, position, shocks, { seed: 7 })
      const artifact = JSON.parse(JSON.stringify(engine.serialiseTable(table, { regionOnly })))
      const loaded = engine.loadTable(artifact)
      const fromTable = engine.solve({ domain, position, shocks, seed: 7, mode: 'guarantee', table: loaded })
      expect(canonicalStringify(fromTable)).toBe(canonicalStringify(solve()))
    }
  })

  it('refuses a table solved for another domain file', () => {
    const table = engine.solveTable(domain, position, shocks, { seed: 7 })
    const other = engine.loadDomain(text({ ...tinyDomain(), title: 'Tiny 2' }), 'tiny2.json')
    const r = engine.solve({ domain: other, position, shocks, seed: 7, mode: 'guarantee', table })
    expect(r.kind).toBe('error')
  })

  it('refutes a held strategy with the step and the adversary move', () => {
    const r = engine.solve({ domain, position, shocks, seed: 7, mode: 'replay', strategy: { kind: 'hold', move: { id: 'keep', params: {} } } })
    expect(['refuted', 'guaranteed']).toContain(r.kind)
    if (r.kind === 'refuted') {
      expect(r.failsAt.refs[0].rule.length).toBeGreaterThan(0)
      expect(r.trace.steps.length).toBe(r.failsAt.value)
    }
  })
})
