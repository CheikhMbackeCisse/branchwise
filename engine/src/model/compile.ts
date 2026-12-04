/**
 * compile: a loaded domain, a position and declared shocks in, a Model out.
 *
 * State array: [step, state fields..., per shock: remaining, inForce].
 * The bucketed game rounds every state field after each step in its declared
 * direction, to the bucket size and to every boundary the code generator
 * found (each threshold a comparison sets against a constant). The exact
 * game runs the same generated code without rounding, and resolves ties in
 * list order.
 */
import type {
  AdversaryMove, Bucketing, CompileOptions, DeclaredShock, Delta, ExplainedTransition, Game, LoadedDomain,
  Model, NonEmpty, Position, PositionItem, Ref, ScriptedReading, Snapshot, Transition, UserMove,
} from '../../types'
import { EngineError, ceilDiv, floorDiv } from '../numeric'
import {
  CompileError, Generator, type BucketField, type DefSource, type ItemSlot, type Layout, type ListSlot, type ScalarSlot, type ShockSlot,
} from '../lang/codegen'
import { ChoiceScript, H } from '../lang/runtime'

type StepFn = (s: number[], p: number[], cs: readonly number[], sa: number[], sf: number[], h: typeof H, x: ChoiceScript) => number

const SCALE: Record<string, number> = { money: 1, int: 1, boolean: 1, text: 1, rate: 10000, fraction: 10000 }

export interface CompiledModel extends Model<number[]> {
  readonly bucketing: readonly Bucketing[]
  readonly userMoves: readonly UserMove[]
  readonly horizon: number
  readonly refs: readonly Ref[]
}

interface Built {
  readonly layout: Layout
  readonly fields: number
  readonly slotPath: readonly string[]
  readonly initialFields: readonly number[]
  readonly buckets: readonly (BucketField | null)[]
  readonly bucketList: readonly BucketField[]
  readonly refs: readonly Ref[]
  readonly moves: readonly { move: UserMove; ref: number; effect: readonly string[]; src: string; params: Map<string, number> }[]
}

