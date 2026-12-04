/**
 * The two text operations the proxy performs, and nothing else.
 *
 *   form   free text into a filled form matching a domain file's input schema
 *   prose  an engine result into prose that uses only figures of that result
 *
 * The browser builds its request with ui/src/llm (buildFormPrompt,
 * buildProseMessages). The proxy does not forward what it is given. It
 * recognises the request as one of the two operations, rebuilds the messages
 * with the same functions from the parts it has checked, and sends only those.
 * A request that is not exactly one of the two operations is refused, so the
 * key cannot be used for any other prompt.
 *
 * The model's answer is checked here too, before it leaves the server:
 *   form   every key is a field of the schema and every value passes the
 *          field's type and bounds; anything else becomes null
 *   prose  every number in the text is a figure of the result (the same guard
 *          the browser runs); otherwise the prose is refused
 * The browser runs its own checks again. The model never produces a number the
 * engine reads: a filled form is confirmed by the user and parsed by the
 * engine's parsePosition, never solved from here.
 */
import { buildFormPrompt, MAX_TEXT_CHARS, validateFormReply } from '../ui/src/llm/form.ts'
import { extractNumbers, numbersIn, type GuardVerdict } from '../ui/src/llm/guard.ts'
import { buildProseMessages, judgeProse, PROSE_SYSTEM, type Readout, type ReadoutReading } from '../ui/src/llm/prose.ts'
import { READING_KIND, READING_STEPS_BOUND, type ReadingName, type ReadingSpec, type ScalarFieldSpec, type VerdictTemplates } from '../engine/types.ts'
import { SCOPE } from '../engine/src/solve/solve.ts'
import type { DomainSpec } from './domains.ts'

// ---------------------------------------------------------------------------
// form
// ---------------------------------------------------------------------------

export interface FormOperation {
  readonly job: 'form'
  readonly domain: DomainSpec
  readonly system: string
  readonly user: string
}

const USER_TEXT = /^<user_text>\n([\s\S]*)\n<\/user_text>$/

/** The form operation for this request, or null when it is not one. */
export function recogniseForm(system: string, user: string, domains: readonly DomainSpec[]): FormOperation | null {
  const domain = domains.find((d) => buildFormPrompt(d.position_schema, '').system === system)
  if (domain === undefined) return null
  const m = USER_TEXT.exec(user)
  if (m === null) return null
  const text = m[1]!
  // The browser trims the text and caps its length. A tag inside it would let
  // the text pose as something other than data.
  if (text === '' || text !== text.trim() || text.length > MAX_TEXT_CHARS || /<\/?user_text\b/i.test(text)) return null
  return { job: 'form', domain, ...buildFormPrompt(domain.position_schema, text) }
}

