/**
 * Resolves expressions of the closed vocabulary against a layout and writes
 * them as JavaScript over integer arrays.
 *
 * Every numeric expression has a static scale: its value is js / scale. A
 * rate read has scale 10000, a literal 0.5 has scale 10, x / 12 multiplies
 * the scale by 12. Lists have a fixed length per position, so aggregates are
 * unrolled. The generated text holds only numeric literals, array indices and
 * calls to the helpers in runtime.ts; no text from a domain file is copied
 * into it.
 *
 * Arrays the generated code sees:
 *   s   the state being stepped (live reads and all writes)
 *   p   the state at the start of the evaluation (value definitions read it)
 *   cs  constants: position fields outside the state, declared shock parameters
 *   sa  1 where a shock is in force this step
 *   sf  times each shock has fired, this step included
 */
import type { Ast, BinOp } from './parse'
import { parseExpr, ParseError } from './parse'
import { ceilDiv, floorDiv, gcd, lcm, literal } from '../numeric'
import { H } from './runtime'

export class CompileError extends Error {
  constructor(message: string, readonly src: string) {
    super(message)
  }
}

export interface BucketField {
  readonly path: string
  readonly size: number
  readonly round: 'down' | 'up'
  /** Stored units. */
  readonly scale: number
  readonly boundaries: Set<number>
}

export interface ScalarSlot {
  readonly kind: 'scalar'
  readonly name: string
  readonly type: string
  readonly scale: number
  /** Index into s, or -1 for a constant. */
  readonly state: number
  /** Index into cs, or -1 for a state field. */
  readonly constIdx: number
  readonly bucket: BucketField | null
}

export interface ItemSlot {
  readonly name: string
  readonly type: string
  readonly scale: number
  readonly stateBase: number
  readonly constBase: number
  readonly bucket: BucketField | null
}

export interface ListSlot {
  readonly kind: 'list'
  readonly name: string
  readonly n: number
  readonly fields: ReadonlyMap<string, ItemSlot>
}

export interface ShockSlot {
  readonly index: number
  readonly params: ReadonlyMap<string, { readonly constIdx: number; readonly scale: number }>
}

export interface DefSource {
  readonly id: string
  readonly path: string
  readonly params: readonly string[]
  readonly value?: string
  readonly effect?: readonly string[]
  readonly ref: number
}

export interface Layout {
  readonly scalars: ReadonlyMap<string, ScalarSlot>
  readonly lists: ReadonlyMap<string, ListSlot>
  readonly shocks: ReadonlyMap<string, ShockSlot>
  readonly defs: ReadonlyMap<string, DefSource>
  readonly cs: readonly number[]
}

interface Code {
  readonly t: 'num' | 'item' | 'list' | 'lambda'
  readonly js: string
  readonly scale: number
  readonly constant: boolean
  /** Self contained text for a constant, evaluated at compile time to place bucket boundaries. */
  readonly cjs: string
  readonly bucketed: boolean
  readonly direct?: BucketField | undefined
  readonly list?: ListSlot
  readonly itemIdx?: number | string
  readonly apply?: (item: Code) => Code
}

class Fn {
  readonly body: string[] = ["'use strict';", 'let t = 0;']
  readonly hoisted = new Map<string, Code>()
  tmp = 0
  constructor(readonly snapArr: 's' | 'p') {}
  name(prefix: string): string {
    return `${prefix}${this.tmp++}`
  }
}

interface Env {
  readonly fn: Fn
  readonly bind: ReadonlyMap<string, Code>
  readonly reads: 'live' | 'snap'
  readonly items: ReadonlyMap<string, Code>
  readonly ref: number
  readonly src: string
  readonly stack: readonly string[]
}


const num = (js: string, scale: number, extra: Partial<Code> = {}): Code => ({
  t: 'num', js, scale, constant: false, cjs: js, bucketed: false, ...extra,
})

/**
 * Generates the code of one compiled game: one step function per concrete
 * move, a goal test and the evaluation function.
 */
export class Generator {
  /** Parsed expressions, per generator: no state outlives one compile. */
  private readonly asts = new Map<string, Ast>()