function build(domain: LoadedDomain, position: Position, shocks: readonly DeclaredShock[]): Built {
  const file = domain.file
  const refs: Ref[] = []
  const refIndex = new Map<string, number>()
  const refOf = (key: string): number => {
    let i = refIndex.get(key)
    if (i === undefined) {
      const r = domain.refs[key]
      if (r === undefined) throw new EngineError(`no rule for ${key}`)
      i = refs.length
      refs.push(r)
      refIndex.set(key, i)
    }
    return i
  }

  const stateSpec = new Map(file.state.map((s) => [s.path, s]))
  const cs: number[] = []
  const slotPath: string[] = ['step']
  const initialFields: number[] = []
  const buckets: (BucketField | null)[] = [null]
  const bucketList: BucketField[] = []
  const bucketFor = (path: string, scale: number): BucketField | null => {
    const sp = stateSpec.get(path)
    if (sp === undefined) return null
    const b: BucketField = { path, size: sp.bucket, round: sp.round, scale, boundaries: new Set() }
    bucketList.push(b)
    return b
  }
  const scalars = new Map<string, ScalarSlot>()
  const lists = new Map<string, ListSlot>()

  for (const [name, spec] of Object.entries(file.position_schema)) {
    if (spec.type === 'list') continue
    const scale = SCALE[spec.type]!
    const value = position[name]
    const n = typeof value === 'number' ? value : typeof value === 'boolean' ? (value ? 1 : 0) : 0
    const bucket = bucketFor(name, scale)
    if (bucket !== null) {
      const idx = slotPath.length
      slotPath.push(name)
      initialFields.push(n)
      buckets.push(bucket)
      scalars.set(name, { kind: 'scalar', name, type: spec.type, scale, state: idx, constIdx: -1, bucket })
    } else {
      scalars.set(name, { kind: 'scalar', name, type: spec.type, scale, state: -1, constIdx: cs.length, bucket: null })
      cs.push(n)
    }
  }
  for (const [name, spec] of Object.entries(file.position_schema)) {
    if (spec.type !== 'list') continue
    const items = (position[name] as readonly PositionItem[] | undefined) ?? []
    const fields = new Map<string, ItemSlot>()
    for (const [fname, fspec] of Object.entries(spec.item)) {
      const scale = SCALE[fspec.type]!
      const values = items.map((it) => {
        const v = it[fname]
        return typeof v === 'number' ? v : typeof v === 'boolean' ? (v ? 1 : 0) : 0
      })
      const bucket = bucketFor(`${name}[].${fname}`, scale)
      if (bucket !== null) {
        const base = slotPath.length
        values.forEach((v, i) => { slotPath.push(`${name}[${i}].${fname}`); initialFields.push(v); buckets.push(bucket) })
        fields.set(fname, { name: fname, type: fspec.type, scale, stateBase: base, constBase: -1, bucket })
      } else {
        const base = cs.length
        cs.push(...values)
        fields.set(fname, { name: fname, type: fspec.type, scale, stateBase: -1, constBase: base, bucket: null })
      }
    }
    lists.set(name, { kind: 'list', name, n: items.length, fields })
  }

  const shockSlots = new Map<string, ShockSlot>()
  file.adversary.shocks.forEach((sh, index) => {
    const declared = shocks.find((d) => d.id === sh.id)
    const params = new Map<string, { constIdx: number; scale: number }>()
    for (const [pn, ps] of Object.entries(sh.params)) {
      params.set(pn, { constIdx: cs.length, scale: SCALE[ps.type]! })
      cs.push(declared?.params[pn] ?? 0)
    }
    shockSlots.set(sh.id, { index, params })
  })

  const defs = new Map<string, DefSource>()
  file.definitions.forEach((d, i) => {
    const base = { id: d.id, path: `definitions[${i}]`, params: d.params ?? [], ref: refOf(`definitions.${d.id}`) }
    defs.set(d.id, 'effect' in d ? { ...base, effect: d.effect } : { ...base, value: d.value })
  })

  const moves: Built['moves'][number][] = []
  file.moves.forEach((m, mi) => {
    const names = Object.keys(m.params ?? {})
    const ranges = names.map((n) => {
      const p = m.params![n]!
      return { n, min: p.min ?? 0, max: p.max ?? 0 }
    })
    const expand = (k: number, acc: Map<string, number>): void => {
      if (k === ranges.length) {
        const params = new Map(acc)
        moves.push({ move: { id: m.id, params: Object.fromEntries(params) }, ref: refOf(`moves.${m.id}`), effect: m.effect, src: `moves[${mi}].effect`, params })
        return
      }
      const r = ranges[k]!
      for (let v = r.min; v <= r.max; v++) { acc.set(r.n, v); expand(k + 1, acc) }
      acc.delete(r.n)
    }
    expand(0, new Map())
  })

  return {
    layout: { scalars, lists, shocks: shockSlots, defs, cs },
    fields: slotPath.length,
    slotPath, initialFields, buckets, bucketList, refs, moves,
  }
}

interface Fns {
  readonly steps: readonly StepFn[]
  readonly goal: StepFn
  readonly evaluate: StepFn
}

function generate(domain: LoadedDomain, b: Built, adversarial: boolean, refOf: (key: string) => number): Fns {
  const file = domain.file
  const gen = new Generator(b.layout, adversarial)
  const accrual = (file.accrual?.effect ?? []).map((text, i) => ({ text, src: `accrual.effect[${i}]`, ref: refOf('accrual') }))
  const make = (body: string): StepFn => new Function('s', 'p', 'cs', 'sa', 'sf', 'H', 'X', body) as StepFn
  const steps = b.moves.map((m) =>
    make(gen.stepSource(
      { text: file.ruin.when, src: 'ruin.when' },
      [...m.effect.map((text, i) => ({ text, src: `${m.src}[${i}]`, ref: m.ref })), ...accrual],
      m.params,
    )),
  )
  const goal = make(gen.conditionSource(file.goal.when, 'goal.when'))
  const evaluate = make(gen.evaluationSource(file.evaluation.terms.map((t, i) => ({ text: t.value, src: `evaluation.terms[${i}].value`, weight: t.weight }))))
  return { steps, goal, evaluate }
}

