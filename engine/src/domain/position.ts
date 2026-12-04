/**
 * A filled form checked against position_schema, in engine units: money and
 * int as integers, rates and fractions in basis points, booleans as written.
 * Raw rates and fractions are decimals (0.199 is 19.9 per cent) or decimal
 * text. A missing field takes the default the file writes; with no default it
 * is an error. The same rules hold for the form the model fills in.
 */
import type { DeclaredShock, LoadedDomain, Position, PositionItem, PositionValue, ScalarFieldSpec } from '../../types'
import { decimalToScaled } from '../numeric'
import { Issues } from './errors'

type Obj = Record<string, unknown>

function scalar(issues: Issues, path: string, spec: ScalarFieldSpec, raw: unknown): PositionValue | undefined {
  const value = raw === undefined ? spec.default : raw
  if (value === undefined) {
    issues.add(path, spec.required === true ? `${spec.label} is required` : `${spec.label} has no value and the file gives no default`)
    return undefined
  }
  switch (spec.type) {
    case 'boolean':
      if (typeof value !== 'boolean') { issues.add(path, `${spec.label} is yes or no`); return undefined }
      return value
    case 'text':
      if (typeof value !== 'string') { issues.add(path, `${spec.label} is text`); return undefined }
      return value
    case 'money':
    case 'int': {
      if (typeof value !== 'number' || !Number.isSafeInteger(value)) { issues.add(path, `${spec.label} is a whole number in the smallest unit`); return undefined }
      if (spec.min !== undefined && value < spec.min) { issues.add(path, `${spec.label} is at least ${spec.min}`); return undefined }
      if (spec.max !== undefined && value > spec.max) { issues.add(path, `${spec.label} is at most ${spec.max}`); return undefined }
      return value
    }
    default: {
      const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : ''
      const bp = decimalToScaled(text, 10000)
      if (bp === null) { issues.add(path, `${spec.label} is a decimal with at most four places`); return undefined }
      const lo = spec.min === undefined ? null : decimalToScaled(String(spec.min), 10000)
      const hi = spec.max === undefined ? null : decimalToScaled(String(spec.max), 10000)
      if (lo !== null && bp < lo) { issues.add(path, `${spec.label} is at least ${spec.min}`); return undefined }
      if (hi !== null && bp > hi) { issues.add(path, `${spec.label} is at most ${spec.max}`); return undefined }
      return bp
    }
  }
}

export function parsePosition(domain: LoadedDomain, raw: unknown): Position {
  const issues = new Issues()
  const out: Record<string, PositionValue | readonly PositionItem[]> = {}
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    issues.add('', 'a position is an object of fields')
    issues.throwIfAny()
  }
  const r = raw as Obj
  const schema = domain.file.position_schema
  for (const k of Object.keys(r)) if (!(k in schema)) issues.add(k, `unknown field "${k}"`)
  for (const [name, spec] of Object.entries(schema)) {
    if (spec.type === 'list') {
      const v = r[name] ?? []
      if (!Array.isArray(v)) { issues.add(name, `${spec.label} is a list`); continue }
      if (v.length < spec.min || v.length > spec.max) { issues.add(name, `${spec.label} holds between ${spec.min} and ${spec.max} entries`); continue }
      out[name] = v.map((item, i) => {
        const it: Record<string, PositionValue> = {}
        if (typeof item !== 'object' || item === null) { issues.add(`${name}[${i}]`, 'an entry is an object of fields'); return it }
        for (const k of Object.keys(item as Obj)) if (!(k in spec.item)) issues.add(`${name}[${i}].${k}`, `unknown field "${k}"`)
        for (const [f, fs] of Object.entries(spec.item)) {
          const x = scalar(issues, `${name}[${i}].${f}`, fs, (item as Obj)[f])
          if (x !== undefined) it[f] = x
        }
        return it
      })
    } else {
      const x = scalar(issues, name, spec, r[name])
      if (x !== undefined) out[name] = x
    }
  }
  issues.throwIfAny()
  return out
}

export function defaultShocks(domain: LoadedDomain): DeclaredShock[] {
  return domain.file.adversary.shocks.map((sh) => ({
    id: sh.id,
    times: sh.times.default,
    lasts: sh.lasts.default,
    from_step: sh.from_step.default,
    params: Object.fromEntries(Object.entries(sh.params).map(([k, p]) => [k, p.type === 'rate' || p.type === 'fraction' ? decimalToScaled(String(p.default ?? 0), 10000)! : p.default ?? 0])),
  }))
}

/**
 * Declared shocks: { <shock id>: { times?, lasts?, from_step?, params?: { <name>: value } } }.
 * Anything left out takes the file's default. Nothing may exceed the file's max.
 */
export function parseShocks(domain: LoadedDomain, raw: unknown): DeclaredShock[] {
  const issues = new Issues()
  const r = (raw ?? {}) as Obj
  const known = new Set(domain.file.adversary.shocks.map((s) => s.id))
  for (const k of Object.keys(r)) if (!known.has(k)) issues.add(k, `unknown shock "${k}"`)
  const out = defaultShocks(domain).map((d, i) => {
    const sh = domain.file.adversary.shocks[i]!
    const given = (r[sh.id] ?? {}) as Obj
    const bounded = (k: 'times' | 'lasts' | 'from_step', min: number): number => {
      const v = given[k] ?? sh[k].default
      if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < min) { issues.add(`${sh.id}.${k}`, `${k} is a whole number of at least ${min}`); return sh[k].default }
      const max = sh[k].max
      if (max !== undefined && v > max) { issues.add(`${sh.id}.${k}`, `${sh.label}: ${k} is at most ${max}`); return max }
      return v
    }
    const params: Record<string, number> = { ...d.params }
    const gp = (given.params ?? {}) as Obj
    for (const [k, ps] of Object.entries(sh.params)) {
      if (gp[k] === undefined) continue
      const x = scalar(issues, `${sh.id}.params.${k}`, { type: ps.type, label: `${sh.label} ${k}`, ...(ps.min !== undefined ? { min: ps.min } : {}), ...(ps.max !== undefined ? { max: ps.max } : {}) }, gp[k])
      if (typeof x === 'number') params[k] = x
    }
    for (const k of Object.keys(gp)) if (!(k in sh.params)) issues.add(`${sh.id}.params.${k}`, `unknown parameter "${k}"`)
    return { id: sh.id, times: bounded('times', 0), lasts: bounded('lasts', 1), from_step: bounded('from_step', 0), params }
  })
  issues.throwIfAny()
  return out
}