  private parsed(text: string, src: string): Ast {
    let a = this.asts.get(text)
    if (a === undefined) {
      try {
        a = parseExpr(text)
      } catch (e) {
        if (e instanceof ParseError) throw new CompileError(`${e.message} at column ${e.at + 1} of "${text}"`, src)
        throw e
      }
      this.asts.set(text, a)
    }
    return a
  }
  constructor(
    private readonly layout: Layout,
    /** Bucketed game: ties on keys that read a bucketed field are left to the adversary. */
    private readonly adversarialTies: boolean,
  ) {}

  private evalConst(c: Code): number {
    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    return (new Function('cs', 'H', `'use strict'; let t = 0; return (${c.cjs});`) as (cs: readonly number[], h: typeof H) => number)(this.layout.cs, H)
  }

  private fail(env: Env, msg: string): never {
    throw new CompileError(msg, env.src)
  }

  private base(fn: Fn, src: string, ref: number, reads: 'live' | 'snap' = 'live'): Env {
    return { fn, bind: new Map(), reads, items: new Map(), ref, src, stack: [] }
  }

  // ----- functions -------------------------------------------------------

  /** (s, p, cs, sa, sf, H, X) => 0 continue, 1 ruin */
  stepSource(ruin: { text: string; src: string }, statements: readonly { text: string; src: string; ref: number }[], params: ReadonlyMap<string, number>): string {
    const fn = new Fn('p')
    const bind = new Map<string, Code>()
    for (const [k, v] of params) bind.set(k, { ...num(String(v), 1), constant: true })
    const r = this.bool(this.expr(this.parsed(ruin.text, ruin.src), { ...this.base(fn, ruin.src, -1), bind }))
    fn.body.push(`if ((${r.js}) !== 0) return 1;`)
    for (const st of statements) this.statement(this.parsed(st.text, st.src), { ...this.base(fn, st.src, st.ref), bind })
    fn.body.push('return 0;')
    return fn.body.join('\n')
  }

  /** (s, p, cs, sa, sf, H, X) => 1 when the condition holds */
  conditionSource(text: string, src: string): string {
    const fn = new Fn('s')
    const c = this.bool(this.expr(this.parsed(text, src), this.base(fn, src, -1)))
    fn.body.push(`return (${c.js}) !== 0 ? 1 : 0;`)
    return fn.body.join('\n')
  }

  /** (s, p, cs, sa, sf, H, X) => integer score, rounded once */
  evaluationSource(terms: readonly { text: string; src: string; weight: number }[]): string {
    const fn = new Fn('s')
    const codes = terms.map((t) => ({ c: this.numeric(this.expr(this.parsed(t.text, t.src), this.base(fn, t.src, -1)), t.src), w: t.weight }))
    const L = codes.reduce((acc, x) => lcm(acc, x.c.scale), 1)
    const parts = codes.map((x) => `${chk('*', x.c.js, x.w * (L / x.c.scale))}`)
    fn.body.push(`return H.R(${parts.reduce((a, b) => `${chk('+', a, b)}`, '0')}, ${L});`)
    return fn.body.join('\n')
  }

  /** Compiles a parameterless value definition on its own, to check it. */
  checkDefinition(d: DefSource): void {
    const fn = new Fn('p')
    if (d.value !== undefined && d.params.length === 0) this.hoist(d, this.base(fn, d.path, d.ref))
  }

  // ----- statements -----------------------------------------------------

  private statement(ast: Ast, env: Env): void {
    if (ast.k !== 'call') this.fail(env, 'a statement is a call to set, add, transfer or an effect definition')
    const lists = new Set<string>()
    this.iterated(ast, lists)
    if (lists.size > 1) this.fail(env, `one statement can iterate one list, this one names ${[...lists].join(' and ')}`)
    if (lists.size === 1) {
      const L = [...lists][0]!
      const list = this.layout.lists.get(L)
      if (list === undefined) this.fail(env, `"${L}" is not a list`)
      for (let i = 0; i < list.n; i++) {
        const items = new Map(env.items)
        items.set(L, this.item(list, i))
        this.call(ast, { ...env, items })
      }
    } else this.call(ast, env)
  }