export function compileModel(domain: LoadedDomain, position: Position, shocks: readonly DeclaredShock[], options: CompileOptions = {}): CompiledModel {
  const b = build(domain, position, shocks)
  const refs = [...b.refs]
  const refOf = (key: string): number => {
    const r = domain.refs[key]
    if (r === undefined) throw new EngineError(`no rule for ${key}`)
    let i = refs.findIndex((x) => x === r)
    if (i < 0) { i = refs.length; refs.push(r) }
    return i
  }
  let fns: { bucketed: Fns; exact: Fns }
  try {
    fns = { bucketed: generate(domain, b, true, refOf), exact: generate(domain, b, false, refOf) }
  } catch (e) {
    if (e instanceof CompileError) throw new EngineError(`${e.src}: ${e.message}`)
    throw e
  }
  const horizon = options.horizon ?? domain.file.step.horizon
  const declared = domain.file.adversary.shocks.map((sh) => {
    const d = shocks.find((x) => x.id === sh.id)
    return { id: sh.id, times: d?.times ?? 0, lasts: Math.max(1, d?.lasts ?? 1), from: d?.from_step ?? 0 }
  })
  const bucketing: Bucketing[] = b.bucketList.map((bf) => ({
    path: bf.path, bucket: bf.size, round: bf.round, boundaries: [...bf.boundaries].sort((x, y) => x - y),
  }))
  const userMoves = b.moves.map((m) => m.move)
  const goalRef = domain.refs.goal!
  const game = makeGame(b, fns.bucketed, declared, horizon, userMoves, refs, bucketing, true, goalRef)
  const exact = makeGame(b, fns.exact, declared, horizon, userMoves, refs, bucketing, false, goalRef)
  const bucketFns = b.buckets.map((bf) => (bf === null ? null : bucketer(bf)))
  const toBucket = (s: number[]): number[] => {
    const out = s.slice()
    for (let i = 1; i < b.fields; i++) { const f = bucketFns[i]; if (f) out[i] = f(out[i]!) }
    return out
  }
  return { game, exact, toBucket, bucketing, userMoves, horizon, refs }
}

function bucketer(bf: BucketField): ((v: number) => number) | null {
  const size = bf.size
  // a boundary on the grid changes nothing: the grid already cuts there
  const bounds = [...bf.boundaries].filter((b) => b % size !== 0).sort((a, b) => a - b)
  if (size <= 1 && bounds.length === 0) return null
  if (size <= 1) return null
  if (bf.round === 'down') {
    return (v) => {
      let f = floorDiv(v, size) * size
      for (const b of bounds) if (b <= v && b > f) f = b
      return f
    }
  }
  return (v) => {
    let c = ceilDiv(v, size) * size
    for (const b of bounds) if (b >= v && b < c) c = b
    return c
  }
}

interface DeclaredRuntime { readonly id: string; readonly times: number; readonly lasts: number; readonly from: number }

