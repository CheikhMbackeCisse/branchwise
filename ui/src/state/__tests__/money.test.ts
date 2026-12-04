/**
 * Money typed by a person, read by the engine, written back on the screen.
 * The defect this guards: 15000 typed in the form reached the engine as 15000
 * hundredths, so the screen showed 150.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { LoadedDomain } from '../../../../engine/types'
import { formatFigure } from '../../llm/figures'
import { FMT, MONEY_PLACES } from '../../format'
import { fromRaw, initialForm, toRaw } from '../formState'
import { minorToMoneyText, moneyTextToMinor } from '../money'

const P = MONEY_PLACES

describe('moneyTextToMinor', () => {
  it.each([
    ['15000', 1_500_000],
    ['15 000', 1_500_000],
    ['15\u00a0000', 1_500_000],
    ['15,000', 1_500_000],
    ['15.000', 1_500_000],
    ['1 500 000', 150_000_000],
    ['15,000.50', 1_500_050],
    ['15.000,50', 1_500_050],
    ['15 000,5', 1_500_050],
    ['1,5', 150],
    ['1.5', 150],
    ['0.07', 7],
    ['0', 0],
    ['-250', -25_000],
    // One mark and three digits after a group that does not start with 0: thousands.
    ['15.001', 1_500_100],
    ['1,500', 150_000],
  ] as const)('%j is %d', (text, minor) => {
    expect(moneyTextToMinor(text, P)).toBe(minor)
  })

  it.each([
    '',
    'abc',
    '15k',
    '1.234.5',
    '1,23,456',
    '1.2.3,4',
    '1 00',
    // A leading 0 is never a thousands group, so this is three decimal places: refused.
    '0,999',
    '9'.repeat(20),
  ])('refuses %j', (text) => {
    expect(moneyTextToMinor(text, P)).toBeNull()
  })

  it('never rounds: more places than the currency has is refused', () => {
    expect(moneyTextToMinor('10.5555', P)).toBeNull()
    expect(moneyTextToMinor('0,555', P)).toBeNull()
    expect(moneyTextToMinor('1 000.555', P)).toBeNull()
  })
})

describe('round trip', () => {
  const minor = fc.integer({ min: -1e12, max: 1e12 })

  it('smallest unit to text and back is the same integer', () => {
    fc.assert(fc.property(minor, (n) => moneyTextToMinor(minorToMoneyText(n, P), P) === n), { numRuns: 2000 })
  })

  it('text a person writes comes back unchanged', () => {
    // Plain amounts as people type them: whole units, or with the full two decimals.
    const typed = fc
      .tuple(fc.integer({ min: 0, max: 1e10 }), fc.option(fc.integer({ min: 1, max: 99 }), { nil: undefined }))
      .map(([w, f]) => (f === undefined ? String(w) : `${w}.${String(f).padStart(2, '0')}`))
    fc.assert(
      fc.property(typed, (t) => {
        const n = moneyTextToMinor(t, P)
        return n !== null && minorToMoneyText(n, P) === t
      }),
      { numRuns: 2000 },
    )
  })

  it('grouped text reaches the engine as the same amount as plain text', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1e12 }), (w) => {
        const grouped = formatFigure({ value: w * 100, unit: 'money' }, FMT)
        return moneyTextToMinor(grouped, P) === w * 100
      }),
      { numRuns: 2000 },
    )
  })
})

// A domain with every kind of money field the form handles: a scalar, a list
// item, a shock parameter, and a default in the smallest unit.
const domain = {
  file: {
    position_schema: {
      income: { type: 'money', label: 'Income', required: true },
      cash: { type: 'money', label: 'Cash', default: 250_000 },
      debts: {
        type: 'list',
        label: 'Debts',
        min: 1,
        max: 2,
        item: { balance: { type: 'money', label: 'Balance' }, rate: { type: 'rate', label: 'Rate', default: 0 } },
      },
    },
    adversary: {
      label: 'the world',
      declared_by_user: true,
      shocks: [{ id: 'expense', label: 'Expense', rule: 'x', times: { default: 1 }, lasts: { default: 1 }, from_step: { default: 0 }, params: { amount: { type: 'money', default: 0 } } }],
    },
  },
} as unknown as LoadedDomain

describe('the form', () => {
  it('sends what a person typed to the engine in the smallest unit', () => {
    const form = initialForm(domain)
    form.position['income'] = '15 000'
    form.position['debts'] = [{ balance: '15000', rate: '19.9' }]
    form.shocks['expense']!.params['amount'] = '1,500.50'
    const raw = toRaw(domain, form)
    expect(raw.position['income']).toBe(1_500_000)
    expect(raw.position['cash']).toBe(250_000)
    expect((raw.position['debts'] as { balance: number }[])[0]!.balance).toBe(1_500_000)
    expect((raw.shocks['expense'] as { params: { amount: number } }).params.amount).toBe(150_050)
  })

  it('shows a default in the smallest unit as a person writes it', () => {
    expect(initialForm(domain).position['cash']).toBe('2500')
  })

  it('reads its own raw values back to the same text', () => {
    const form = initialForm(domain)
    form.position['income'] = '15000'
    form.position['debts'] = [{ balance: '600.25', rate: '8' }]
    form.shocks['expense']!.params['amount'] = '1500'
    const back = fromRaw(domain, toRaw(domain, form))
    expect(back.position['income']).toBe('15000')
    expect(back.position['cash']).toBe('2500')
    expect((back.position['debts'] as Record<string, string>[])[0]).toEqual({ balance: '600.25', rate: '8' })
    expect(back.shocks['expense']!.params['amount']).toBe('1500')
  })

  it('passes text it cannot read to the engine unchanged, so the engine names the field', () => {
    const form = initialForm(domain)
    form.position['income'] = '15k'
    expect(toRaw(domain, form).position['income']).toBe('15k')
  })
})