  /** Lists written as L[] in a statement, outside the list argument of transfer. */
  private iterated(ast: Ast, out: Set<string>): void {
    switch (ast.k) {
      case 'path':
        if (ast.segs[1] === '[]' && this.layout.lists.has(ast.segs[0]!)) out.add(ast.segs[0]!)
        return
      case 'call':
        ast.args.forEach((a, i) => { if (!(ast.fn === 'transfer' && i === 2)) this.iterated(a, out) })
        return
      case 'lambda': this.iterated(ast.body, out); return
      case 'bin': this.iterated(ast.a, out); this.iterated(ast.b, out); return
      case 'neg': case 'not': this.iterated(ast.a, out); return
      default: return
    }
  }

  private call(ast: Extract<Ast, { k: 'call' }>, env: Env): void {
    const fn = env.fn
    if (ast.fn === 'set' || ast.fn === 'add') {
      if (ast.args.length !== 2) this.fail(env, `${ast.fn} takes a path and a value`)
      const target = this.target(ast.args[0]!, env)
      const v = this.numeric(this.expr(ast.args[1]!, env), env.src)
      const conv = this.toScale(v, target.scale)
      const w = ast.fn === 'set' ? conv : chk('+', 'o', conv)
      fn.body.push(`{ const o = s[${target.idx}]; const v = ${w}; s[${target.idx}] = v; if (X.t !== null && v !== o) X.t(${target.idx}, o, v, ${env.ref}); }`)
      return
    }
    if (ast.fn === 'transfer') {
      if (ast.args.length !== 4) this.fail(env, 'transfer takes an amount, a source field, a list field and an ordering')
      const amount = this.numeric(this.expr(ast.args[0]!, env), env.src)
      const from = this.target(ast.args[1]!, env)
      const toAst = ast.args[2]!
      if (toAst.k !== 'path' || toAst.segs.length !== 3 || toAst.segs[1] !== '[]') this.fail(env, 'the third argument of transfer is a list field, written L[].field')
      const list = this.layout.lists.get(toAst.segs[0]!)
      const field = list?.fields.get(toAst.segs[2]!)
      if (list === undefined || field === undefined) this.fail(env, `"${toAst.segs.join('.')}" is not a list field`)
      if (field.stateBase < 0) this.fail(env, `"${toAst.segs[0]}[].${toAst.segs[2]}" is not a state field, it cannot be written`)
      if (field.scale !== from.scale) this.fail(env, 'transfer moves between fields of the same unit')
      const by = this.expr(ast.args[3]!, env)
      if (by.t !== 'lambda') this.fail(env, 'the fourth argument of transfer is an ordering, written d => expression')
      const keys = Array.from({ length: list.n }, (_, i) => this.numeric(by.apply!(this.item(list, i)), env.src))
      const K = keys.reduce((acc, k) => lcm(acc, k.scale), 1)
      const adv = this.adversarialTies && keys.some((k) => k.bucketed) ? 1 : 0
      const slots = Array.from({ length: list.n }, (_, i) => field.stateBase + i)
      fn.body.push(`H.tr(s, X, ${this.toScale(amount, from.scale)}, ${from.idx}, [${slots.join(', ')}], [${keys.map((k) => this.scaleTo(k, K)).join(', ')}], ${adv}, ${env.ref});`)
      return
    }
    const def = this.layout.defs.get(ast.fn)
    if (def !== undefined && def.effect !== undefined) {
      if (env.stack.includes(def.id)) this.fail(env, `definition "${def.id}" uses itself`)
      if (ast.args.length !== def.params.length) this.fail(env, `${def.id} takes ${def.params.length} argument(s), got ${ast.args.length}`)
      const bind = new Map<string, Code>()
      def.params.forEach((p, i) => bind.set(p, this.expr(ast.args[i]!, env)))
      const inner: Env = { fn, bind, reads: 'live', items: new Map(), ref: def.ref, src: def.path, stack: [...env.stack, def.id] }
      def.effect.forEach((text, i) => this.statement(this.parsed(text, `${def.path}.effect[${i}]`), { ...inner, src: `${def.path}.effect[${i}]` }))
      return
    }
    this.fail(env, `"${ast.fn}" is not an effect: a statement calls set, add, transfer or an effect definition`)
  }

  private target(ast: Ast, env: Env): { idx: number; scale: number } {
    if (ast.k !== 'path') this.fail(env, 'the target of a write is a field path')
    const c = this.path(ast, env)
    if (c.direct === undefined || !/^s\[\d+\]$/.test(c.js)) this.fail(env, `"${ast.segs.join('.')}" is not a state field of one item, it cannot be written`)
    return { idx: Number(c.js.slice(2, -1)), scale: c.direct.scale }
  }

