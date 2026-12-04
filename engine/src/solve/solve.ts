/**
 * solve: one request in, one Result out. Pure: the same request and seed give
 * a byte identical result (canonicalStringify).
 */
import type {
  AdversaryMove, Assumptions, CompileOptions, DeclaredShock, Figure, Game, LoadedDomain, NonEmpty, Outcome, Plan, Position,
  Reading, ReadingName, Ref, Result, ScriptedReading, SolveOptions, SolveRequest, SolvedTable, SolvedTableArtifact,
  Snapshot, Strategy, TableEntry, Trace, TraceStep, Unit,
} from '../../types'
import { DEFAULT_MAX_STATES, READING_KIND, READING_STEPS_BOUND } from '../../types'
import { EngineError } from '../numeric'
import { compileModel, type CompiledModel } from '../model/compile'
import { TableSolver, Unresolved } from './table'
import { guaranteedLine, replayProjection, type LineStep } from './replay'
import { FRONTIER, OUTCOME_NAMES, RUIN, WIN, compareValues, entryValue, type Value } from './value'

export const SCOPE =
  'This holds for the rules in this domain file, the figures given and the limits declared, and for nothing outside them. The guarantee holds for the shipped domain files and for files that use direct comparisons only.'

/** The solver behind a table solved in this process, kept on the table itself. Absent on a loaded table. */
const SOLVER = Symbol('solver')
type WithSolver = SolvedTable & { [SOLVER]?: TableSolver<number[]> }
const solverOf = (t: SolvedTable): TableSolver<number[]> | undefined => (t as WithSolver)[SOLVER]

function attach(solver: TableSolver<number[]>, model: CompiledModel, domain: LoadedDomain, position: Position, shocks: readonly DeclaredShock[]): SolvedTable {
  const table: SolvedTable = {
    get rootKey() { return solver.rootKey },
    horizon: model.horizon,
    get size() { return solver.size },
    entry: (i) => solver.entry(i),
    lookup: (k) => solver.lookup(k),
    domainDigest: domain.digest,
    position,
    shocks: [...shocks],
    bucketing: model.bucketing,
    userMoves: model.userMoves,
  }
  Object.defineProperty(table, SOLVER, { value: solver, enumerable: false })
  return table
}

export function solveTable(domain: LoadedDomain, position: Position, shocks: readonly DeclaredShock[], options: SolveOptions & CompileOptions = {}): SolvedTable {
  const model = compileModel(domain, position, shocks, options)
  const solver = new TableSolver(model.game, {
    seed: options.seed ?? 0,
    maxStates: options.budget?.maxStates ?? DEFAULT_MAX_STATES,
    ...(options.onProgress ? { onProgress: options.onProgress } : {}),
  })
  solver.solveRoot()
  return attach(solver, model, domain, position, shocks)
}

function ref(domain: LoadedDomain, key: string): Ref {
  const r = domain.refs[key]
  if (r === undefined) throw new EngineError(`no rule for ${key}`)
  return r
}

function figure(value: number, unit: Unit, refs: NonEmpty<Ref>, at?: number): Figure {
  return at === undefined ? { value, unit, refs } : { value, unit, refs, at }
}

function trace<S>(game: Game<S>, start: S, line: readonly LineStep[], end: number): { trace: Trace; snapshots: Snapshot[]; last: S } {
  const steps: TraceStep[] = []
  const snapshots: Snapshot[] = [game.snapshot(start)]
  let s = start
  for (const st of line) {
    const ex = game.explain(s, st.user, st.adversary)[st.branch]!
    const after = game.snapshot(ex.transition.next)
    steps.push({
      step: game.step(s) + 1,
      userMove: game.userMoves(s)[st.user]!,
      adversaryMove: game.adversaryMoves(s)[st.adversary]!,
      deltas: ex.deltas,
      after,
    })
    snapshots.push(after)
    s = ex.transition.next
  }
  return { trace: { steps, end: OUTCOME_NAMES[end]! }, snapshots, last: s }
}

function stepsFigure(domain: LoadedDomain, v: Value): Figure {
  const r = v.o === WIN ? ref(domain, 'readout.metric') : v.o === RUIN ? ref(domain, 'ruin') : ref(domain, 'goal')
  return figure(v.d, 'steps', [r])
}

