/**
 * MOCK. Result objects shaped exactly like engine/types.ts, for building the
 * panels before the interface calls the engine.
 *
 * The figures are illustrative. They follow the shape of the reference screen
 * (a buffer, a two month drop, a long pay down, debt free in month 19) and
 * are NOT the output of a solve. Nothing in this file may be shipped as an
 * answer. When the engine is wired, every object here is replaced by the
 * return value of engine.solve.
 */
import type {
  AdversaryMove,
  Assumptions,
  DeclaredShock,
  Delta,
  Figure,
  Position,
  Reading,
  ReadingName,
  Ref,
  Result,
  Snapshot,
  Trace,
  TraceStep,
  UserMove,
} from '../../../engine/types'
import { READING_KIND, READING_STEPS_BOUND } from '../../../engine/types'
import { mockDomain, ref } from './domain'

export type GuaranteedResult = Extract<Result, { kind: 'guaranteed' }>
export type RefutedResult = Extract<Result, { kind: 'refuted' }>

const file = mockDomain.file
const SEED = 4417

// Every concrete move, in declaration order, as the engine enumerates them.
const bank: UserMove = { id: 'minimums_only', params: {} }
const highest: UserMove = { id: 'target_highest_rate', params: {} }
const smallest: UserMove = { id: 'target_smallest', params: {} }
const buffers: UserMove[] = [0, 1, 2, 3, 4, 5, 6].map((n) => ({ id: 'hold_buffer', params: { target_months: n } }))
const userMoves: UserMove[] = [bank, highest, smallest, ...buffers]

const position: Position = {
  income: 250_000,
  charges: 150_000,
  cash: 0,
  debts: [
    { name: 'Moto loan', balance: 500_000, rate: 1400, minimum: 20_000, variable: false },
    { name: 'Cousin', balance: 180_000, rate: 0, minimum: 10_000, variable: false },
  ],
}

const shocks: DeclaredShock[] = [
  { id: 'income_drop', times: 1, lasts: 2, from_step: 0, params: { fraction: 3333 } },
  { id: 'unplanned_expense', times: 0, lasts: 1, from_step: 0, params: { amount: 0 } },
  { id: 'rate_rise', times: 0, lasts: 1, from_step: 0, params: { points: 0 } },
]

const assumptions: Assumptions = {
  domain: file.id,
  version: file.version,
  domainDigest: mockDomain.digest,
  position,
  shocks,
  horizon: file.step.horizon,
  bucketing: [
    { path: 'cash', bucket: 10_000, round: 'down', boundaries: [] },
    { path: 'debts[0].balance', bucket: 10_000, round: 'up', boundaries: [] },
    { path: 'debts[1].balance', bucket: 10_000, round: 'up', boundaries: [] },
  ],
  userMoves,
  scope: 'This holds for the rules in this domain file, the figures given and the limits declared, and for nothing outside them.',
}

const figure = (value: number, unit: Figure['unit'], refs: readonly [Ref, ...Ref[]], at?: number): Figure =>
  at === undefined ? { value, unit, refs } : { value, unit, refs, at }

/** One month of a mock line: the move, the shocks fired, and the fields after it. */
interface Row {
  readonly move: UserMove
  readonly fire?: readonly string[]
  readonly cash: number
  readonly moto: number
  readonly cousin: number
}

const NONE: AdversaryMove = { fire: [] }

function line(rows: readonly Row[]): { steps: TraceStep[]; snapshots: Snapshot[] } {
  const debts = position.debts as readonly { balance: number }[]
  let prev = { cash: position.cash as number, moto: debts[0]!.balance, cousin: debts[1]!.balance }
  let remaining = 1
  let inForce = 0
  const steps: TraceStep[] = []
  const snapshots: Snapshot[] = []
  rows.forEach((r, i) => {
    const fired = r.fire ?? []
    if (fired.includes('income_drop')) { remaining = 0; inForce = 2 }
    const shocked = inForce > 0
    const pays = r.move.id !== 'minimums_only'
    const deltas: Delta[] = []
    const push = (path: string, from: number, to: number, rule: string) => {
      if (from !== to) deltas.push({ path, from, to, ref: ref(rule) })
    }
    push('cash', prev.cash, r.cash, shocked ? 'income_drop' : 'surplus')
    push('debts[0].balance', prev.moto, r.moto, pays ? 'no_negative' : 'minimum_first')
    push('debts[1].balance', prev.cousin, r.cousin, pays ? 'no_negative' : 'minimum_first')
    if (inForce > 0) inForce -= 1
    const after: Snapshot = {
      step: i + 1,
      fields: { cash: r.cash, 'debts[0].balance': r.moto, 'debts[1].balance': r.cousin },
      shocks: {
        income_drop: { remaining, inForce, fired: 1 - remaining },
        unplanned_expense: { remaining: 0, inForce: 0, fired: 0 },
        rate_rise: { remaining: 0, inForce: 0, fired: 0 },
      },
    }
    steps.push({ step: i + 1, userMove: r.move, adversaryMove: fired.length > 0 ? { fire: [...fired] } : NONE, deltas, after })
    snapshots.push(after)
    prev = { cash: r.cash, moto: r.moto, cousin: r.cousin }
  })
  return { steps, snapshots }
}