  // ----- expressions ----------------------------------------------------

  /**
   * A constant subexpression (position values outside the state, declared
   * shock parameters, literals) is computed once here and written as a
   * literal. Same helpers, same checks; an overflow stays in the code so it
   * is raised when the step runs, as before.
   */
  private expr(ast: Ast, env: Env): Code {
    const c = this.exprRaw(ast, env)
    if (c.t !== 'num' || !c.constant || /^\(?-?\d+\)?$/.test(c.js)) return c
    let v: number
    try { v = this.evalConst(c) } catch { return c }
    if (!Number.isSafeInteger(v)) return c
    const lit = v < 0 ? `(${v})` : String(v)
    return { ...c, js: lit, cjs: lit }
  }

  private exprRaw(ast: Ast, env: Env): Code {
    switch (ast.k) {
      case 'num': {
        const l = literal(ast.text)
        if (l === null) this.fail(env, `"${ast.text}" is not a number the engine can hold exactly`)
        return { ...num(String(l.num), l.scale), constant: true }
      }
      case 'neg': {
        const a = this.numeric(this.expr(ast.a, env), env.src)
        return this.op([a], a.scale, (x) => `(-${x})`)
      }
      case 'not': {
        const a = this.bool(this.expr(ast.a, env))
        return this.op([a], 1, (x) => `((${x}) !== 0 ? 0 : 1)`)
      }
      case 'bin': return this.bin(ast.op, ast.a, ast.b, env)
      case 'path': return this.path(ast, env)
      case 'call': return this.callExpr(ast, env)
      case 'lambda': {
        const self = this
        return {
          t: 'lambda', js: '', cjs: '', scale: 1, constant: false, bucketed: false,
          apply(item: Code): Code {
            const bind = new Map(env.bind)
            bind.set(ast.param, item)
            return self.expr(ast.body, { ...env, bind })
          },
        }
      }
    }
  }

  private op(children: readonly Code[], scale: number, f: (...xs: string[]) => string): Code {
    const constant = children.every((c) => c.constant)
    return {
      t: 'num', scale, constant,
      js: f(...children.map((c) => c.js)),
      cjs: constant ? f(...children.map((c) => c.cjs)) : '',
      bucketed: children.some((c) => c.bucketed),
    }
  }

  private scaleTo(c: Code, L: number): string {
    const k = L / c.scale
    return k === 1 ? c.js : scaledLiteral(c.js, k) ?? `${chk('*', c.js, k)}`
  }

  private scaleToC(c: Code, L: number): string {
    const k = L / c.scale
    return k === 1 ? c.cjs : scaledLiteral(c.cjs, k) ?? `${chk('*', c.cjs, k)}`
  }

  private both(a: Code, b: Code, f: (x: string, y: string) => string, scale?: number): Code {
    const L = lcm(a.scale, b.scale)
    const constant = a.constant && b.constant
    return {
      t: 'num', scale: scale ?? L, constant,
      js: f(this.scaleTo(a, L), this.scaleTo(b, L)),
      cjs: constant ? f(this.scaleToC(a, L), this.scaleToC(b, L)) : '',
      bucketed: a.bucketed || b.bucketed,
    }
  }

  /** Integer at the target scale, rounded half away from zero once. */
  private toScale(c: Code, target: number): string {
    const g = gcd(target, c.scale)
    const up = target / g
    const down = c.scale / g
    const scaled = up === 1 ? c.js : `${chk('*', c.js, up)}`
    return down === 1 ? scaled : `H.R(${scaled}, ${down})`
  }

  private numeric(c: Code, src: string): Code {
    if (c.t !== 'num') throw new CompileError(c.t === 'item' ? 'an item is not a number; read one of its fields' : c.t === 'list' ? 'a list is not a number; use sum, min or max' : 'an ordering d => x is only an argument', src)
    return c
  }

  private bool(c: Code): Code {
    if (c.t !== 'num') throw new CompileError('a condition must be a number or a comparison', '')
    return c
  }