/** The unit of a figure comes from the declared type of the field it reads, never from a fixed choice. */
function unitOfField(domain: LoadedDomain, path: string): Unit {
  const spec = domain.file.position_schema[path]
  if (spec === undefined) throw new EngineError(`no declared type for ${path}`)
  switch (spec.type) {
    case 'money': return 'money'
    case 'rate': case 'fraction': return 'rate'
    default: return 'count'
  }
}

function tightest(domain: LoadedDomain, snapshots: readonly Snapshot[]): Figure {
  const tp = domain.file.readout.tight_point
  const after = snapshots.length > 1 ? snapshots.slice(1) : snapshots
  let best = after[0]!.fields[tp.of] ?? 0
  let at = after[0]!.step
  for (const s of after) {
    const x = s.fields[tp.of] ?? 0
    if (tp.take === 'min' ? x < best : x > best) { best = x; at = s.step }
  }
  return figure(best, unitOfField(domain, tp.of), [ref(domain, 'readout.tight_point')], at)
}

function reading(domain: LoadedDomain, name: ReadingName, v: Value, t: Trace, snapshots: readonly Snapshot[]): Reading {
  const spec = domain.file.readings[name]
  const template = v.o === WIN ? spec.verdict.win : v.o === RUIN ? spec.verdict.ruin : spec.verdict.frontier
  const r: Reading = {
    name,
    kind: READING_KIND[name],
    label: spec.label,
    ref: ref(domain, `readings.${name}`),
    outcome: OUTCOME_NAMES[v.o]!,
    steps: stepsFigure(domain, v),
    stepsBound: READING_STEPS_BOUND[name],
    verdict: template.split('{steps}').join(String(v.d)),
    tightest: tightest(domain, snapshots),
    trace: t,
  }
  return v.o === FRONTIER ? { ...r, score: figure(v.sc, 'score', [ref(domain, 'evaluation')]) } : r
}

function projection(domain: LoadedDomain, model: CompiledModel, solver: TableSolver<number[]>, name: ScriptedReading): Reading {
  const p = replayProjection(model, solver, name)
  const line = p.line.map((x) => ({ user: x.user, adversary: x.adversary, branch: 0 }))
  const t = trace(model.exact, model.exact.initial, line, p.value.o)
  return reading(domain, name, p.value, t.trace, t.snapshots)
}

function assumptions(domain: LoadedDomain, model: CompiledModel, position: Position, shocks: readonly DeclaredShock[]): Assumptions {
  return {
    domain: domain.file.id,
    version: domain.file.version,
    domainDigest: domain.digest,
    position,
    shocks: [...shocks],
    horizon: model.horizon,
    bucketing: model.bucketing,
    userMoves: model.userMoves,
    scope: SCOPE,
  }
}

function solverFor(req: SolveRequest, model: CompiledModel): TableSolver<number[]> {
  const options = {
    seed: req.seed,
    maxStates: req.budget?.maxStates ?? DEFAULT_MAX_STATES,
    ...(req.onProgress ? { onProgress: req.onProgress } : {}),
  }
  if (req.table !== undefined) {
    if (req.table.domainDigest !== req.domain.digest) throw new EngineError('the table was solved for a different domain file')
    const attached = solverOf(req.table)
    if (attached !== undefined && attached.game.key(attached.game.initial) === model.game.key(model.game.initial)) return attached
    const solver = new TableSolver(model.game, options)
    solver.preload(Array.from({ length: req.table.size }, (_, i) => req.table!.entry(i)), req.table.rootKey)
    solver.ensure(model.game.initial)
    return solver
  }
  return new TableSolver(model.game, options).solveRoot()
}

