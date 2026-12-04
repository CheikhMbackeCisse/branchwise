/**
 * Result object into prose, and the plain template that replaces it.
 *
 * The model receives the readout of the result: the verdict sentences, the
 * step counts, the tightest point and the scope sentence. It never receives a
 * table, a state count, a trace or any intermediate figure.
 *
 * Every figure the model may write is built here, from the same object, in the
 * same function that builds the prompt, so the two cannot drift apart. The
 * guard then checks the prose against that set. A prose that fails is thrown
 * away and the template is shown, with the reason recorded.
 */
import type { Reading, Result } from '../../../engine/types'
import { canonicalFigure, formatFigure, type FormatOptions } from './figures'
import { checkProse, numbersIn, type GuardVerdict } from './guard'
import { offlineNote, type LlmTransport } from './transport'

export interface ExplainOptions extends FormatOptions {
  /** Absent means offline: the template is returned and nothing is called. */
  readonly transport?: LlmTransport | undefined
  /** The domain's label for the tight point. */
  readonly tightPointLabel?: string
}

export interface Rejection {
  readonly reason: 'empty' | 'invented' | 'foreign-digits'
  /** The digit sequences that were not in the result. Empty for an empty answer. */
  readonly offending: readonly string[]
}

export interface Explanation {
  readonly text: string
  readonly source: 'model' | 'template'
  /** Set when the model's prose was thrown away. The interface shows it. */
  readonly rejection?: Rejection
  /** One line for the screen when the template stands in for the model. */
  readonly note?: string
  readonly model?: string
}

export interface ReadoutReading {
  readonly name: string
  readonly kind: 'guarantee' | 'projection'
  readonly label: string
  readonly outcome: string
  readonly verdict: string
  readonly steps: string
  readonly stepsBound: 'at_most' | 'exact'
  readonly tightest: string
}

/** What the model is given. Strings only: a figure is already written the way the screen writes it. */
export interface Readout {
  readonly kind: 'guaranteed' | 'not_guaranteed' | 'refuted'
  readonly scope: string
  readonly readings?: readonly ReadoutReading[]
  readonly failsAt?: string
}

const ORDER = ['guaranteed', 'typical', 'favourable'] as const

function readoutReading(r: Reading, allowed: Set<string>, fmt: FormatOptions): ReadoutReading {
  allowed.add(canonicalFigure(r.steps, fmt))
  allowed.add(canonicalFigure(r.tightest, fmt))
  for (const s of [r.label, r.verdict]) for (const n of numbersIn(s)) allowed.add(n)
  return {
    name: r.name,
    kind: r.kind,
    label: r.label,
    outcome: r.outcome,
    verdict: r.verdict,
    steps: formatFigure(r.steps, fmt),
    stepsBound: r.stepsBound,
    tightest: formatFigure(r.tightest, fmt),
  }
}

/**
 * The readout and the set of numbers the prose may contain. Null when there is
 * nothing to explain: an unresolved position or an engine error carries no
 * readout, so the model is not asked.
 */
export function buildReadout(result: Result, fmt: FormatOptions = {}): { readout: Readout; allowed: ReadonlySet<string> } | null {
  const allowed = new Set<string>()
  switch (result.kind) {
    case 'guaranteed':
    case 'not_guaranteed': {
      for (const n of numbersIn(result.assumptions.scope)) allowed.add(n)
      const readings = ORDER.map((name) => readoutReading(result.readings[name], allowed, fmt))
      return { readout: { kind: result.kind, scope: result.assumptions.scope, readings }, allowed }
    }
    case 'refuted': {
      for (const n of numbersIn(result.assumptions.scope)) allowed.add(n)
      allowed.add(canonicalFigure(result.failsAt, fmt))
      return { readout: { kind: 'refuted', scope: result.assumptions.scope, failsAt: formatFigure(result.failsAt, fmt) }, allowed }
    }
    case 'unresolved':
    case 'error':
      return null
  }
}

