/**
 * The form as the user edits it, and its two-way conversion with the raw
 * values the engine's parsers read. Everything the user types stays text until
 * the engine's parsers read it. A rate or fraction is typed as a percentage
 * and converted by moving the decimal point in the text, never through a float.
 * Money is typed the way a person writes it (15000, 15 000, 15,000.50) and
 * converted to the smallest unit in money.ts, also on the text.
 */
import type { LoadedDomain, ScalarFieldSpec } from '../../../engine/types'
import { decimalToPercent, percentToDecimal } from '../domain/format'
import { MONEY_PLACES } from '../format'
import { minorToMoneyText, moneyTextToMinor } from './money'
import type { RawForm } from '../engine/protocol'

export type ItemRow = Record<string, string | boolean>
export type PositionState = Record<string, string | boolean | ItemRow[]>
export interface ShockState {
  times: string
  lasts: string
  from_step: string
  params: Record<string, string>
}
export interface FormState {
  position: PositionState
  shocks: Record<string, ShockState>
}

type ParamLike = { readonly type: string; readonly default?: number }

function scalarInitial(spec: ScalarFieldSpec): string | boolean {
  if (spec.type === 'boolean') return typeof spec.default === 'boolean' ? spec.default : false
  if (spec.default === undefined) return ''
  if (spec.type === 'rate' || spec.type === 'fraction') return decimalToPercent(spec.default as number)
  if (spec.type === 'money' && typeof spec.default === 'number') return minorToMoneyText(spec.default, MONEY_PLACES)
  return String(spec.default)
}

function paramInitial(p: ParamLike): string {
  if (p.default === undefined) return ''
  if (p.type === 'rate' || p.type === 'fraction') return decimalToPercent(p.default)
  return p.type === 'money' ? minorToMoneyText(p.default, MONEY_PLACES) : String(p.default)
}

export function blankItem(domain: LoadedDomain, listName: string): ItemRow {
  const spec = domain.file.position_schema[listName]
  const row: ItemRow = {}
  if (spec === undefined || spec.type !== 'list') return row
  for (const [k, f] of Object.entries(spec.item)) row[k] = scalarInitial(f)
  return row
}

export function initialForm(domain: LoadedDomain): FormState {
  const position: PositionState = {}
  for (const [name, spec] of Object.entries(domain.file.position_schema)) {
    if (spec.type === 'list') position[name] = Array.from({ length: spec.min }, () => blankItem(domain, name))
    else position[name] = scalarInitial(spec)
  }
  const shocks: Record<string, ShockState> = {}
  for (const sh of domain.file.adversary.shocks) {
    shocks[sh.id] = {
      times: String(sh.times.default),
      lasts: String(sh.lasts.default),
      from_step: String(sh.from_step.default),
      params: Object.fromEntries(Object.entries(sh.params).map(([k, p]) => [k, paramInitial(p)])),
    }
  }
  return { position, shocks }
}

function plainNumber(text: string): number | string {
  const t = text.replace(/[\s\u00a0]/g, '')
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : text.trim()
}

function rawScalar(spec: ScalarFieldSpec, v: string | boolean): unknown {
  if (spec.type === 'boolean') return v === true
  const text = String(v)
  if (spec.type === 'text') return text
  if (text.trim() === '') return undefined
  if (spec.type === 'rate' || spec.type === 'fraction') return percentToDecimal(text) ?? text.trim()
  if (spec.type === 'money') return moneyTextToMinor(text, MONEY_PLACES) ?? text.trim()
  return plainNumber(text)
}

function rawParam(p: ParamLike, text: string): unknown {
  if (text.trim() === '') return undefined
  if (p.type === 'rate' || p.type === 'fraction') return percentToDecimal(text) ?? text.trim()
  if (p.type === 'money') return moneyTextToMinor(text, MONEY_PLACES) ?? text.trim()
  return plainNumber(text)
}