export function solve(req: SolveRequest): Result {
  const seed = req.seed >>> 0
  try {
    const model = compileModel(req.domain, req.position, req.shocks, req.horizon === undefined ? {} : { horizon: req.horizon })
    const base = { seed, assumptions: assumptions(req.domain, model, req.position, req.shocks) }
    if (req.mode === 'replay') return refute(req, model, base)
    const solver = solverFor(req, model)
    const game = model.game
    const root = solver.ensure(game.initial)
    const rootValue = entryValue(root)
    const g = guaranteedLine(game, solver, game.initial)
    const gt = trace(game, game.initial, g.line, g.end)
    const readings: Record<ReadingName, Reading> = {
      favourable: projection(req.domain, model, solver, 'favourable'),
      typical: projection(req.domain, model, solver, 'typical'),
      guaranteed: reading(req.domain, 'guaranteed', rootValue, gt.trace, gt.snapshots),
    }
    const plan: Plan = { firstMove: model.userMoves[Math.max(0, root.move)]!, tableRootKey: solver.rootKey }
    if (rootValue.o === WIN) {
      return { ...base, kind: 'guaranteed', plan, steps: readings.guaranteed.steps, stepsBound: 'at_most', tightest: readings.guaranteed.tightest, readings }
    }
    return { ...base, kind: 'not_guaranteed', best: plan, defeat: gt.trace, readings }
  } catch (e) {
    if (e instanceof Unresolved) {
      const model = compileModel(req.domain, req.position, req.shocks)
      return { kind: 'unresolved', seed, states: e.states, assumptions: assumptions(req.domain, model, req.position, req.shocks) }
    }
    if (e instanceof EngineError) return { kind: 'error', seed, message: e.message }
    throw e
  }
}

/** A proposed strategy against every allowed adversary line, on the bucketed game. */
function refute(req: SolveRequest, model: CompiledModel, base: { seed: number; assumptions: Assumptions }): Result {
  const strategy: Strategy | undefined = req.strategy
  if (strategy === undefined) return { kind: 'error', seed: base.seed, message: 'replay needs a strategy' }
  const game = model.game
  const index = (m: { id: string; params: Readonly<Record<string, number>> }) => {
    const i = model.userMoves.findIndex((u) => u.id === m.id && Object.keys(u.params).every((k) => u.params[k] === m.params[k]) && Object.keys(m.params).length === Object.keys(u.params).length)
    if (i < 0) throw new EngineError(`"${m.id}" with these parameters is not a move of this domain`)
    return i
  }
  const moves = strategy.kind === 'hold' ? [index(strategy.move)] : strategy.moves.map(index)
  if (moves.length === 0) return { kind: 'error', seed: base.seed, message: 'a sequence strategy needs at least one move' }
  const moveAt = (t: number) => moves[Math.min(t, moves.length - 1)]!
  const memo = new Map<string, { v: Value; a: number; k: number }>()
  const solveState = (s: number[]): Value => {
    const key = game.key(s)
    const known = memo.get(key)
    if (known !== undefined) return known.v
    let best: { v: Value; a: number; k: number }
    if (game.isGoal(s)) best = { v: { o: WIN, d: 0, sc: 0 }, a: -1, k: -1 }
    else if (game.step(s) >= game.horizon) best = { v: { o: FRONTIER, d: 0, sc: game.evaluate(s) }, a: -1, k: -1 }
    else {
      let w: { v: Value; a: number; k: number } | null = null
      const u = moveAt(game.step(s))
      for (let a = 0; a < game.adversaryMoves(s).length; a++) {
        game.next(s, u, a).forEach((tr, k) => {
          let v: Value
          if (tr.kind === 'goal') v = { o: WIN, d: 1, sc: 0 }
          else if (tr.kind === 'ruin') v = { o: RUIN, d: 1, sc: 0 }
          else { const c = solveState(tr.next); v = { o: c.o, d: c.d + 1, sc: c.sc } }
          if (w === null || compareValues(v, w.v) < 0) w = { v, a, k }
        })
      }
      best = w!
    }
    memo.set(key, best)
    return best.v
  }
  const v = solveState(game.initial)
  const line: LineStep[] = []
  let s = game.initial
  for (;;) {
    const m = memo.get(game.key(s))!
    if (m.a < 0) break
    line.push({ user: moveAt(game.step(s)), adversary: m.a, branch: m.k })
    const tr = game.next(s, moveAt(game.step(s)), m.a)[m.k]!
    if (tr.kind !== 'continue') break
    s = tr.next
  }
  const t = trace(game, game.initial, line, v.o)
  if (v.o === WIN) {
    const g = reading(req.domain, 'guaranteed', v, t.trace, t.snapshots)
    const proj = (name: ScriptedReading): Reading => {
      const lineP: LineStep[] = []
      let x = model.exact.initial
      let o = FRONTIER
      let sc = 0
      for (;;) {
        if (model.exact.isGoal(x)) { o = WIN; break }
        if (model.exact.step(x) >= model.exact.horizon) { o = FRONTIER; sc = model.exact.evaluate(x); break }
        const u = moveAt(model.exact.step(x))
        const a = model.exact.scripted(name, x)
        lineP.push({ user: u, adversary: a, branch: 0 })
        const tr = model.exact.next(x, u, a)[0]
        if (tr.kind === 'goal') { o = WIN; break }
        if (tr.kind === 'ruin') { o = RUIN; break }
        x = tr.next
      }
      const tt = trace(model.exact, model.exact.initial, lineP, o)
      return reading(req.domain, name, { o, d: lineP.length, sc }, tt.trace, tt.snapshots)
    }
    const readings = { favourable: proj('favourable'), typical: proj('typical'), guaranteed: g }
    return { ...base, kind: 'guaranteed', plan: { firstMove: model.userMoves[moves[0]!]!, tableRootKey: game.key(game.initial) }, steps: g.steps, stepsBound: 'at_most', tightest: g.tightest, readings }
  }
  const last = t.trace.steps[t.trace.steps.length - 1]
  const failRef = v.o === RUIN ? ref(req.domain, 'ruin') : ref(req.domain, 'goal')
  const adversaryMove: AdversaryMove = last?.adversaryMove ?? { fire: [] }
  return {
    ...base,
    kind: 'refuted',
    failsAt: figure(v.d, 'steps', [failRef]),
    adversaryMove,
    state: last?.after ?? game.snapshot(game.initial),
    trace: t.trace,
  }
}