const k = (n: number) => n * 1000

// The guaranteed line: bank for three months, the drop lands in months 4 and
// 5, rebuild for three months, then everything on the highest rate.
const provedRows: Row[] = [
  { move: bank, cash: k(60), moto: k(486), cousin: k(170) },
  { move: bank, cash: k(120), moto: k(472), cousin: k(160) },
  { move: bank, cash: k(180), moto: k(458), cousin: k(150) },
  { move: bank, fire: ['income_drop'], cash: k(111), moto: k(444), cousin: k(140) },
  { move: bank, cash: k(42), moto: k(430), cousin: k(130) },
  { move: bank, cash: k(82), moto: k(416), cousin: k(120) },
  { move: bank, cash: k(122), moto: k(402), cousin: k(110) },
  { move: bank, cash: k(162), moto: k(388), cousin: k(100) },
  ...[352, 316, 280, 244, 208, 172, 136, 100, 64, 28, 0].map((moto, i) => ({
    move: highest,
    cash: k(162),
    moto: k(moto),
    cousin: k(Math.max(0, 90 - 10 * i)),
  })),
]

// The same plan with no shock: the projections.
const calmRows: Row[] = [
  { move: bank, cash: k(60), moto: k(486), cousin: k(170) },
  { move: bank, cash: k(120), moto: k(472), cousin: k(160) },
  { move: bank, cash: k(180), moto: k(458), cousin: k(150) },
  ...zip(
    [414, 370, 326, 282, 238, 194, 150, 106, 62, 18, 0, 0, 0, 0],
    [140, 130, 120, 110, 100, 90, 80, 70, 60, 50, 36, 22, 8, 0],
  ).map(([moto, cousin]) => ({ move: highest, cash: k(180), moto: k(moto), cousin: k(cousin) })),
]

function zip(a: readonly number[], b: readonly number[]): [number, number][] {
  return a.map((x, i) => [x, b[i] ?? 0])
}

function reading(name: ReadingName, rows: readonly Row[], outcome: Reading['outcome']): Reading {
  const { steps, snapshots } = line(rows)
  const spec = file.readings[name]
  const n = steps.length
  let low = snapshots[0]!
  for (const s of snapshots) if ((s.fields['cash'] ?? 0) < (low.fields['cash'] ?? 0)) low = s
  const template = outcome === 'win' ? spec.verdict.win : outcome === 'ruin' ? spec.verdict.ruin : spec.verdict.frontier
  const trace: Trace = { steps, end: outcome }
  return {
    name,
    kind: READING_KIND[name],
    label: spec.label,
    ref: ref(spec.rule),
    outcome,
    steps: figure(n, 'steps', [ref(outcome === 'ruin' ? 'default_if' : 'debt_free')]),
    stepsBound: READING_STEPS_BOUND[name],
    verdict: template.split('{steps}').join(String(n)),
    tightest: figure(low.fields['cash'] ?? 0, 'money', [ref('lowest_reserve')], low.step),
    trace,
  }
}

const guaranteedReading = reading('guaranteed', provedRows, 'win')

/** The proved plan: hold a buffer through the worst drop, then pay down. */
export const provedResult: GuaranteedResult = {
  kind: 'guaranteed',
  seed: SEED,
  assumptions,
  plan: { firstMove: bank, tableRootKey: 'mock-root' },
  steps: guaranteedReading.steps,
  stepsBound: 'at_most',
  tightest: guaranteedReading.tightest,
  readings: {
    favourable: reading('favourable', calmRows, 'win'),
    typical: reading('typical', calmRows, 'win'),
    guaranteed: guaranteedReading,
  },
}

// The user's plan, everything on the highest rate from month 1, replayed
// against the declared limits. The drop lands in months 6 and 7 and the
// minimums cannot be paid in month 7.
const userRows: Row[] = [
  { move: highest, cash: 0, moto: k(434), cousin: k(170) },
  { move: highest, cash: 0, moto: k(367), cousin: k(160) },
  { move: highest, cash: 0, moto: k(299), cousin: k(150) },
  { move: highest, cash: 0, moto: k(230), cousin: k(140) },
  { move: highest, cash: 0, moto: k(160), cousin: k(130) },
  { move: highest, fire: ['income_drop'], cash: 0, moto: k(143), cousin: k(120) },
  { move: highest, cash: 0, moto: k(143), cousin: k(120) },
]
const userLine = line(userRows)

/** The user's plan fails inside the declared limits. */
export const userPlanRefuted: RefutedResult = {
  kind: 'refuted',
  seed: SEED,
  assumptions,
  failsAt: figure(7, 'steps', [ref('default_if')], 7),
  adversaryMove: { fire: ['income_drop'] },
  state: userLine.snapshots[userLine.snapshots.length - 1]!,
  trace: { steps: userLine.steps, end: 'ruin' },
}

/**
 * The user's plan with nothing going wrong: the favourable reading of a
 * replay of the same strategy. A projection, never a guarantee.
 */
export const userPlanCalm: Reading = reading(
  'favourable',
  calmRows.map((r) => ({ ...r, move: highest })),
  'win',
)