  private bin(op: BinOp, aAst: Ast, bAst: Ast, env: Env): Code {
    if (op === '/') {
      const a = this.numeric(this.expr(aAst, env), env.src)
      if (bAst.k !== 'num' || !/^\d+$/.test(bAst.text) || Number(bAst.text) <= 0) this.fail(env, 'division is only by a positive whole number written in the expression')
      const k = Number(bAst.text)
      return { ...a, scale: a.scale * k, direct: undefined }
    }
    const a = this.numeric(this.expr(aAst, env), env.src)
    const b = this.numeric(this.expr(bAst, env), env.src)
    switch (op) {
      case '+': return this.both(a, b, (x, y) => `${chk('+', x, y)}`)
      case '-': return this.both(a, b, (x, y) => `${chk('-', x, y)}`)
      case '*': {
        const constant = a.constant && b.constant
        return { t: 'num', scale: a.scale * b.scale, constant, js: `${chk('*', a.js, b.js)}`, cjs: constant ? `${chk('*', a.cjs, b.cjs)}` : '', bucketed: a.bucketed || b.bucketed }
      }
      case 'and': return this.both(a, b, (x, y) => `((${x}) !== 0 && (${y}) !== 0 ? 1 : 0)`, 1)
      case 'or': return this.both(a, b, (x, y) => `((${x}) !== 0 || (${y}) !== 0 ? 1 : 0)`, 1)
      default: {
        if (a.direct !== undefined && b.constant) this.boundary(a.direct, op, b)
        if (b.direct !== undefined && a.constant) this.boundary(b.direct, flip(op), a)
        const jsop = op === '==' ? '===' : op === '!=' ? '!==' : op
        return this.both(a, b, (x, y) => `(${x} ${jsop} ${y} ? 1 : 0)`, 1)
      }
    }
  }

  /** A comparison of a bucketed field with a constant: its cut becomes a bucket boundary. */
  private boundary(field: BucketField, op: BinOp, c: Code): void {
    if (field.size <= 1) return
    let value: number
    try {
      value = this.evalConst(c)
    } catch {
      return
    }
    const n = value * field.scale
    const d = c.scale
    if (!Number.isSafeInteger(n)) return
    const cuts: number[] = []
    if (op === '>=' || op === '<') cuts.push(ceilDiv(n, d))
    else if (op === '>' || op === '<=') cuts.push(floorDiv(n, d) + 1)
    else if (n % d === 0) cuts.push(n / d, n / d + 1)
    for (const cut of cuts) field.boundaries.add(field.round === 'down' ? cut : cut - 1)
  }

  private item(list: ListSlot, i: number | string): Code {
    return { t: 'item', js: String(i), cjs: '', scale: 1, constant: false, bucketed: false, list, itemIdx: i }
  }

  private readArr(env: Env): string {
    return env.reads === 'live' ? 's' : env.fn.snapArr
  }

  private path(ast: Extract<Ast, { k: 'path' }>, env: Env): Code {
    const segs = ast.segs
    const head = segs[0]!
    const bound = env.bind.get(head)
    if (bound !== undefined) {
      if (segs.length === 1) return bound
      if (bound.t === 'item' && segs.length === 2) return this.field(bound, segs[1]!, env)
      this.fail(env, `"${segs.join('.')}" cannot be read`)
    }
    if (head === 'shock') {
      const sh = segs.length === 3 ? this.layout.shocks.get(segs[1]!) : undefined
      if (sh === undefined) this.fail(env, `"${segs.join('.')}" is not a shock read; write shock.<id>.active, .fired or .<parameter>`)
      const what = segs[2]!
      if (what === 'active') return num(`sa[${sh.index}]`, 1)
      if (what === 'fired') return num(`sf[${sh.index}]`, 1)
      const p = sh.params.get(what)
      if (p === undefined) this.fail(env, `shock "${segs[1]}" has no parameter "${what}"`)
      return { ...num(`cs[${p.constIdx}]`, p.scale), constant: true }
    }
    const list = this.layout.lists.get(head)
    if (list !== undefined) {
      if (segs.length === 1) return { t: 'list', js: '', cjs: '', scale: 1, constant: false, bucketed: false, list }
      if (segs[1] !== '[]') this.fail(env, `read an item of "${head}" through ${head}[] in a statement or d => d.field in an aggregate`)
      const cur = env.items.get(head)
      if (cur === undefined) this.fail(env, `${head}[] is only valid inside a statement`)
      if (segs.length === 2) return cur
      if (segs.length === 3) return this.field(cur, segs[2]!, env)
      this.fail(env, `"${segs.join('.')}" cannot be read`)
    }
    const sc = this.layout.scalars.get(head)
    if (sc !== undefined && segs.length === 1) {
      if (sc.type === 'text') this.fail(env, `"${head}" is a text field, a label, and cannot be read`)
      if (sc.state >= 0) {
        const arr = this.readArr(env)
        return { ...num(`${arr}[${sc.state}]`, sc.scale), bucketed: sc.bucket !== null && sc.bucket.size > 1, ...(sc.bucket !== null ? { direct: sc.bucket } : {}) }
      }
      return { ...num(`cs[${sc.constIdx}]`, sc.scale), constant: true }
    }
    const def = this.layout.defs.get(head)
    if (def !== undefined && segs.length === 1) return this.valueDef(def, [], env)
    this.fail(env, `unknown name "${head}": not a field, a list, a shock, a parameter, a primitive or a definition`)
  }

