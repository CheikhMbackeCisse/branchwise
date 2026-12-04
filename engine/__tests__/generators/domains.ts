/**
 * Generated domains: small resource games with rules the engine has never
 * seen. Each one has one or two integer resources, two to four moves, zero to
 * two shocks with a budget, a duration and an earliest step, a per step
 * accrual, a goal threshold on one resource, and ruin when any resource falls
 * below zero. Horizon three to six, every magnitude under a thousand.
 *
 * The Game is built directly (types.ts section 6 allows it for generators), so
 * the solver is tested on rule sets that exist only here.
 *
 * Step order, following the Game contract: the adversary's shocks apply, ruin
 * is checked, the move's effect applies, then accrual, then the goal is checked.
 *
 * Deterministic: a case depends only on its spec, and domainFromSeed derives
 * the spec from a seed and nothing else.
 */
import fc from 'fast-check'
import type {
  AdversaryMove,
  Delta,
  ExplainedTransition,
  Game,
  Model,
  NonEmpty,
  PositionSchema,
  PositionValue,
  Ref,
  ScriptedReading,
  Snapshot,
  UserMove,
} from '../../types'

export interface GeneratedShock {
  /** Added to each resource in every step the shock is in force. */
  readonly delta: readonly number[]
  readonly times: number
  readonly lasts: number
  readonly fromStep: number
}

export interface DomainSpec {
  readonly horizon: number
  readonly initial: readonly number[]
  readonly goalResource: number
  readonly target: number
  /** One delta per resource for each move. */
  readonly moves: readonly (readonly number[])[]
  readonly shocks: readonly GeneratedShock[]
  /** Added to each resource at the end of every step. */
  readonly accrual: readonly number[]
  /** Evaluation weight of each resource. */
  readonly weights: readonly number[]
}

const magnitude = (min: number, max: number) => fc.integer({ min, max })

export const domainSpec: fc.Arbitrary<DomainSpec> = fc
  .record({ n: fc.integer({ min: 1, max: 2 }), horizon: fc.integer({ min: 3, max: 6 }) })
  .chain(({ n, horizon }) => {
    const perResource = (min: number, max: number) => fc.array(magnitude(min, max), { minLength: n, maxLength: n })
    return fc.record({
      horizon: fc.constant(horizon),
      initial: perResource(0, 299),
      goalResource: fc.integer({ min: 0, max: n - 1 }),
      target: magnitude(0, 999),
      moves: fc.array(perResource(-300, 300), { minLength: 2, maxLength: 4 }),
      // The count is drawn uniformly so games with shocks, the only source of
      // partial games, are not rare.
      shocks: fc.integer({ min: 0, max: 2 }).chain((k) =>
        fc.array(
          fc.record({
            delta: perResource(-900, 0),
            times: fc.integer({ min: 1, max: 2 }),
            lasts: fc.integer({ min: 1, max: 2 }),
            fromStep: fc.integer({ min: 0, max: horizon - 1 }),
          }),
          { minLength: k, maxLength: k },
        ),
      ),
      accrual: perResource(-50, 50),
      weights: perResource(0, 3),
    })
  })

/** The spec a seed gives. Same seed, same spec. */
export function domainFromSeed(seed: number): DomainSpec {
  return fc.sample(domainSpec, { seed, numRuns: 1 })[0]!
}

export interface DomainState {
  readonly t: number
  readonly r: readonly number[]
  /** Remaining budget of each shock. */
  readonly rem: readonly number[]
  /** Steps each shock stays in force, 0 when it is not. */
  readonly force: readonly number[]
}

const ref = (rule: string): Ref => ({ domain: 'generated', version: 1, rule, line: 1 })

