/** Canned objects for the tests. No engine run, no network. */
import type { Figure, Reading, Result } from '../../../../engine/types'
import type { LlmReply, LlmTransport } from '../transport'

const ref = { domain: 'x', version: 1, rule: 'r', line: 1 } as const

export const fig = (value: number, unit: Figure['unit']): Figure => ({ value, unit, refs: [ref] })

const trace = { steps: [], end: 'win' } as const

function reading(name: Reading['name'], kind: Reading['kind'], verdict: string, steps: number, tightest: number, outcome: Reading['outcome'] = 'win'): Reading {
  return {
    name,
    kind,
    label: name,
    ref,
    outcome,
    steps: fig(steps, 'steps'),
    stepsBound: kind === 'guarantee' ? 'at_most' : 'exact',
    verdict,
    tightest: fig(tightest, 'money'),
    trace,
  } as unknown as Reading
}

const assumptions = {
  domain: 'x',
  version: 1,
  domainDigest: 'abc',
  position: {},
  shocks: [],
  horizon: 36,
  bucketing: [],
  userMoves: [],
  scope: 'The proof holds for this model and these limits only.',
} as const

export const GUARANTEED = {
  kind: 'guaranteed',
  seed: 4417,
  assumptions,
  plan: { firstMove: {}, tableRootKey: 'k' },
  steps: fig(21, 'steps'),
  stepsBound: 'at_most',
  tightest: fig(123456, 'money'),
  readings: {
    guaranteed: reading('guaranteed', 'guarantee', 'Debt free in at most 21 months, whatever the world does.', 21, 123456),
    typical: reading('typical', 'projection', 'Debt free in 17 months, if each shock hits once halfway through.', 17, 234500),
    favourable: reading('favourable', 'projection', 'Debt free in 14 months, if nothing goes wrong.', 14, 500000),
  },
} as unknown as Result

export const NOT_GUARANTEED = {
  kind: 'not_guaranteed',
  seed: 1,
  assumptions,
  best: { firstMove: {}, tableRootKey: 'k' },
  defeat: trace,
  readings: {
    guaranteed: reading('guaranteed', 'guarantee', 'Default in month 9, in the worst case.', 9, -50000, 'ruin'),
    typical: reading('typical', 'projection', 'Debt free in 20 months, if each shock hits once halfway through.', 20, 10000),
    favourable: reading('favourable', 'projection', 'Debt free in 15 months, if nothing goes wrong.', 15, 20000),
  },
} as unknown as Result

export const UNRESOLVED = { kind: 'unresolved', seed: 1, assumptions, states: 9_999_999 } as unknown as Result

/** A transport that answers from a script and counts what it was asked. */
export function fakeTransport(script: {
  text?: LlmReply
  voice?: LlmReply
  probe?: { text: boolean; voice: boolean }
}): LlmTransport & { calls: { job: string; system: string; user: string }[]; voiceCalls: number } {
  const t = {
    calls: [] as { job: string; system: string; user: string }[],
    voiceCalls: 0,
    async probe() {
      return script.probe ?? { text: true, voice: true }
    },
    async text(job: 'form' | 'prose', system: string, user: string): Promise<LlmReply> {
      t.calls.push({ job, system, user })
      return script.text ?? { ok: false, reason: 'offline' }
    },
    async voice(): Promise<LlmReply> {
      t.voiceCalls += 1
      return script.voice ?? { ok: false, reason: 'offline' }
    },
  }
  return t
}
