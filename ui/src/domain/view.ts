/** Reads of a loaded domain for display. Every word shown here comes from the file. */
import type { Figure, LoadedDomain, LoadedRule, ReadingName, Ref, UserMove, FieldSpec, ListFieldSpec, ScalarFieldSpec } from '../../../engine/types'
import { READING_NAMES } from '../../../engine/types'
import { formatFigure } from './format'

export { READING_NAMES }

export function ruleOf(domain: LoadedDomain, ref: Ref): LoadedRule | undefined {
  return domain.ruleById[ref.rule]
}

export function refTitle(domain: LoadedDomain | undefined, ref: Ref): string {
  const rule = domain === undefined ? undefined : ruleOf(domain, ref)
  return rule === undefined ? `${ref.rule}, line ${ref.line}` : `${ref.rule}, line ${ref.line}: ${rule.text}`
}

/**
 * The name of a move or shock parameter, from its key in the domain file:
 * "loss_pct" is shown as "loss pct". The format gives parameters no label,
 * so the key is the only name the file holds. A value is never shown without it.
 */
export function paramName(key: string): string {
  return key.replace(/_/g, ' ')
}
export function moveLabel(domain: LoadedDomain, move: UserMove): string {
  const m = domain.file.moves.find((x) => x.id === move.id)
  const base = m === undefined ? move.id : m.label
  const params = Object.entries(move.params)
  return params.length === 0 ? base : `${base} (${params.map(([k, v]) => `${paramName(k)} ${v}`).join(', ')})`
}

export function shockLabel(domain: LoadedDomain, id: string): string {
  return domain.file.adversary.shocks.find((s) => s.id === id)?.label ?? id
}

export function readingLabel(domain: LoadedDomain, name: ReadingName): string {
  return domain.file.readings[name].label
}

/** The label of a state path such as "cash" or "debts[0].balance", from the position schema. */
export function pathLabel(domain: LoadedDomain, path: string): string {
  const m = /^([A-Za-z_]\w*)(?:\[(\d+|)\]\.([A-Za-z_]\w*))?$/.exec(path)
  if (m === null) return path
  const spec = domain.file.position_schema[m[1]!]
  if (spec === undefined) return path
  if (m[3] === undefined) return spec.label
  if (spec.type !== 'list') return spec.label
  return `${spec.item[m[3]]?.label ?? m[3]}`
}

export function isList(spec: FieldSpec): spec is ListFieldSpec {
  return spec.type === 'list'
}

export function scalarSpec(spec: FieldSpec): ScalarFieldSpec | null {
  return spec.type === 'list' ? null : spec
}

/** The unit word of a figure: steps use the metric label of the readout. Other figures carry none. */
export function unitWord(domain: LoadedDomain, f: Figure): string {
  return f.unit === 'steps' ? domain.file.readout.metric.label : ''
}

export function figureText(domain: LoadedDomain, f: Figure): string {
  const u = unitWord(domain, f)
  return u === '' ? formatFigure(f) : `${formatFigure(f)} ${u}`
}

/** A sentence from the file split at its first full stop: the heading, then the rest. */
export function splitSentence(text: string): { head: string; rest: string } {
  const i = text.indexOf('. ')
  return i < 0 ? { head: text, rest: '' } : { head: text.slice(0, i + 1), rest: text.slice(i + 2) }
}