export function buildDomainGame(spec: DomainSpec): Game<DomainState> {
  const n = spec.initial.length
  const users: UserMove[] = spec.moves.map((_, i) => ({ id: `m${i}`, params: {} }))
  const shockId = (j: number) => `s${j}`

  const available = (s: DomainState): number[] => {
    const out: number[] = []
    spec.shocks.forEach((sh, j) => {
      if (s.rem[j]! > 0 && s.force[j] === 0 && s.t >= sh.fromStep) out.push(j)
    })
    return out
  }

  /** Every subset of the available shocks, empty first, in declaration order inside each. */
  const advCache = new Map<string, { moves: AdversaryMove[]; sets: number[][] }>()
  const adversary = (s: DomainState) => {
    const avail = available(s)
    const id = `${s.t}|${avail.join(',')}`
    let c = advCache.get(id)
    if (c === undefined) {
      const sets: number[][] = []
      for (let mask = 0; mask < 1 << avail.length; mask++) sets.push(avail.filter((_, b) => (mask >> b) & 1))
      c = { sets, moves: sets.map((set) => ({ fire: set.map(shockId) })) }
      advCache.set(id, c)
    }
    return c
  }

  const explain = (s: DomainState, u: number, a: number): NonEmpty<ExplainedTransition<DomainState>> => {
    const deltas: Delta[] = []
    const r = [...s.r]
    const write = (i: number, x: number, rule: string) => {
      if (x === 0) return
      deltas.push({ path: `r${i}`, from: r[i]!, to: r[i]! + x, ref: ref(rule) })
      r[i] = r[i]! + x
    }
    const rem = [...s.rem]
    const force = [...s.force]
    for (const j of adversary(s).sets[a]!) {
      rem[j] = rem[j]! - 1
      force[j] = spec.shocks[j]!.lasts
    }
    spec.shocks.forEach((sh, j) => {
      if (force[j]! > 0) for (let i = 0; i < n; i++) write(i, sh.delta[i]!, shockId(j))
    })
    if (r.some((x) => x < 0)) return [{ transition: { kind: 'ruin', next: s }, deltas }]
    for (let i = 0; i < n; i++) write(i, spec.moves[u]![i]!, users[u]!.id)
    for (let i = 0; i < n; i++) write(i, spec.accrual[i]!, 'accrual')
    const next: DomainState = { t: s.t + 1, r, rem, force: force.map((f) => Math.max(0, f - 1)) }
    const kind = r[spec.goalResource]! >= spec.target ? 'goal' : 'continue'
    return [{ transition: { kind, next }, deltas }]
  }

  const typicalStep = (sh: GeneratedShock) => Math.max(Math.floor(spec.horizon / 2), sh.fromStep)

  return {
    initial: { t: 0, r: spec.initial, rem: spec.shocks.map((sh) => sh.times), force: spec.shocks.map(() => 0) },
    horizon: spec.horizon,
    key: (s) => `${s.t};${s.r.join(',')};${s.rem.join(',')};${s.force.join(',')}`,
    decode: (k) => {
      const [t, r, rem, force] = k.split(';')
      const nums = (x: string | undefined) => (x === undefined || x === '' ? [] : x.split(',').map(Number))
      return { t: Number(t), r: nums(r), rem: nums(rem), force: nums(force) }
    },
    step: (s) => s.t,
    isGoal: () => false,
    userMoves: () => users,
    adversaryMoves: (s) => adversary(s).moves,
    next: (s, u, a) => explain(s, u, a).map((e) => e.transition) as unknown as NonEmpty<ExplainedTransition<DomainState>['transition']>,
    explain,
    scripted: (reading: ScriptedReading, s) => {
      if (reading === 'favourable') return 0
      const { sets } = adversary(s)
      const fire = available(s).filter((j) => s.rem[j] === spec.shocks[j]!.times && s.t === typicalStep(spec.shocks[j]!))
      const i = sets.findIndex((set) => set.length === fire.length && set.every((j, k) => j === fire[k]))
      return i
    },
    evaluate: (s) => s.r.reduce((acc, x, i) => acc + spec.weights[i]! * x, 0),
    snapshot: (s): Snapshot => ({
      step: s.t,
      fields: Object.fromEntries(s.r.map((x, i) => [`r${i}`, x])),
      shocks: Object.fromEntries(
        spec.shocks.map((sh, j) => [shockId(j), { remaining: s.rem[j]!, inForce: s.force[j]!, fired: sh.times - s.rem[j]! }]),
      ),
    }),
  }
}

export interface DomainCase {
  readonly spec: DomainSpec
  model(): Model<DomainState>
}

/** Exact values, bucket 1: the bucketed game and the exact game are the same game. */
export function domainModel(spec: DomainSpec): Model<DomainState> {
  const game = buildDomainGame(spec)
  return { game, exact: game, toBucket: (s) => s }
}

export const domainCase: fc.Arbitrary<DomainCase> = domainSpec.map((spec) => ({
  spec,
  model: () => domainModel(spec),
  toString: () => JSON.stringify(spec),
}))

/**
 * Raw positions for a position schema, for domains loaded from domains/.
 * Values stay inside each field's declared min and max. The result is raw
 * input for parsePosition, not a validated Position.
 */
export function positionFor(schema: PositionSchema): fc.Arbitrary<Record<string, unknown>> {
  type Scalar = Exclude<PositionSchema[string], { type: 'list' }>
  const scalar = (f: Scalar): fc.Arbitrary<PositionValue> => {
    switch (f.type) {
      case 'boolean':
        return fc.boolean()
      case 'text':
        return fc.constantFrom('a', 'b', 'c')
      case 'rate':
      case 'fraction': {
        // parsePosition takes decimals, as the form does; basis points stay inside the engine.
        // A rate or fraction's min and max in position_schema are decimals too.
        const bp = (x: number | undefined, fallback: number) => (x === undefined ? fallback : Math.round(x * 10000))
        const lo = bp(f.min, 0)
        const hi = bp(f.max, f.type === 'fraction' ? 10000 : 3000)
        return fc.integer({ min: lo, max: hi }).map((n) => n / 10000)
      }
      default:
        return fc.integer({ min: f.min ?? 0, max: f.max ?? 99_999 })
    }
  }
  const fields: Record<string, fc.Arbitrary<unknown>> = {}
  for (const [name, f] of Object.entries(schema)) {
    if (f.type === 'list') {
      const item: Record<string, fc.Arbitrary<PositionValue>> = {}
      for (const [k, g] of Object.entries(f.item)) item[k] = scalar(g)
      fields[name] = fc.array(fc.record(item), { minLength: f.min, maxLength: f.max })
    } else fields[name] = scalar(f)
  }
  return fc.record(fields)
}

/**
 * Positions drawn over the full declared ranges are almost all hopeless, and a hopeless
 * position is the same answer rounded or not. This draws integer and money fields from
 * the low part of their ranges, so more positions sit near the edge between a guarantee
 * and none, where rounding can matter. It reads only the schema.
 */
export function nearEdgePositions(schema: PositionSchema): fc.Arbitrary<Record<string, unknown>> {
  return fc.tuple(positionFor(schema), fc.constantFrom(0.05, 0.1, 0.2, 0.4)).chain(([base, band]) => {
    const parts: Record<string, fc.Arbitrary<number>> = {}
    for (const [name, f] of Object.entries(schema)) {
      if (f.type !== 'int' && f.type !== 'money') continue
      const lo = f.min ?? 0
      const hi = f.max ?? 99_999
      parts[name] = fc.integer({ min: lo, max: lo + Math.ceil((hi - lo) * band) })
    }
    return fc.record(parts).map((banded) => ({ ...base, ...banded }))
  })
}
