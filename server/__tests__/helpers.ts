/** Requests built the way the browser builds them, from the shipped domain files. No network. */
import type { Figure, Reading, ReadingName, Result, Unit } from '../../engine/types.ts'
import { READING_KIND, READING_STEPS_BOUND } from '../../engine/types.ts'
import { SCOPE } from '../../engine/src/solve/solve.ts'
import { buildFormPrompt } from '../../ui/src/llm/form.ts'
import { buildProseMessages, buildReadout } from '../../ui/src/llm/prose.ts'
import { readDomainSpecs, type DomainSpec } from '../domains.ts'

export const DOMAINS = readDomainSpecs()

function byId(id: string): DomainSpec {
  const d = DOMAINS.find((x) => x.id === id)
  if (d === undefined) throw new Error(`the tests expect the shipped domain file ${id} in domains/`)
  return d
}

/** A domain with money fields and a list. */
export const FIRST: DomainSpec = byId('debt-and-solvency')
/** A domain with int fields and no list. */
export const SECOND: DomainSpec = byId('clinic-power')

const ref = (d: DomainSpec) => ({ domain: d.id, version: d.version, rule: 'r', line: 1 })
const fig = (d: DomainSpec, value: number, unit: Unit): Figure => ({ value, unit, refs: [ref(d)] })

function reading(d: DomainSpec, name: ReadingName, outcome: Reading['outcome'], steps: number, tightest: number, unit: Unit): Reading {
  const spec = d.readings[name]
  return {
    name,
    kind: READING_KIND[name],
    label: spec.label,
    ref: ref(d),
    outcome,
    steps: fig(d, steps, 'steps'),
    stepsBound: READING_STEPS_BOUND[name],
    verdict: spec.verdict[outcome].split('{steps}').join(String(steps)),
    tightest: fig(d, tightest, unit),
    trace: { steps: [], end: outcome },
  }
}

const assumptions = (d: DomainSpec) => ({
  domain: d.id,
  version: d.version,
  domainDigest: 'd',
  position: {},
  shocks: [],
  horizon: 36,
  bucketing: [],
  userMoves: [],
  scope: SCOPE,
})

/** A guaranteed result: 21 steps guaranteed, 17 typical, 14 favourable, tight point 1,234.56. */
export function guaranteed(d: DomainSpec = FIRST, unit: Unit = 'money'): Result {
  return {
    kind: 'guaranteed',
    seed: 4417,
    assumptions: assumptions(d),
    plan: { firstMove: { move: 'm', params: {} }, tableRootKey: 'k' },
    steps: fig(d, 21, 'steps'),
    stepsBound: 'at_most',
    tightest: fig(d, 123456, unit),
    readings: {
      guaranteed: reading(d, 'guaranteed', 'win', 21, 123456, unit),
      typical: reading(d, 'typical', 'win', 17, 234500, unit),
      favourable: reading(d, 'favourable', 'win', 14, 500000, unit),
    },
  } as unknown as Result
}

export function notGuaranteed(d: DomainSpec = FIRST): Result {
  return {
    kind: 'not_guaranteed',
    seed: 1,
    assumptions: assumptions(d),
    best: { firstMove: { move: 'm', params: {} }, tableRootKey: 'k' },
    defeat: { steps: [], end: 'ruin' },
    readings: {
      guaranteed: reading(d, 'guaranteed', 'ruin', 9, -50000, 'money'),
      typical: reading(d, 'typical', 'win', 20, 10000, 'money'),
      favourable: reading(d, 'favourable', 'win', 15, 20000, 'money'),
    },
  } as unknown as Result
}

export function refuted(d: DomainSpec = FIRST): Result {
  return {
    kind: 'refuted',
    seed: 1,
    assumptions: assumptions(d),
    failsAt: fig(d, 7, 'steps'),
    adversaryMove: { shocks: [] },
    state: { step: 7, fields: {} },
    trace: { steps: [], end: 'ruin' },
  } as unknown as Result
}

export const enc = (v: unknown): Uint8Array => new TextEncoder().encode(JSON.stringify(v))

export function formBody(d: DomainSpec, text: string) {
  return { job: 'form', ...buildFormPrompt(d.position_schema, text) }
}

export function proseBody(result: Result) {
  return { job: 'prose', ...buildProseMessages(buildReadout(result)!.readout) }
}