  private field(item: Code, name: string, env: Env): Code {
    const list = item.list!
    const f = list.fields.get(name)
    if (f === undefined) this.fail(env, `items of "${list.name}" have no field "${name}"`)
    if (f.type === 'text') this.fail(env, `"${list.name}[].${name}" is a text field, a label, and cannot be read`)
    const idx = item.itemIdx!
    if (f.stateBase >= 0) {
      const arr = this.readArr(env)
      const js = typeof idx === 'number' ? `${arr}[${f.stateBase + idx}]` : `${arr}[${f.stateBase} + ${idx}]`
      return { ...num(js, f.scale), bucketed: f.bucket !== null && f.bucket.size > 1, ...(f.bucket !== null ? { direct: f.bucket } : {}) }
    }
    const js = typeof idx === 'number' ? `cs[${f.constBase + idx}]` : `cs[${f.constBase} + ${idx}]`
    return { ...num(js, f.scale), constant: typeof idx === 'number' }
  }

  private callExpr(ast: Extract<Ast, { k: 'call' }>, env: Env): Code {
    const args = ast.args
    switch (ast.fn) {
      case 'sum': case 'every': case 'any': case 'argmin': case 'argmax':
        return this.aggregate(ast.fn, args, env)
      case 'min': case 'max': {
        if (args.length === 2) {
          const a = this.expr(args[0]!, env)
          if (a.t === 'list') return this.aggregate(ast.fn, args, env)
          const b = this.numeric(this.expr(args[1]!, env), env.src)
          const m = ast.fn === 'min' ? 'Math.min' : 'Math.max'
          return this.both(this.numeric(a, env.src), b, (x, y) => `${m}(${x}, ${y})`)
        }
        this.fail(env, `${ast.fn} takes two numbers, or a list and an ordering`)
      }
      // falls through: fail never returns
      case 'set': case 'add': case 'transfer':
        this.fail(env, `${ast.fn} is an effect and cannot be used as a value`)
    }
    const def = this.layout.defs.get(ast.fn)
    if (def === undefined) this.fail(env, `unknown function "${ast.fn}": not a primitive or a definition`)
    if (def.effect !== undefined) this.fail(env, `"${def.id}" is an effect definition and cannot be used as a value`)
    if (args.length !== def.params.length) this.fail(env, `${def.id} takes ${def.params.length} argument(s), got ${args.length}`)
    return this.valueDef(def, args.map((a) => this.expr(a, env)), env)
  }