export function serialiseTable(table: SolvedTable, options: { readonly regionOnly?: boolean } = {}): SolvedTableArtifact {
  let entries: TableEntry[]
  const solver = solverOf(table)
  if (options.regionOnly === true) {
    if (solver === undefined) throw new EngineError('the region of a loaded table cannot be recomputed without its game')
    entries = region(solver)
  } else entries = Array.from({ length: table.size }, (_, i) => table.entry(i))
  return {
    format: 1,
    domainDigest: table.domainDigest,
    position: table.position,
    shocks: table.shocks,
    bucketing: table.bucketing,
    horizon: table.horizon,
    userMoves: table.userMoves,
    rootKey: table.rootKey,
    regionOnly: options.regionOnly === true,
    keys: entries.map((e) => e.key),
    steps: entries.map((e) => e.step),
    outcomes: entries.map((e) => e.outcome),
    distances: entries.map((e) => e.distance),
    moves: entries.map((e) => e.move),
    scores: entries.map((e) => (e.score === undefined ? null : e.score)),
  }
}

/** Every state reachable from the root under the stored moves and every adversary answer. */
function region(solver: TableSolver<number[]>): TableEntry[] {
  const game = solver.game
  const out: TableEntry[] = []
  const seen = new Set<string>([solver.rootKey])
  const queue = [solver.rootKey]
  while (queue.length > 0) {
    const key = queue.shift()!
    const e = solver.lookup(key)!
    out.push(e)
    if (e.move < 0) continue
    const s = game.decode(key)
    for (let a = 0; a < game.adversaryMoves(s).length; a++) {
      for (const tr of game.next(s, e.move, a)) {
        if (tr.kind !== 'continue' || game.step(tr.next) >= game.horizon) continue
        const k = game.key(tr.next)
        if (!seen.has(k)) { seen.add(k); queue.push(k) }
      }
    }
  }
  return out
}

export function loadTable(artifact: SolvedTableArtifact): SolvedTable {
  if (artifact.format !== 1) throw new EngineError(`unknown table format ${String(artifact.format)}`)
  const index = new Map<string, number>()
  artifact.keys.forEach((k, i) => index.set(k, i))
  const entry = (i: number): TableEntry => {
    const outcome = artifact.outcomes[i]! as Outcome
    const e: TableEntry = { key: artifact.keys[i]!, step: artifact.steps[i]!, outcome, distance: artifact.distances[i]!, move: artifact.moves[i]! }
    const sc = artifact.scores[i]
    return sc === null || sc === undefined ? e : { ...e, score: sc }
  }
  return {
    rootKey: artifact.rootKey,
    horizon: artifact.horizon,
    size: artifact.keys.length,
    entry,
    lookup: (k) => { const i = index.get(k); return i === undefined ? undefined : entry(i) },
    domainDigest: artifact.domainDigest,
    position: artifact.position,
    shocks: artifact.shocks,
    bucketing: artifact.bucketing,
    userMoves: artifact.userMoves,
  }
}