function makeGame(
  b: Built, fns: Fns, shocks: readonly DeclaredRuntime[], horizon: number, userMoves: readonly UserMove[],
  refs: readonly Ref[], _bucketing: readonly Bucketing[], bucketed: boolean, _goalRef: Ref,
): Game<number[]> {
  const F = b.fields
  const nS = shocks.length
  const cs = b.layout.cs
  const bucketFns = bucketed ? b.buckets.map((bf) => (bf === null ? null : bucketer(bf))) : b.buckets.map(() => null)
  const sa = new Array<number>(nS).fill(0)
  const sf = new Array<number>(nS).fill(0)
  const X = new ChoiceScript()
  const advCache = new Map<number, { masks: number[]; moves: AdversaryMove[] }>()
  const mid = Math.floor(horizon / 2)

  const initial: number[] = [0, ...b.initialFields]
  for (const sh of shocks) initial.push(sh.times, 0)
  for (let i = 1; i < F; i++) { const f = bucketFns[i]; if (f) initial[i] = f(initial[i]!) }

  const available = (s: number[]): number => {
    let m = 0
    for (let k = 0; k < nS; k++) {
      if (s[F + 2 * k]! > 0 && s[F + 2 * k + 1] === 0 && s[0]! >= shocks[k]!.from) m |= 1 << k
    }
    return m
  }
  let lastS: number[] | null = null
  let lastAdv: { masks: number[]; moves: AdversaryMove[] } | null = null
  const adversary = (s: number[]) => {
    if (s === lastS) return lastAdv!
    const avail = available(s)
    let c = advCache.get(avail)
    if (c === undefined) {
      const masks: number[] = []
      for (let m = 0; m < 1 << nS; m++) if ((m & ~avail) === 0) masks.push(m)
      c = { masks, moves: masks.map((m) => ({ fire: shocks.filter((_, k) => (m >> k) & 1).map((sh) => sh.id) })) }
      advCache.set(avail, c)
    }
    lastS = s
    lastAdv = c
    return c
  }
  const frameFromState = (s: number[]) => {
    for (let k = 0; k < nS; k++) {
      sa[k] = s[F + 2 * k + 1]! > 0 ? 1 : 0
      sf[k] = shocks[k]!.times - s[F + 2 * k]!
    }
  }

  const run = (s: number[], u: number, a: number, trace: Delta[][] | null): Transition<number[]>[] => {
    const mask = adversary(s).masks[a]!
    for (let k = 0; k < nS; k++) {
      const fires = (mask >> k) & 1
      sa[k] = fires === 1 || s[F + 2 * k + 1]! > 0 ? 1 : 0
      sf[k] = shocks[k]!.times - s[F + 2 * k]! + fires
    }
    const step = fns.steps[u]!
    const out: Transition<number[]>[] = []
    let seen: Set<string> | null = null
    X.reset()
    let deltas: Delta[] = []
    X.t = trace === null ? null : (slot, from, to, ref) => { deltas.push({ path: b.slotPath[slot]!, from, to, ref: refs[ref]! }) }
    for (;;) {
      if (trace !== null) deltas = []
      // s is never written: it is the snapshot value definitions read
      const w = s.slice()
      const r = step(w, s, cs, sa, sf, H, X)
      let tr: Transition<number[]>
      if (r === 1) tr = { kind: 'ruin', next: s }
      else {
        for (let k = 0; k < nS; k++) {
          const fires = (mask >> k) & 1
          const ri = F + 2 * k
          w[ri] = w[ri]! - fires
          w[ri + 1] = fires === 1 ? shocks[k]!.lasts - 1 : Math.max(0, w[ri + 1]! - 1)
        }
        w[0] = s[0]! + 1
        const g = fns.goal(w, w, cs, sa, sf, H, X)
        if (g === 1) tr = { kind: 'goal', next: w }
        else {
          for (let i = 1; i < F; i++) { const f = bucketFns[i]; if (f) w[i] = f(w[i]!) }
          tr = { kind: 'continue', next: w }
        }
      }
      if (!X.open && out.length === 0) {
        out.push(tr)
        if (trace !== null) trace.push(deltas)
        break
      }
      const id = tr.kind + ':' + tr.next.join(',')
      if (seen === null) seen = new Set()
      if (!seen.has(id)) {
        seen.add(id)
        out.push(tr)
        if (trace !== null) trace.push(deltas)
      }
      if (!X.advance()) break
    }
    X.t = null
    return out
  }

  return {
    initial,
    horizon,
    width: F + 2 * nS,
    key: (s) => s.join(','),
    decode: (k) => k.split(',').map(Number),
    step: (s) => s[0]!,
    isGoal: (s) => {
      frameFromState(s)
      X.reset()
      return fns.goal(s, s, cs, sa, sf, H, X) === 1
    },
    userMoves: () => userMoves,
    adversaryMoves: (s) => adversary(s).moves,
    next: (s, u, a) => run(s, u, a, null) as unknown as NonEmpty<Transition<number[]>>,
    explain: (s, u, a) => {
      const trace: Delta[][] = []
      const trs = run(s, u, a, trace)
      return trs.map((transition, i) => ({ transition, deltas: trace[i]! })) as unknown as NonEmpty<ExplainedTransition<number[]>>
    },
    scripted: (reading: ScriptedReading, s) => {
      if (reading === 'favourable') return 0
      const avail = available(s)
      let m = 0
      for (let k = 0; k < nS; k++) {
        const sh = shocks[k]!
        if ((avail >> k) & 1 && s[F + 2 * k] === sh.times && s[0] === Math.max(mid, sh.from)) m |= 1 << k
      }
      return adversary(s).masks.indexOf(m)
    },
    evaluate: (s) => {
      frameFromState(s)
      X.reset()
      return fns.evaluate(s, s, cs, sa, sf, H, X)
    },
    snapshot: (s): Snapshot => {
      const fields: Record<string, number> = {}
      for (let i = 1; i < F; i++) fields[b.slotPath[i]!] = s[i]!
      const sh: Record<string, { remaining: number; inForce: number; fired: number }> = {}
      shocks.forEach((d, k) => { sh[d.id] = { remaining: s[F + 2 * k]!, inForce: s[F + 2 * k + 1]!, fired: d.times - s[F + 2 * k]! } })
      return { step: s[0]!, fields, shocks: sh }
    },
  }
}