  private aggregate(fn: string, args: readonly Ast[], env: Env): Code {
    if (args.length !== 2) this.fail(env, `${fn} takes a list and an ordering d => x`)
    const l = this.expr(args[0]!, env)
    if (l.t !== 'list') this.fail(env, `the first argument of ${fn} is a list`)
    const lam = this.expr(args[1]!, env)
    if (lam.t !== 'lambda') this.fail(env, `the second argument of ${fn} is written d => x`)
    const list = l.list!
    const bodies = Array.from({ length: list.n }, (_, i) => this.numeric(lam.apply!(this.item(list, i)), env.src))
    if (fn === 'argmin' || fn === 'argmax') {
      if (list.n === 0) this.fail(env, `${fn} over an empty list has no item`)
      const K = bodies.reduce((acc, b) => lcm(acc, b.scale), 1)
      const adv = this.adversarialTies && bodies.some((b) => b.bucketed) ? 1 : 0
      const t = env.fn.name('t')
      env.fn.body.push(`const ${t} = H.am([${bodies.map((b) => this.scaleTo(b, K)).join(', ')}], ${fn === 'argmin' ? 1 : -1}, X, ${adv});`)
      return this.item(list, t)
    }
    if (bodies.length === 0) {
      const v = fn === 'every' ? '1' : '0'
      return { ...num(v, 1), constant: true }
    }
    const K = bodies.reduce((acc, b) => lcm(acc, b.scale), 1)
    const constant = bodies.every((b) => b.constant)
    const join = (xs: string[]): string => {
      switch (fn) {
        case 'sum': return xs.reduce((a, b) => `${chk('+', a, b)}`)
        case 'min': return `Math.min(${xs.join(', ')})`
        case 'max': return `Math.max(${xs.join(', ')})`
        case 'every': return `(${xs.map((x) => `(${x}) !== 0`).join(' && ')} ? 1 : 0)`
        default: return `(${xs.map((x) => `(${x}) !== 0`).join(' || ')} ? 1 : 0)`
      }
    }
    return {
      t: 'num',
      scale: fn === 'every' || fn === 'any' ? 1 : K,
      constant,
      js: join(bodies.map((b) => this.scaleTo(b, K))),
      cjs: constant ? join(bodies.map((b) => this.scaleToC(b, K))) : '',
      bucketed: bodies.some((b) => b.bucketed),
    }
  }

  private valueDef(def: DefSource, args: readonly Code[], env: Env): Code {
    if (def.value === undefined) this.fail(env, `"${def.id}" is an effect definition and cannot be used as a value`)
    if (env.stack.includes(def.id)) this.fail(env, `definition "${def.id}" uses itself`)
    if (args.length !== def.params.length) this.fail(env, `${def.id} takes ${def.params.length} argument(s), got ${args.length}`)
    if (def.params.length === 0) return this.hoist(def, env)
    const bind = new Map<string, Code>()
    def.params.forEach((p, i) => bind.set(p, args[i]!))
    return this.expr(this.parsed(def.value, `${def.path}.value`), { fn: env.fn, bind, reads: 'snap', items: new Map(), ref: def.ref, src: `${def.path}.value`, stack: [...env.stack, def.id] })
  }

  /** A parameterless value definition is computed once per evaluation, from the snapshot. */
  private hoist(def: DefSource, env: Env): Code {
    const known = env.fn.hoisted.get(def.id)
    if (known !== undefined) return known
    const body = this.expr(this.parsed(def.value!, `${def.path}.value`), {
      fn: env.fn, bind: new Map(), reads: 'snap', items: new Map(), ref: def.ref, src: `${def.path}.value`, stack: [...env.stack, def.id],
    })
    if (body.t !== 'num') {
      if (body.t === 'item') {
        env.fn.hoisted.set(def.id, body)
        return body
      }
      throw new CompileError(`definition "${def.id}" must be a number or an item`, `${def.path}.value`)
    }
    const name = env.fn.name('v')
    env.fn.body.push(`const ${name} = ${body.js};`)
    const c: Code = { ...body, js: name }
    env.fn.hoisted.set(def.id, c)
    return c
  }
}

/**
 * Checked integer arithmetic, written inline. Same test as numeric.ts: the
 * result of +, - or * on safe integers is exact exactly when it is within
 * the safe range, and a true result outside it rounds to a float outside it.
 * t is a function local temp; each use reads it straight after writing it,
 * after both operands are already values, so nesting is safe.
 */
function chk(op: '+' | '-' | '*', x: string | number, y: string | number): string {
  return `(t = (${x}) ${op} (${y}), t <= 9007199254740991 && t >= -9007199254740991 ? t : H.O())`
}

/** An integer literal times k, written as a literal when it stays a safe integer. */
function scaledLiteral(js: string, k: number): string | null {
  const m = /^\(?(-?\d+)\)?$/.exec(js)
  if (m === null) return null
  const v = Number(m[1]) * k
  if (!Number.isSafeInteger(v)) return null
  return v < 0 ? `(${v})` : String(v)
}

function flip(op: BinOp): BinOp {
  switch (op) {
    case '<': return '>'
    case '<=': return '>='
    case '>': return '<'
    case '>=': return '<='
    default: return op
  }
}
