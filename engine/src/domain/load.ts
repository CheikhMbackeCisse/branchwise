/**
 * loadDomain: text in, LoadedDomain out, or one DomainError listing every
 * problem with its line. No field falls back to a default the file does not
 * write (requirement 1.3). Rule lines are computed from where each rules
 * entry sits in the text; nothing in the file declares a line.
 */
import type { DomainFile, LoadedDomain, LoadedRule, Ref } from '../../types'
import { GUARANTEE_BOUND_PHRASE, PROJECTION_FORBIDDEN_WORDS, READING_NAMES } from '../../types'
import { sha256Hex } from '../sha256'
import { decimalToScaled } from '../numeric'
import { Issues } from './errors'
import { SourceError, parseSource } from './source'
import { checkExpressions } from '../model/compile'

type Obj = Record<string, unknown>

const SCALAR_TYPES = ['money', 'int', 'rate', 'fraction', 'boolean', 'text']
const PARAM_TYPES = ['money', 'int', 'rate', 'fraction']
const ID = /^[A-Za-z_][A-Za-z0-9_]*$/

export function loadDomain(text: string, fileLabel: string): LoadedDomain {
  let parsed
  try {
    parsed = parseSource(text)
  } catch (e) {
    if (e instanceof SourceError) {
      const issues = new Issues()
      issues.add('', `${fileLabel}: ${e.message}`, e.pos)
      issues.throwIfAny()
    }
    throw e
  }
  const issues = new Issues(parsed.positions)
  const v = new Checker(issues)
  const root = parsed.value

  v.object('', root, ['id', 'version', 'title', 'question', 'step', 'position_schema', 'state', 'definitions', 'goal', 'ruin', 'moves', 'adversary', 'evaluation', 'readings', 'adjustable', 'readout', 'rules'], ['accrual'])
  issues.throwIfAny()
  const f = root as Obj

  v.string('id', f.id, /^[a-z0-9]+(-[a-z0-9]+)*$/)
  v.int('version', f.version, 1)
  v.string('title', f.title)
  v.string('question', f.question)

  // rules first: everything else links to them
  const ruleIds = new Set<string>()
  if (v.array('rules', f.rules, 1)) {
    ;(f.rules as unknown[]).forEach((r, i) => {
      const p = `rules[${i}]`
      if (!v.object(p, r, ['id', 'text'])) return
      const ro = r as Obj
      if (v.string(`${p}.id`, ro.id, ID)) {
        if (ruleIds.has(ro.id as string)) v.issue(`${p}.id`, `rule id "${String(ro.id)}" is used twice`)
        ruleIds.add(ro.id as string)
      }
      v.string(`${p}.text`, ro.text)
    })
  }
  const usedRules = new Set<string>()
  const rule = (path: string, value: unknown) => {
    if (!v.string(path, value)) return
    if (!ruleIds.has(value as string)) v.issue(path, `"${String(value)}" is not the id of an entry in rules`)
    usedRules.add(value as string)
  }

  if (v.object('step', f.step, ['unit', 'horizon', 'order'])) {
    const s = f.step as Obj
    v.string('step.unit', s.unit)
    v.int('step.horizon', s.horizon, 1, 120)
    if (s.order !== 'move_then_shock') v.issue('step.order', 'the only step order is "move_then_shock"')
  }

  // position schema
  const scalarFields = new Map<string, string>()
  const listFields = new Map<string, Map<string, string>>()
  if (v.object('position_schema', f.position_schema, [], null)) {
    for (const [name, spec] of Object.entries(f.position_schema as Obj)) {
      const p = `position_schema.${name}`
      if (!ID.test(name)) { v.issue(p, `"${name}" is not a valid field name`); continue }
      if (name === 'shock' || name === 'horizon') { v.issue(p, `"${name}" is reserved by the engine`); continue }
      if (typeof spec === 'object' && spec !== null && (spec as Obj).type === 'list') {
        if (!v.object(p, spec, ['type', 'label', 'min', 'max', 'item'])) continue
        const ls = spec as Obj
        v.string(`${p}.label`, ls.label)
        v.int(`${p}.min`, ls.min, 0, 64)
        v.int(`${p}.max`, ls.max, 0, 64)
        if (typeof ls.min === 'number' && typeof ls.max === 'number' && ls.min > ls.max) v.issue(`${p}.max`, 'max is below min')
        const items = new Map<string, string>()
        if (v.object(`${p}.item`, ls.item, [], null)) {
          for (const [fname, fs] of Object.entries(ls.item as Obj)) {
            const t = checkScalarField(v, `${p}.item.${fname}`, fs)
            if (t !== null) items.set(fname, t)
          }
          if (items.size === 0) v.issue(`${p}.item`, 'a list item needs at least one field')
        }
        listFields.set(name, items)
      } else {
        const t = checkScalarField(v, p, spec)
        if (t !== null) scalarFields.set(name, t)
      }
    }
  }

  // state
  const statePaths = new Set<string>()
  if (v.array('state', f.state, 1)) {
    ;(f.state as unknown[]).forEach((st, i) => {
      const p = `state[${i}]`
      if (!v.object(p, st, ['path', 'bucket', 'round'])) return
      const so = st as Obj
      v.int(`${p}.bucket`, so.bucket, 1)
      if (so.round !== 'down' && so.round !== 'up') v.issue(`${p}.round`, 'round is "down" or "up"')
      if (!v.string(`${p}.path`, so.path)) return
      const path = so.path as string
      if (statePaths.has(path)) v.issue(`${p}.path`, `"${path}" is listed twice`)
      statePaths.add(path)
      const m = /^([A-Za-z_]\w*)(?:\[\]\.([A-Za-z_]\w*))?$/.exec(path)
      const type = m === null ? undefined : m[2] === undefined ? scalarFields.get(m[1]!) : listFields.get(m[1]!)?.get(m[2])
      if (type === undefined) v.issue(`${p}.path`, `"${path}" is not a scalar field or a list item field of position_schema`)
      else if (!['money', 'int', 'rate', 'fraction'].includes(type)) v.issue(`${p}.path`, `a state field must be numeric, "${path}" is ${type}`)
    })
  }

  // definitions
  const defIds = new Set<string>()
  if (v.array('definitions', f.definitions, 0)) {
    ;(f.definitions as unknown[]).forEach((d, i) => {
      const p = `definitions[${i}]`
      if (typeof d !== 'object' || d === null) { v.issue(p, 'a definition is an object'); return }
      const isEffect = 'effect' in (d as Obj)
      if (!v.object(p, d, ['id', 'rule', isEffect ? 'effect' : 'value'], ['params'])) return
      const dd = d as Obj
      if (v.string(`${p}.id`, dd.id, ID)) {
        if (defIds.has(dd.id as string)) v.issue(`${p}.id`, `definition "${String(dd.id)}" is defined twice`)
        defIds.add(dd.id as string)
      }
      rule(`${p}.rule`, dd.rule)
      if (dd.params !== undefined && v.array(`${p}.params`, dd.params, 0)) {
        ;(dd.params as unknown[]).forEach((x, j) => v.string(`${p}.params[${j}]`, x, ID))
      }
      if (isEffect) v.statements(`${p}.effect`, dd.effect)
      else v.string(`${p}.value`, dd.value)
    })
  }

  for (const c of ['goal', 'ruin'] as const) {
    if (v.object(c, f[c], ['id', 'label', 'rule', 'when'])) {
      const o = f[c] as Obj
      v.string(`${c}.id`, o.id, ID)
      v.string(`${c}.label`, o.label)
      rule(`${c}.rule`, o.rule)
      v.string(`${c}.when`, o.when)
    }
  }

  const moveIds = new Set<string>()
  if (v.array('moves', f.moves, 1)) {
    ;(f.moves as unknown[]).forEach((m, i) => {
      const p = `moves[${i}]`
      if (!v.object(p, m, ['id', 'label', 'rule', 'effect'], ['params'])) return
      const mo = m as Obj
      if (v.string(`${p}.id`, mo.id, ID)) {
        if (moveIds.has(mo.id as string)) v.issue(`${p}.id`, `move "${String(mo.id)}" is declared twice`)
        moveIds.add(mo.id as string)
      }
      v.string(`${p}.label`, mo.label)
      rule(`${p}.rule`, mo.rule)
      v.statements(`${p}.effect`, mo.effect)
      if (mo.params !== undefined && v.object(`${p}.params`, mo.params, [], null)) {
        for (const [pn, ps] of Object.entries(mo.params as Obj)) {
          const pp = `${p}.params.${pn}`
          if (!ID.test(pn)) v.issue(pp, `"${pn}" is not a valid parameter name`)
          if (!v.object(pp, ps, ['type', 'min', 'max'])) continue
          const po = ps as Obj
          if (po.type !== 'int') v.issue(`${pp}.type`, 'a move parameter is an int, expanded into one concrete move per value')
          v.int(`${pp}.min`, po.min)
          v.int(`${pp}.max`, po.max)
          if (typeof po.min === 'number' && typeof po.max === 'number' && (po.max < po.min || po.max - po.min > 64)) v.issue(`${pp}.max`, 'max must be between min and min + 64')
        }
      }
    })
  }

  const shockIds = new Set<string>()
  if (v.object('adversary', f.adversary, ['label', 'declared_by_user', 'shocks'])) {
    const ad = f.adversary as Obj
    v.string('adversary.label', ad.label)
    if (typeof ad.declared_by_user !== 'boolean') v.issue('adversary.declared_by_user', 'declared_by_user is true or false')
    if (v.array('adversary.shocks', ad.shocks, 0)) {
      if ((ad.shocks as unknown[]).length > 8) v.issue('adversary.shocks', 'at most 8 shocks')
      ;(ad.shocks as unknown[]).forEach((sh, i) => {
        const p = `adversary.shocks[${i}]`
        if (!v.object(p, sh, ['id', 'label', 'rule', 'times', 'lasts', 'from_step', 'params'])) return
        const so = sh as Obj
        if (v.string(`${p}.id`, so.id, ID)) {
          if (shockIds.has(so.id as string)) v.issue(`${p}.id`, `shock "${String(so.id)}" is declared twice`)
          shockIds.add(so.id as string)
        }
        v.string(`${p}.label`, so.label)
        rule(`${p}.rule`, so.rule)
        for (const b of ['times', 'lasts', 'from_step'] as const) {
          if (!v.object(`${p}.${b}`, so[b], ['default'], ['max'])) continue
          const bo = so[b] as Obj
          v.int(`${p}.${b}.default`, bo.default, b === 'lasts' ? 1 : 0)
          if (bo.max !== undefined) {
            v.int(`${p}.${b}.max`, bo.max, b === 'lasts' ? 1 : 0)
            if (typeof bo.max === 'number' && typeof bo.default === 'number' && bo.default > bo.max) v.issue(`${p}.${b}.default`, 'default is above max')
          }
        }
        if (v.object(`${p}.params`, so.params, [], null)) {
          for (const [pn, ps] of Object.entries(so.params as Obj)) {
            const pp = `${p}.params.${pn}`
            if (!ID.test(pn) || ['active', 'fired'].includes(pn)) v.issue(pp, `"${pn}" cannot be a shock parameter name`)
            if (!v.object(pp, ps, ['type'], ['default', 'min', 'max'])) continue
            const po = ps as Obj
            if (!PARAM_TYPES.includes(po.type as string)) { v.issue(`${pp}.type`, `type is one of ${PARAM_TYPES.join(', ')}`); continue }
            for (const k of ['default', 'min', 'max'] as const) if (po[k] !== undefined) v.typedNumber(`${pp}.${k}`, po[k], po.type as string)
          }
        }
      })
    }
  }

  if (f.accrual !== undefined && v.object('accrual', f.accrual, ['rule', 'effect'])) {
    const ac = f.accrual as Obj
    rule('accrual.rule', ac.rule)
    v.statements('accrual.effect', ac.effect)
  }

  if (v.object('evaluation', f.evaluation, ['rule', 'label', 'terms'])) {
    const ev = f.evaluation as Obj
    rule('evaluation.rule', ev.rule)
    v.string('evaluation.label', ev.label)
    if (v.array('evaluation.terms', ev.terms, 1)) {
      ;(ev.terms as unknown[]).forEach((t, i) => {
        const p = `evaluation.terms[${i}]`
        if (!v.object(p, t, ['id', 'label', 'value', 'weight'])) return
        const to = t as Obj
        v.string(`${p}.id`, to.id, ID)
        v.string(`${p}.label`, to.label)
        v.string(`${p}.value`, to.value)
        v.int(`${p}.weight`, to.weight)
      })
    }
  }

  if (v.object('readings', f.readings, [...READING_NAMES])) {
    for (const r of READING_NAMES) {
      const p = `readings.${r}`
      const ro = (f.readings as Obj)[r]
      if (!v.object(p, ro, ['label', 'rule', 'verdict'])) continue
      const rd = ro as Obj
      v.string(`${p}.label`, rd.label)
      rule(`${p}.rule`, rd.rule)
      if (!v.object(`${p}.verdict`, rd.verdict, ['win', 'ruin', 'frontier'])) continue
      for (const o of ['win', 'ruin', 'frontier'] as const) {
        const vp = `${p}.verdict.${o}`
        const s = (rd.verdict as Obj)[o]
        if (!v.string(vp, s)) continue
        const text = s as string
        if (/[\u2014\u2013]/.test(text)) v.issue(vp, 'no em dashes or en dashes in copy')
        if (r !== 'guaranteed') {
          for (const w of PROJECTION_FORBIDDEN_WORDS) if (new RegExp(`\\b${w}\\b`, 'i').test(text)) v.issue(vp, `a projection must not say "${w}"`)
        } else if (o === 'win' && !text.includes(GUARANTEE_BOUND_PHRASE)) {
          v.issue(vp, `the guaranteed sentence must say "${GUARANTEE_BOUND_PHRASE}": the step count is an upper bound`)
        }
        const holes = text.match(/\{[^}]*\}/g) ?? []
        for (const h of holes) if (h !== '{steps}') v.issue(vp, `only {steps} can be filled in, found ${h}`)
      }
    }
  }

  if (v.array('adjustable', f.adjustable, 0)) {
    ;(f.adjustable as unknown[]).forEach((a, i) => {
      const p = `adjustable[${i}]`
      if (!v.object(p, a, ['id', 'label', 'rule', 'direction', 'granularity', 'max'])) return
      const ao = a as Obj
      if (v.string(`${p}.id`, ao.id) && ao.id !== 'horizon' && !scalarFields.has(ao.id as string)) {
        v.issue(`${p}.id`, `"${String(ao.id)}" is not a scalar field of position_schema or horizon`)
      }
      v.string(`${p}.label`, ao.label)
      rule(`${p}.rule`, ao.rule)
      if (ao.direction !== 'up' && ao.direction !== 'down') v.issue(`${p}.direction`, 'direction is "up" or "down"')
      v.int(`${p}.granularity`, ao.granularity, 1)
      v.int(`${p}.max`, ao.max, 1)
    })
  }

  if (v.object('readout', f.readout, ['metric', 'tight_point'])) {
    const ro = f.readout as Obj
    if (v.object('readout.metric', ro.metric, ['of', 'label', 'rule'])) {
      const m = ro.metric as Obj
      if (m.of !== 'steps_to_goal') v.issue('readout.metric.of', 'the only metric is "steps_to_goal"')
      v.string('readout.metric.label', m.label)
      rule('readout.metric.rule', m.rule)
    }
    if (v.object('readout.tight_point', ro.tight_point, ['of', 'take', 'label', 'rule'])) {
      const tp = ro.tight_point as Obj
      if (v.string('readout.tight_point.of', tp.of) && !statePaths.has(tp.of as string)) v.issue('readout.tight_point.of', `"${String(tp.of)}" is not a path listed in state`)
      if (typeof tp.of === 'string' && tp.of.includes('[]')) v.issue('readout.tight_point.of', 'the tight point reads a scalar state field')
      if (tp.take !== 'min' && tp.take !== 'max') v.issue('readout.tight_point.take', 'take is "min" or "max"')
      v.string('readout.tight_point.label', tp.label)
      rule('readout.tight_point.rule', tp.rule)
    }
  }

  // a rule nothing links to is not an error, but a link to nothing is (above)
  issues.throwIfAny()

  const file = root as DomainFile
  // the line a reader looks for: where the rule's id is written
  const rules: LoadedRule[] = file.rules.map((r, i) => ({ id: r.id, text: r.text, line: issues.pos(`rules[${i}].id`).line }))
  const ruleById: Record<string, LoadedRule> = {}
  for (const r of rules) ruleById[r.id] = r
  const ref = (id: string): Ref => ({ domain: file.id, version: file.version, rule: id, line: ruleById[id]!.line })
  const refs: Record<string, Ref> = {
    goal: ref(file.goal.rule),
    ruin: ref(file.ruin.rule),
    evaluation: ref(file.evaluation.rule),
    'readout.metric': ref(file.readout.metric.rule),
    'readout.tight_point': ref(file.readout.tight_point.rule),
  }
  if (file.accrual !== undefined) refs.accrual = ref(file.accrual.rule)
  for (const d of file.definitions) refs[`definitions.${d.id}`] = ref(d.rule)
  for (const m of file.moves) refs[`moves.${m.id}`] = ref(m.rule)
  for (const s of file.adversary.shocks) refs[`adversary.shocks.${s.id}`] = ref(s.rule)
  for (const r of READING_NAMES) refs[`readings.${r}`] = ref(file.readings[r].rule)
  for (const a of file.adjustable) refs[`adjustable.${a.id}`] = ref(a.rule)

  const lines: Record<string, number> = {}
  for (const [p, pos] of parsed.positions) lines[p] = pos.line

  const domain: LoadedDomain = { file, text, digest: sha256Hex(text), rules, ruleById, refs, lines }

  // every expression must parse, name only known things and type check
  for (const e of checkExpressions(domain)) issues.add(e.path, e.message, e.line === undefined ? undefined : { line: e.line, column: 1 })
  issues.throwIfAny()
  return domain
}