/**
 * Load time check of every expression: compiles the domain against a probe
 * position (every list with one item, every number at its default or zero)
 * and reports each problem with its path and line.
 */
export function checkExpressions(domain: LoadedDomain): { path: string; message: string; line?: number | undefined }[] {
  const file = domain.file
  const probe: Record<string, unknown> = {}
  for (const [name, spec] of Object.entries(file.position_schema)) {
    if (spec.type === 'list') {
      const item: Record<string, unknown> = {}
      for (const [f, fs] of Object.entries(spec.item)) item[f] = fs.type === 'boolean' ? false : fs.type === 'text' ? '' : 0
      probe[name] = spec.max >= 1 ? [item] : []
    } else probe[name] = spec.type === 'boolean' ? false : spec.type === 'text' ? '' : 0
  }
  const shocks: DeclaredShock[] = file.adversary.shocks.map((sh) => ({
    id: sh.id, times: sh.times.default, lasts: sh.lasts.default, from_step: sh.from_step.default,
    params: Object.fromEntries(Object.keys(sh.params).map((k) => [k, 0])),
  }))
  const out: { path: string; message: string; line?: number | undefined }[] = []
  const lineOf = (src: string): number | undefined => {
    const m = /^(.*?)(\.value|\.when)?$/.exec(src)
    return domain.lines[src] ?? (m ? domain.lines[m[1]!] : undefined)
  }
  let b: Built
  try {
    b = build(domain, probe as Position, shocks)
  } catch (e) {
    return [{ path: '', message: String(e instanceof Error ? e.message : e) }]
  }
  const gen = new Generator(b.layout, true)
  const tryIt = (f: () => void) => {
    try { f() } catch (e) {
      if (e instanceof CompileError) out.push({ path: e.src, message: e.message, line: lineOf(e.src) })
      else throw e
    }
  }
  tryIt(() => gen.conditionSource(file.ruin.when, 'ruin.when'))
  tryIt(() => gen.conditionSource(file.goal.when, 'goal.when'))
  file.evaluation.terms.forEach((t, i) => tryIt(() => gen.evaluationSource([{ text: t.value, src: `evaluation.terms[${i}].value`, weight: t.weight }])))
  for (const m of b.moves) {
    m.effect.forEach((text, i) => tryIt(() => gen.stepSource({ text: '0', src: 'probe' }, [{ text, src: `${m.src}[${i}]`, ref: m.ref }], m.params)))
  }
  ;(file.accrual?.effect ?? []).forEach((text, i) => tryIt(() => gen.stepSource({ text: '0', src: 'probe' }, [{ text, src: `accrual.effect[${i}]`, ref: 0 }], new Map())))
  for (const d of b.layout.defs.values()) tryIt(() => gen.checkDefinition(d))
  // one message per place is enough
  const seen = new Set<string>()
  return out.filter((x) => { const k = x.path + x.message; if (seen.has(k)) return false; seen.add(k); return true })
}