export const PROSE_SYSTEM = [
  'You explain a result to a person who must decide what to do. You write plain prose from the data you are given and from nothing else.',
  'Rules:',
  '- Write two to four short sentences. No lists, no headings, no markdown, no dashes used as pauses.',
  '- Every figure you write must be copied exactly as it appears in the data, with the same digits and the same separators.',
  '- Write any quantity that is not in the data as a word, for example "a few months" or "twice". Never write a digit that is not in the data.',
  '- Do not add, subtract, round, convert or compare figures.',
  '- A reading of kind "projection" is a projection. Never call it proved, guaranteed or certain.',
  '- Only a reading of kind "guarantee" may be called a guarantee, and only next to the scope sentence.',
  '- If the data kind is "not_guaranteed", begin with the sentence "No guarantee exists for this position inside the stated limits." That is a result, not a failure. The reading named "guaranteed" is then the worst case the limits allow. Call it the worst case, never a guarantee.',
  '- If the data kind is "refuted", say the proposed plan fails inside the stated limits.',
  '- Give no advice beyond the data.',
].join('\n')

export function buildProseMessages(readout: Readout): { system: string; user: string } {
  return { system: PROSE_SYSTEM, user: `Data (JSON):\n${JSON.stringify(readout)}` }
}

/** The plain sentences, formatted straight from the result object. No model is involved. */
export function renderTemplate(result: Result, options: ExplainOptions = {}): string {
  const tight = options.tightPointLabel ?? 'Tightest point'
  switch (result.kind) {
    case 'guaranteed':
    case 'not_guaranteed': {
      const g = result.readings.guaranteed
      const lines: string[] = []
      if (result.kind === 'guaranteed') {
        lines.push(g.verdict)
      } else {
        lines.push('No guarantee exists for this position inside the limits you declared.')
        lines.push(g.verdict)
      }
      lines.push(`${tight}: ${formatFigure(g.tightest, options)}.`)
      for (const name of ['typical', 'favourable'] as const) {
        lines.push(`Projection only. ${result.readings[name].verdict}`)
      }
      lines.push(result.assumptions.scope)
      return lines.join('\n')
    }
    case 'refuted':
      return [
        `The plan fails at step ${formatFigure(result.failsAt, options)}, in a world your limits allow.`,
        'A plan that fails inside your own limits is not a guarantee.',
        result.assumptions.scope,
      ].join('\n')
    case 'unresolved':
      return 'No answer. This position is too large to solve inside the limits. It is neither a guarantee nor a defeat.'
    case 'error':
      return `The engine could not solve this. ${result.message}`
  }
}

/** Em and en dashes are not allowed in copy. Replaced before the guard sees the prose. */
function tidy(text: string): string {
  return text.replace(/\s*[\u2014\u2013]\s*/g, ', ').trim()
}

export function judgeProse(prose: string, allowed: ReadonlySet<string>): GuardVerdict {
  return checkProse(tidy(prose), allowed)
}

const REJECTED_NOTE = 'The model wrote a figure that is not in the result, so its text was discarded. This is the plain summary.'

/**
 * Prose for a result. Falls back to the template on any failure and says so in
 * one line. The text is the model's only when the guard passes it.
 *
 * Do not call this for a sample scenario. A sample is answered from its
 * artefact with renderTemplate and no network.
 */
export async function explain(result: Result, options: ExplainOptions = {}): Promise<Explanation> {
  const template = renderTemplate(result, options)
  const built = buildReadout(result, options)
  if (built === null || options.transport === undefined) return { text: template, source: 'template' }

  const { system, user } = buildProseMessages(built.readout)
  const reply = await options.transport.text('prose', system, user)
  if (!reply.ok) {
    return { text: template, source: 'template', note: offlineNote(reply.reason, 'This is the plain summary.') }
  }
  const prose = tidy(reply.text)
  const verdict = checkProse(prose, built.allowed)
  if (!verdict.ok) {
    const rejection: Rejection = { reason: verdict.reason, offending: verdict.offending }
    return {
      text: template,
      source: 'template',
      rejection,
      note: verdict.reason === 'empty' ? 'The model returned nothing. This is the plain summary.' : REJECTED_NOTE,
    }
  }
  return { text: prose, source: 'model', ...(reply.model === undefined ? {} : { model: reply.model }) }
}