export function toRaw(domain: LoadedDomain, form: FormState): RawForm {
  const position: Record<string, unknown> = {}
  for (const [name, spec] of Object.entries(domain.file.position_schema)) {
    const v = form.position[name]
    if (spec.type === 'list') {
      const rows = Array.isArray(v) ? v : []
      position[name] = rows.map((row) => {
        const item: Record<string, unknown> = {}
        for (const [k, f] of Object.entries(spec.item)) {
          const x = rawScalar(f, row[k] ?? '')
          if (x !== undefined) item[k] = x
        }
        return item
      })
    } else if (v !== undefined && !Array.isArray(v)) {
      const x = rawScalar(spec, v)
      if (x !== undefined) position[name] = x
    }
  }
  const shocks: Record<string, unknown> = {}
  for (const sh of domain.file.adversary.shocks) {
    const s = form.shocks[sh.id]
    if (s === undefined) continue
    const params: Record<string, unknown> = {}
    for (const [k, p] of Object.entries(sh.params)) {
      const x = rawParam(p, s.params[k] ?? '')
      if (x !== undefined) params[k] = x
    }
    shocks[sh.id] = { times: plainNumber(s.times), lasts: plainNumber(s.lasts), from_step: plainNumber(s.from_step), params }
  }
  return { position, shocks }
}

function scalarFromRaw(spec: ScalarFieldSpec, v: unknown): string | boolean {
  if (spec.type === 'boolean') return v === true
  if (v === undefined || v === null) return scalarInitial(spec)
  if (spec.type === 'rate' || spec.type === 'fraction') return decimalToPercent(typeof v === 'number' ? v : String(v))
  if (spec.type === 'money' && typeof v === 'number') return minorToMoneyText(v, MONEY_PLACES)
  return String(v)
}

/** A raw form (a sample, or the form of an earlier answer) back into editable text. */
export function fromRaw(domain: LoadedDomain, raw: RawForm): FormState {
  const base = initialForm(domain)
  for (const [name, spec] of Object.entries(domain.file.position_schema)) {
    const v = raw.position[name]
    if (spec.type === 'list') {
      if (Array.isArray(v)) {
        base.position[name] = v.map((item) => {
          const row = blankItem(domain, name)
          for (const [k, f] of Object.entries(spec.item)) {
            const x = (item as Record<string, unknown>)[k]
            if (x !== undefined) row[k] = scalarFromRaw(f, x)
          }
          return row
        })
      }
    } else if (v !== undefined) base.position[name] = scalarFromRaw(spec, v)
  }
  for (const sh of domain.file.adversary.shocks) {
    const g = raw.shocks[sh.id] as { times?: unknown; lasts?: unknown; from_step?: unknown; params?: Record<string, unknown> } | undefined
    const s = base.shocks[sh.id]
    if (g === undefined || s === undefined) continue
    if (g.times !== undefined) s.times = String(g.times)
    if (g.lasts !== undefined) s.lasts = String(g.lasts)
    if (g.from_step !== undefined) s.from_step = String(g.from_step)
    for (const [k, p] of Object.entries(sh.params)) {
      const x = g.params?.[k]
      if (x === undefined) continue
      if (p.type === 'rate' || p.type === 'fraction') s.params[k] = decimalToPercent(typeof x === 'number' ? x : String(x))
      else if (p.type === 'money' && typeof x === 'number') s.params[k] = minorToMoneyText(x, MONEY_PLACES)
      else s.params[k] = String(x)
    }
  }
  return base
}

/** Puts values read from free text into the form, by path. Unknown paths are ignored. */
export function applyFields(domain: LoadedDomain, form: FormState, fields: Readonly<Record<string, unknown>>): FormState {
  const next: FormState = structuredClone(form)
  for (const [path, value] of Object.entries(fields)) {
    const m = /^([A-Za-z_]\w*)(?:\[(\d+)\]\.([A-Za-z_]\w*))?$/.exec(path)
    if (m === null) continue
    const spec = domain.file.position_schema[m[1]!]
    if (spec === undefined) continue
    if (m[2] === undefined && spec.type !== 'list') {
      next.position[m[1]!] = scalarFromRaw(spec, value)
    } else if (m[2] !== undefined && spec.type === 'list') {
      const rows = next.position[m[1]!]
      const f = spec.item[m[3]!]
      if (!Array.isArray(rows) || f === undefined) continue
      const i = Number(m[2])
      if (i >= spec.max) continue
      while (rows.length <= i) rows.push(blankItem(domain, m[1]!))
      rows[i]![m[3]!] = scalarFromRaw(f, value)
    }
  }
  return next
}

/** Messages by field path, from the issues the parsers returned. */
export function issueMap(issues: readonly { path: string; message: string }[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const i of issues) if (out[i.path] === undefined) out[i.path] = i.message
  return out
}