function checkScalarField(v: Checker, p: string, spec: unknown): string | null {
  if (!v.object(p, spec, ['type', 'label'], ['required', 'default', 'min', 'max'])) return null
  const s = spec as Obj
  if (!SCALAR_TYPES.includes(s.type as string)) { v.issue(`${p}.type`, `type is one of ${SCALAR_TYPES.join(', ')}, or list`); return null }
  v.string(`${p}.label`, s.label)
  if (s.required !== undefined && typeof s.required !== 'boolean') v.issue(`${p}.required`, 'required is true or false')
  const t = s.type as string
  for (const k of ['default', 'min', 'max'] as const) {
    if (s[k] === undefined) continue
    if (t === 'boolean') { if (k !== 'default' || typeof s[k] !== 'boolean') v.issue(`${p}.${k}`, 'a boolean field takes only a true or false default') }
    else if (t === 'text') { if (k !== 'default' || typeof s[k] !== 'string') v.issue(`${p}.${k}`, 'a text field takes only a text default') }
    else v.typedNumber(`${p}.${k}`, s[k], t)
  }
  return t
}

class Checker {
  constructor(private readonly issues: Issues) {}
  issue(path: string, message: string): void {
    this.issues.add(path, message)
  }
  /** required keys must be present; keys outside required and optional are rejected unless optional is null. */
  object(path: string, v: unknown, required: readonly string[], optional: readonly string[] | null = []): boolean {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) {
      this.issue(path, v === undefined ? 'missing' : 'must be an object')
      return false
    }
    let ok = true
    for (const k of required) {
      if (!(k in (v as Obj))) { this.issue(path === '' ? k : `${path}.${k}`, `required field "${k}" is missing`); ok = false }
    }
    if (optional !== null) {
      for (const k of Object.keys(v as Obj)) {
        if (!required.includes(k) && !optional.includes(k)) this.issue(path === '' ? k : `${path}.${k}`, `unknown field "${k}"`)
      }
    }
    return ok
  }
  array(path: string, v: unknown, min: number): boolean {
    if (!Array.isArray(v)) { this.issue(path, 'must be a list'); return false }
    if (v.length < min) { this.issue(path, `needs at least ${min} entr${min === 1 ? 'y' : 'ies'}`); return false }
    return true
  }
  string(path: string, v: unknown, pattern?: RegExp): boolean {
    if (typeof v !== 'string' || v === '') { this.issue(path, 'must be a non empty text'); return false }
    if (pattern !== undefined && !pattern.test(v)) { this.issue(path, `"${v}" is not a valid identifier here`); return false }
    return true
  }
  int(path: string, v: unknown, min?: number, max?: number): boolean {
    if (typeof v !== 'number' || !Number.isSafeInteger(v)) { this.issue(path, 'must be an integer'); return false }
    if (min !== undefined && v < min) { this.issue(path, `must be at least ${min}`); return false }
    if (max !== undefined && v > max) { this.issue(path, `must be at most ${max}`); return false }
    return true
  }
  typedNumber(path: string, v: unknown, type: string): void {
    if (typeof v !== 'number') { this.issue(path, 'must be a number'); return }
    if (type === 'rate' || type === 'fraction') {
      if (decimalToScaled(String(v), 10000) === null) this.issue(path, 'a rate or fraction has at most four decimal places')
    } else if (!Number.isSafeInteger(v)) this.issue(path, `a ${type} is an integer in the smallest unit`)
  }
  statements(path: string, v: unknown): void {
    if (!this.array(path, v, 0)) return
    ;(v as unknown[]).forEach((s, i) => this.string(`${path}[${i}]`, s))
  }
}
