/**
 * The guard on canned strings. No network, no key, no engine run.
 */
import { describe, expect, it } from 'vitest'
import { canonicalFigure, formatFigure } from '../figures'
import { checkProse, extractNumbers } from '../guard'
import { buildReadout, explain, judgeProse } from '../prose'
import { fakeTransport, GUARANTEED } from './fixtures'

// The allowed set of the canned guaranteed result: 21, 17, 14, 36 is not in it, money 1234.56, 2345, 5000.
const built = buildReadout(GUARANTEED)!
const allowed = built.allowed

describe('the allowed set', () => {
  it('holds each figure of the result and the digits of its verdict sentences', () => {
    for (const n of ['21', '17', '14', '1234.56', '2345', '5000']) expect(allowed.has(n), n).toBe(true)
  })
  it('does not hold the seed, the horizon, a state count or an intermediate value', () => {
    for (const n of ['4417', '36', '123456', '9999999']) expect(allowed.has(n), n).toBe(false)
  })
})

describe('checkProse', () => {
  it('passes prose where every figure matches', () => {
    const prose = 'You clear the debt in at most 21 months, whatever happens. If each shock hits once it takes 17 months, and if nothing goes wrong 14.'
    expect(checkProse(prose, allowed)).toEqual({ ok: true })
  })

  it('rejects prose with one invented figure and names it', () => {
    const prose = 'You clear the debt in at most 21 months, but 18 months is more likely.'
    expect(checkProse(prose, allowed)).toEqual({ ok: false, reason: 'invented', offending: ['18'] })
  })

  it('passes a figure written with separators and a currency symbol', () => {
    expect(checkProse('The tightest point is €1,234.56 in cash.', allowed)).toEqual({ ok: true })
    expect(checkProse('The tightest point is 1 234,56 € in cash.', allowed)).toEqual({ ok: true })
    expect(checkProse('The tightest point is 1\u202f234,56 EUR in cash.', allowed)).toEqual({ ok: true })
    expect(checkProse('The tightest point is 1.234,56 in cash.', allowed)).toEqual({ ok: true })
    expect(checkProse('The best case keeps $5,000 aside.', allowed)).toEqual({ ok: true })
  })

  it('passes a figure written as a word', () => {
    expect(checkProse('Thirty six months is the horizon, and you finish in at most 21.', allowed)).toEqual({ ok: true })
    expect(checkProse('It takes about two years and a bit.', allowed)).toEqual({ ok: true })
  })

  it('falls back on an empty response', () => {
    expect(checkProse('', allowed)).toEqual({ ok: false, reason: 'empty', offending: [] })
    expect(checkProse('  \n\t ', allowed)).toEqual({ ok: false, reason: 'empty', offending: [] })
  })

  it('rejects a rounded figure', () => {
    expect(checkProse('The tightest point is about 1,235.', allowed).ok).toBe(false)
    expect(checkProse('The tightest point is about 1,200.', allowed).ok).toBe(false)
    expect(checkProse('The tightest point is 1,234.5.', allowed).ok).toBe(false)
  })

  it('rejects the raw integer in the smallest unit', () => {
    expect(checkProse('The tightest point is 123456.', allowed).ok).toBe(false)
  })

  it('reads every digit sequence, not only the first', () => {
    const r = checkProse('In at most 21 months, and 3 of those are tight, and 40 percent is spare.', allowed)
    expect(r).toEqual({ ok: false, reason: 'invented', offending: ['3', '40'] })
  })

  it('treats a number glued to a symbol or a word like any other', () => {
    expect(checkProse('A 12% drop over 6-month spells.', allowed).ok).toBe(false)
    expect(checkProse('Within 21-month windows.', allowed)).toEqual({ ok: true })
  })

  it('catches digits of another script and full width digits', () => {
    expect(checkProse('In at most \u0662\u0661 months.', allowed)).toMatchObject({ ok: false, reason: 'foreign-digits' })
    expect(checkProse('In at most \uff12\uff11 months.', allowed)).toEqual({ ok: true })
    expect(checkProse('In at most \uff13\uff16 months.', allowed).ok).toBe(false)
  })

  it('catches a vulgar fraction or a superscript', () => {
    expect(checkProse('About \u00bd of it.', allowed).ok).toBe(false)
    expect(checkProse('21\u00b2 months.', allowed).ok).toBe(false)
  })

  it('does not let a leading zero or a trailing zero change a number', () => {
    expect(checkProse('In at most 021 months, 17.0 and 14.00.', allowed)).toEqual({ ok: true })
  })

  it('does not let a thousands grouping turn a small figure into an allowed one', () => {
    expect(checkProse('In 2,1 months.', allowed).ok).toBe(false)
    expect(checkProse('In 0,021 months.', allowed).ok).toBe(false)
  })
})

describe('extractNumbers', () => {
  it('splits what is written into tokens', () => {
    expect(extractNumbers('1,234.56 and 12 345 and 7.5%').map((n) => n.token)).toEqual(['1,234.56', '12 345', '7.5'])
  })
})

describe('judgeProse', () => {
  it('turns an em dash into a comma before it checks', () => {
    expect(judgeProse('At most 21 months \u2014 and no more.', allowed)).toEqual({ ok: true })
  })
})

describe('explain with a scripted model', () => {
  it('shows the model text when the guard passes it', async () => {
    const t = fakeTransport({ text: { ok: true, text: 'You clear it in at most 21 months. If nothing goes wrong, 14.', model: 'openai/gpt-oss-20b' } })
    const e = await explain(GUARANTEED, { transport: t })
    expect(e.source).toBe('model')
    expect(e.text).toContain('at most 21 months')
    expect(e.rejection).toBeUndefined()
    expect(t.calls).toHaveLength(1)
    expect(t.calls[0]!.job).toBe('prose')
  })

  it('discards an invented figure, shows the template and records the rejection', async () => {
    const t = fakeTransport({ text: { ok: true, text: 'You clear it in at most 21 months, probably 19.' } })
    const e = await explain(GUARANTEED, { transport: t })
    expect(e.source).toBe('template')
    expect(e.text).not.toContain('probably')
    expect(e.rejection).toEqual({ reason: 'invented', offending: ['19'] })
    expect(e.note).toMatch(/not in the result/)
  })

  it('falls back on an empty response and says so', async () => {
    const e = await explain(GUARANTEED, { transport: fakeTransport({ text: { ok: true, text: '' } }) })
    expect(e.source).toBe('template')
    expect(e.rejection).toEqual({ reason: 'empty', offending: [] })
    expect(e.note).toBeTruthy()
  })
})

describe('figure forms', () => {
  it('writes and canonicalises the same number', () => {
    expect(formatFigure({ value: 123456, unit: 'money' }, { currency: '€' })).toBe('€1,234.56')
    expect(canonicalFigure({ value: 123456, unit: 'money' })).toBe('1234.56')
    expect(formatFigure({ value: 500000, unit: 'money' })).toBe('5,000')
    expect(formatFigure({ value: -50000, unit: 'money' })).toBe('-500')
    expect(formatFigure({ value: 1990, unit: 'rate' })).toBe('19.9%')
    expect(canonicalFigure({ value: 1990, unit: 'rate' })).toBe('19.9')
    expect(formatFigure({ value: 7, unit: 'steps' })).toBe('7')
    expect(canonicalFigure({ value: 5, unit: 'money' })).toBe('0.05')
  })
})