/** The JSON object in a model's answer, which may be wrapped in a fence or a sentence. */
export function parseJsonObject(text: string): Record<string, unknown> | null {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  const attempt = (s: string): unknown => {
    try {
      return JSON.parse(s)
    } catch {
      return undefined
    }
  }
  let parsed = attempt(trimmed)
  if (parsed === undefined) {
    const a = trimmed.indexOf('{')
    const b = trimmed.lastIndexOf('}')
    if (a >= 0 && b > a) parsed = attempt(trimmed.slice(a, b + 1))
  }
  return isObject(parsed) ? parsed : null
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/** Null when the value passes the field's type and bounds, else the reason. Uses the browser's own check. */
function scalarProblem(spec: ScalarFieldSpec, value: unknown): string | null {
  const checked = validateFormReply({ v: spec }, { v: value })
  if (checked.values.v !== undefined) return null
  return checked.dropped[0]?.replace(/^v: /, '') ?? 'does not match the field'
}

export interface CheckedForm {
  /** Keys are exactly the schema's fields. A value is the model's own, in the model's units, or null. */
  readonly form: Record<string, unknown>
  /** What was removed, as "path: reason". For the screen, never for the engine. */
  readonly dropped: string[]
}

/**
 * Keeps only what matches the schema. Values stay as the model wrote them
 * (whole currency units, percents): the browser converts them, so the result
 * of its own check is unchanged by this one.
 */
export function checkFormReply(domain: DomainSpec, modelText: string): CheckedForm | null {
  const raw = parseJsonObject(modelText)
  if (raw === null) return null
  const schema = domain.position_schema
  const form: Record<string, unknown> = {}
  const dropped: string[] = []
  for (const k of Object.keys(raw)) if (!(k in schema)) dropped.push(`${k}: unknown field`)

  const scalar = (path: string, spec: ScalarFieldSpec, v: unknown): unknown => {
    if (v === undefined || v === null) return null
    const problem = scalarProblem(spec, v)
    if (problem === null) return v
    dropped.push(`${path}: ${problem}`)
    return null
  }

  for (const [name, spec] of Object.entries(schema)) {
    const v = raw[name]
    if (spec.type !== 'list') {
      form[name] = scalar(name, spec, v)
      continue
    }
    if (v === undefined || v === null) {
      form[name] = null
      continue
    }
    if (!Array.isArray(v)) {
      dropped.push(`${name}: not a list`)
      form[name] = null
      continue
    }
    if (v.length > spec.max) dropped.push(`${name}: more than ${spec.max} entries`)
    const rows: Record<string, unknown>[] = []
    v.slice(0, spec.max).forEach((row: unknown, i: number) => {
      if (!isObject(row)) {
        dropped.push(`${name}[${i}]: not an entry`)
        return
      }
      for (const k of Object.keys(row)) if (!(k in spec.item)) dropped.push(`${name}[${i}].${k}: unknown field`)
      const item: Record<string, unknown> = {}
      let any = false
      for (const [f, fs] of Object.entries(spec.item)) {
        item[f] = scalar(`${name}[${i}].${f}`, fs, row[f])
        if (item[f] !== null) any = true
      }
      if (any) rows.push(item)
    })
    form[name] = rows.length > 0 ? rows : null
  }
  return { form, dropped }
}

// ---------------------------------------------------------------------------
// prose
// ---------------------------------------------------------------------------

export interface ProseOperation {
  readonly job: 'prose'
  readonly readout: Readout
  /** The canonical numbers the prose may contain, read from the readout. */
  readonly allowed: ReadonlySet<string>
  readonly system: string
  readonly user: string
}

const DATA_PREFIX = 'Data (JSON):\n'
/** The order buildReadout writes the readings in. */
const ORDER: readonly ReadingName[] = ['guaranteed', 'typical', 'favourable']
const READING_KEYS = ['name', 'kind', 'label', 'outcome', 'verdict', 'steps', 'stepsBound', 'tightest']
const OUTCOMES = new Set(['win', 'ruin', 'frontier'])
/** A step count as formatFigure writes it. */
const STEPS = /^\d{1,9}$/
/** Any figure as formatFigure writes it: an optional sign and short currency prefix, grouped digits, decimals, percent. */
const FIGURE = /^-?\P{Nd}{0,4}(?:\d{1,3}(?:,\d{3})+|\d{1,15})(?:\.\d{1,6})?%?$/u

function hasExactly(o: Record<string, unknown>, keys: readonly string[]): boolean {
  const own = Object.keys(o)
  return own.length === keys.length && keys.every((k) => typeof o[k] === 'string')
}

function escape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** The verdict sentence is the domain's template with {steps} filled by a number, and nothing else. */
function fills(template: string, verdict: string): boolean {
  return new RegExp(`^${template.split('{steps}').map(escape).join('\\d{1,9}')}$`).test(verdict)
}

function readoutIsWellFormed(r: unknown, domains: readonly DomainSpec[]): r is Readout {
  if (!isObject(r) || r.scope !== SCOPE) return false
  if (r.kind === 'refuted') return hasExactly(r, ['kind', 'scope', 'failsAt']) && STEPS.test(r.failsAt as string)
  if (r.kind !== 'guaranteed' && r.kind !== 'not_guaranteed') return false
  if (Object.keys(r).length !== 3 || !Array.isArray(r.readings) || r.readings.length !== ORDER.length) return false
  const readings = r.readings as unknown[]
  for (let i = 0; i < ORDER.length; i++) {
    const x = readings[i]
    const name = ORDER[i]!
    if (!isObject(x) || !hasExactly(x, READING_KEYS)) return false
    if (x.name !== name || x.kind !== READING_KIND[name] || x.stepsBound !== READING_STEPS_BOUND[name]) return false
    if (!OUTCOMES.has(x.outcome as string) || !STEPS.test(x.steps as string) || !FIGURE.test(x.tightest as string)) return false
  }
  // Every sentence must be one this domain file can produce: its labels and its verdict templates.
  const rs = readings as ReadoutReading[]
  return domains.some((d) =>
    rs.every((x) => {
      const spec = d.readings[x.name as ReadingName] as ReadingSpec | undefined
      const template = spec?.verdict[x.outcome as keyof VerdictTemplates]
      return spec !== undefined && typeof template === 'string' && x.label === spec.label && fills(template, x.verdict)
    }),
  )
}

/** The canonical number of a figure string, as the browser's canonicalFigure gives it. */
function figureNumber(s: string): string[] {
  return extractNumbers(s).map((n) => n.readings[0]!)
}

/** The prose operation for this request, or null when it is not one. */
export function recogniseProse(system: string, user: string, domains: readonly DomainSpec[]): ProseOperation | null {
  if (system !== PROSE_SYSTEM || !user.startsWith(DATA_PREFIX)) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(user.slice(DATA_PREFIX.length))
  } catch {
    return null
  }
  if (!readoutIsWellFormed(parsed, domains)) return null
  const built = buildProseMessages(parsed)
  // Byte for byte what buildProseMessages writes: no padding, no duplicate keys.
  if (built.user !== user) return null

  const allowed = new Set<string>(numbersIn(parsed.scope))
  for (const x of parsed.readings ?? []) {
    for (const n of [...numbersIn(x.label), ...numbersIn(x.verdict), ...figureNumber(x.steps), ...figureNumber(x.tightest)]) allowed.add(n)
  }
  if (parsed.failsAt !== undefined) for (const n of figureNumber(parsed.failsAt)) allowed.add(n)
  return { job: 'prose', readout: parsed, allowed, ...built }
}

/** The browser's guard, run on the server before the prose is returned. */
export function checkProseReply(op: ProseOperation, prose: string): GuardVerdict {
  return judgeProse(prose, op.allowed)
}
