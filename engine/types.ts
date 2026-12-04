/**
 * Branchwise engine contract.
 *
 * Every module under engine/ and every consumer of the engine builds against
 * this file. It holds types and a few constant tables, and no logic.
 *
 * Sections:
 *   1. Scalars and source positions
 *   2. The closed vocabulary
 *   3. Domain file types (the JSON as written)
 *   4. Loaded domain, rules table and load errors
 *   5. Position (a filled form)
 *   6. The Game interface the solver talks to
 *   7. The solved table
 *   8. Readings
 *   9. Results, figures and provenance
 *  10. Entry points
 *
 * This file must never name a domain. The boundary test scans it.
 */

// ---------------------------------------------------------------------------
// 1. Scalars and source positions
// ---------------------------------------------------------------------------

/** An integer in the smallest unit of the quantity. Never a float. */
export type Int = number

/**
 * A rate or fraction in basis points: 0.33 is 3300, 1 is 10000. The loader
 * reads decimals from the file text, never through float arithmetic, and
 * rejects more than four decimal places.
 */
export type BasisPoints = number

/** A 1-based line and column in the domain file text. */
export interface SourcePos {
  readonly line: Int
  readonly column: Int
}

/** An expression string, written in the closed vocabulary of section 2. */
export type Expr = string

/** One effect statement: a call to an effect verb or to an effect definition. */
export type Statement = string

// ---------------------------------------------------------------------------
// 2. The closed vocabulary
//
// The engine knows these names and nothing else. Any other name in an
// expression must be a position field, a state field, a move parameter, a
// shock read (shock.<id>.<param | active | fired>), or an entry of the
// domain file's definitions block. The loader rejects anything else, naming
// the name and its line.
//
// Expression grammar:
//   - number literals, path reads (a.b, list[].field, d.field inside a lambda)
//   - arithmetic: + - * / and unary -
//   - comparisons: == != < <= > >=, and the logical operators and, or, not
//   - a boolean used in arithmetic counts as 0 or 1
//   - lambdas d => expr, only as an argument to an aggregate or as the
//     ordering argument of transfer
//
// A rate or fraction read evaluates to its real value (basis points / 10000).
// Evaluation is exact: every expression has a fixed scale and is computed as
// an integer numerator at that scale. Division is only by a positive integer
// literal, so it cannot divide by zero. Rounding happens once, when a value
// is written to an integer field, half away from zero. Leaving the safe
// integer range is a solve error, never a silent value.
//
// Reads and time. A value definition reads the state as it stood at the
// start of the evaluation it is used in (a step, a goal test, a score).
// A path written directly in a statement, including a statement inside an
// effect definition, reads the current value, after the writes before it.
// The goal is tested on the state after the step.
//
// Text fields are labels. They cannot be read in an expression.
// ---------------------------------------------------------------------------

/**
 * Aggregates and scalar functions.
 *   sum(list, d => x)            total of x over the list
 *   min(a, b) | min(list, d => x)
 *   max(a, b) | max(list, d => x)
 *   argmin(list, d => x)         first item with the smallest x
 *   argmax(list, d => x)         first item with the largest x
 *   every(list, d => p)          true on an empty list
 *   any(list, d => p)            false on an empty list
 */
export const PRIMITIVE_FUNCTIONS = ['sum', 'min', 'max', 'argmin', 'argmax', 'every', 'any'] as const
export type PrimitiveFunction = (typeof PRIMITIVE_FUNCTIONS)[number]

/**
 * Effect verbs. A path containing [] applies the statement to every item of
 * that list, and every [] read in the same statement refers to the same item.
 *   set(path, x)                 path := x
 *   add(path, x)                 path := path + x
 *   transfer(x, from, to, by)    moves x out of `from` into the items of the
 *                                list field `to`, highest `by` first, ties in
 *                                list order. Each item absorbs at most its
 *                                current value, which falls toward zero.
 *                                Whatever no item absorbs stays in `from`.
 *                                `from` is not capped at zero during a
 *                                statement list; only the state at the end of
 *                                the step is checked.
 */
export const EFFECT_VERBS = ['set', 'add', 'transfer'] as const
export type EffectVerb = (typeof EFFECT_VERBS)[number]

/** Names the engine itself provides for reads. */
export const RESERVED_READS = ['shock'] as const

// ---------------------------------------------------------------------------
// 3. Domain file types: the JSON exactly as written in domains/*.json
// ---------------------------------------------------------------------------

export type FieldType = 'money' | 'int' | 'rate' | 'fraction' | 'boolean' | 'text' | 'list'

export interface ScalarFieldSpec {
  readonly type: Exclude<FieldType, 'list'>
  readonly label: string
  readonly required?: boolean
  readonly default?: number | boolean | string
  readonly min?: number
  readonly max?: number
}

export interface ListFieldSpec {
  readonly type: 'list'
  readonly label: string
  readonly min: Int
  readonly max: Int
  readonly item: Readonly<Record<string, ScalarFieldSpec>>
}

export type FieldSpec = ScalarFieldSpec | ListFieldSpec

export type PositionSchema = Readonly<Record<string, FieldSpec>>

/**
 * Turn order inside one step. move_then_shock: the user commits a move, then
 * the adversary picks which shocks fire, then the step resolves. The move is
 * a rule, so it is evaluated against the shocked values.
 */
export type StepOrder = 'move_then_shock'

export interface StepSpec {
  readonly unit: string
  readonly horizon: Int
  readonly order: StepOrder
}

/**
 * One dimension of the state key. bucket 1 means exact. round is the
 * conservative direction: the side on which the user is worse off. A state
 * proved winning is winning for every real value inside its bucket.
 */
export interface StateFieldSpec {
  readonly path: string
  readonly bucket: Int
  readonly round: 'down' | 'up'
}

interface DefinitionBase {
  readonly id: string
  readonly rule: string
  /** Parameter names. A parameter may be a list item, a number, or a lambda. */
  readonly params?: readonly string[]
}
export interface ValueDefinition extends DefinitionBase {
  readonly value: Expr
}
export interface EffectDefinition extends DefinitionBase {
  readonly effect: readonly Statement[]
}
export type Definition = ValueDefinition | EffectDefinition

export interface ConditionSpec {
  readonly id: string
  readonly label: string
  readonly rule: string
  readonly when: Expr
}

export interface ParamSpec {
  readonly type: 'money' | 'int' | 'rate' | 'fraction'
  readonly default?: number
  readonly min?: number
  readonly max?: number
}

export interface MoveSpec {
  readonly id: string
  readonly label: string
  readonly rule: string
  /** Each integer value of each int param becomes one concrete move. */
  readonly params?: Readonly<Record<string, ParamSpec>>
  readonly effect: readonly Statement[]
}

export interface BoundedInt {
  readonly default: Int
  readonly max?: Int
}

/**
 * A shock has no effect statements. Definitions read its state through
 * shock.<id>.active (1 in a step where it is in force, else 0),
 * shock.<id>.fired (how many times it has fired so far) and
 * shock.<id>.<param>. A shock cannot fire again while it is in force.
 */
export interface ShockSpec {
  readonly id: string
  readonly label: string
  readonly rule: string
  /** Budget: how many times it may fire over the horizon. */
  readonly times: BoundedInt
  /** Steps it stays in force once fired, the firing step included. */
  readonly lasts: BoundedInt
  /** Earliest step (0-based) at which it may fire. */
  readonly from_step: BoundedInt
  readonly params: Readonly<Record<string, ParamSpec>>
}

export interface AdversarySpec {
  readonly label: string
  readonly declared_by_user: boolean
  readonly shocks: readonly ShockSpec[]
}

export interface AccrualSpec {
  readonly rule: string
  readonly effect: readonly Statement[]
}

export interface EvaluationTerm {
  readonly id: string
  readonly label: string
  readonly value: Expr
  /** Integer weight. The user may edit it. */
  readonly weight: Int
}

/**
 * The explicit evaluation function. It scores states the table leaves
 * unresolved at the horizon. Higher is better for the user. It ranks such
 * states and never makes a state winning.
 */
export interface EvaluationSpec {
  readonly rule: string
  readonly label: string
  readonly terms: readonly EvaluationTerm[]
}

/**
 * Verdict sentences, one per outcome. {steps} is replaced by the figure's
 * value and nothing else is substituted. The guaranteed reading's win
 * sentence must say "at most": the table is solved on conservatively rounded
 * values, so its step count is an upper bound (see Reading.stepsBound).
 */
export interface VerdictTemplates {
  readonly win: string
  readonly ruin: string
  readonly frontier: string
}

export interface ReadingSpec {
  readonly label: string
  readonly rule: string
  readonly verdict: VerdictTemplates
}

export interface AdjustableSpec {
  /** A scalar position field, or the engine-known name horizon (step.horizon). */
  readonly id: string
  readonly label: string
  readonly rule: string
  readonly direction: 'up' | 'down'
  readonly granularity: Int
  /** Largest total change searched, in the field's own unit. */
  readonly max: Int
}

export interface ReadoutSpec {
  readonly metric: { readonly of: 'steps_to_goal'; readonly label: string; readonly rule: string }
  readonly tight_point: {
    readonly of: string
    readonly take: 'min' | 'max'
    readonly label: string
    readonly rule: string
  }
}

/** A rule as written. Its line is computed by the loader, never declared. */
export interface RuleEntry {
  readonly id: string
  readonly text: string
}

export interface DomainFile {
  readonly id: string
  readonly version: Int
  readonly title: string
  readonly question: string
  readonly step: StepSpec
  readonly position_schema: PositionSchema
  readonly state: readonly StateFieldSpec[]
  readonly definitions: readonly Definition[]
  readonly goal: ConditionSpec
  readonly ruin: ConditionSpec
  readonly moves: readonly MoveSpec[]
  readonly adversary: AdversarySpec
  /** Statements run at the end of every step, after the move. Optional. */
  readonly accrual?: AccrualSpec
  readonly evaluation: EvaluationSpec
  readonly readings: Readonly<Record<ReadingName, ReadingSpec>>
  readonly adjustable: readonly AdjustableSpec[]
  readonly readout: ReadoutSpec
  readonly rules: readonly RuleEntry[]
}

// ---------------------------------------------------------------------------
// 4. Loaded domain, rules table and load errors
// ---------------------------------------------------------------------------

/** Provenance of a figure: which rule produced it, and where it is written. */
export interface Ref {
  readonly domain: string
  readonly version: Int
  readonly rule: string
  /** The line of the rule's entry in the domain file, computed by the loader. */
  readonly line: Int
}

export interface LoadedRule {
  readonly id: string
  readonly text: string
  readonly line: Int
}

export interface LoadedDomain {
  readonly file: DomainFile
  /** The text the file was loaded from, for display in full. */
  readonly text: string
  /** SHA-256 of the exact file text, lowercase hex. */
  readonly digest: string
  /** In file order. */
  readonly rules: readonly LoadedRule[]
  readonly ruleById: Readonly<Record<string, LoadedRule>>
  /** Ref for every element that carries a rule field, keyed by element path, e.g. "moves.<id>". */
  readonly refs: Readonly<Record<string, Ref>>
  /** Line of each expression string, keyed by JSON path, for compile errors. */
  readonly lines: Readonly<Record<string, Int>>
}

export interface DomainIssue {
  /** JSON path of the offending field, e.g. "moves[2].rule". */
  readonly path: string
  readonly pos: SourcePos
  readonly message: string
}

/** Thrown by loadDomain and parsePosition. Lists every issue found, not only the first. */
export interface DomainErrorShape {
  readonly name: 'DomainError'
  readonly issues: readonly DomainIssue[]
}

// ---------------------------------------------------------------------------
// 5. Position
// ---------------------------------------------------------------------------

export type PositionValue = Int | boolean | string
export type PositionItem = Readonly<Record<string, PositionValue>>

/** A filled form, validated against position_schema. Money is Int, rates are BasisPoints. */
export type Position = Readonly<Record<string, PositionValue | readonly PositionItem[]>>

/** The shock limits the user declared, per shock id. Never above the file's max. */
export interface DeclaredShock {
  readonly id: string
  readonly times: Int
  readonly lasts: Int
  readonly from_step: Int
  readonly params: Readonly<Record<string, Int>>
}

// ---------------------------------------------------------------------------
// 6. The Game interface the solver talks to
//
// The solver (backward induction) and its reference (plain exhaustive
// minimax, tests only) know this interface and nothing else. They never
// import the loader or the expression language. model/compile builds a Game
// from a LoadedDomain, a Position and the declared shocks. Test generators
// build Games directly.
// ---------------------------------------------------------------------------

/** Canonical string form of a state. Equal keys mean equal states. */
export type StateKey = string

/** A concrete user move: a move id with every parameter fixed. */
export interface UserMove {
  readonly id: string
  readonly params: Readonly<Record<string, Int>>
}

/** The adversary's choice for one step: the shocks that fire, in declaration order. Empty means none. */
export interface AdversaryMove {
  readonly fire: readonly string[]
}

/** One recorded change to a state field, tagged with the rule in force. */
export interface Delta {
  readonly path: string
  readonly from: Int
  readonly to: Int
  readonly ref: Ref
}

/**
 * The result of one step. goal and ruin are absorbing. For ruin, next is the
 * state the step started from. For goal, next is the state after the step,
 * before bucketing.
 */
export type Transition<S> =
  | { readonly kind: 'continue'; readonly next: S }
  | { readonly kind: 'goal'; readonly next: S }
  | { readonly kind: 'ruin'; readonly next: S }

export interface ExplainedTransition<S> {
  readonly transition: Transition<S>
  readonly deltas: readonly Delta[]
}

export type ScriptedReading = 'favourable' | 'typical'

/**
 * A finite two-player game with a fixed horizon. One step is: the user
 * commits a move, the adversary answers, the step resolves.
 *
 * Moves are addressed by index into userMoves(s) and adversaryMoves(s), so
 * the hot loop of the solver allocates nothing for them.
 *
 * Requirements on an implementation:
 *   - Pure and deterministic. Move lists come back in declaration order on
 *     every call.
 *   - next returns one transition or more. More than one means the rules
 *     leave a choice open (a tie in an ordering that rounding may have
 *     created); the adversary picks among them.
 *   - key(s) holds every bucketed state field, the step, and the remaining
 *     budget and in-force count of every shock. decode(key(s)) is equal to s.
 *   - Bucketing is conservative: next rounds each field in the direction its
 *     StateFieldSpec declares, and every threshold a decision compares a
 *     state field against is a bucket boundary.
 *   - Ruin is checked after the adversary's shocks and before the move's
 *     effects. The goal is checked after accrual. A continue transition
 *     never leads to a state at the goal; the solver relies on it.
 */
export interface Game<S> {
  readonly initial: S
  readonly horizon: Int
  /**
   * Optional. When set, every state is an array of exactly this many safe
   * integers, step first, and two states are equal exactly when their
   * numbers are. The solver then keeps states in typed arrays instead of a
   * map of strings: same table, less memory, no string per state.
   */
  readonly width?: Int
  key(s: S): StateKey
  decode(key: StateKey): S
  step(s: S): Int
  isGoal(s: S): boolean
  userMoves(s: S): readonly UserMove[]
  adversaryMoves(s: S): readonly AdversaryMove[]
  next(s: S, u: Int, a: Int): NonEmpty<Transition<S>>
  /** Same transitions as next, in the same order, with the deltas that made them. */
  explain(s: S, u: Int, a: Int): NonEmpty<ExplainedTransition<S>>
  /** The adversary index a scripted reading plays at s. */
  scripted(reading: ScriptedReading, s: S): Int
  /** Scores a non-terminal state with the explicit evaluation function. Higher is better for the user. */
  evaluate(s: S): Int
  /** The field values of a state, for display and for the tight point. */
  snapshot(s: S): Snapshot
}

export interface Snapshot {
  readonly step: Int
  readonly fields: Readonly<Record<string, Int>>
  readonly shocks: Readonly<Record<string, { readonly remaining: Int; readonly inForce: Int; readonly fired: Int }>>
}

/** The bucket of every state field, as used for this solve. Shown next to the result. */
export interface Bucketing {
  readonly path: string
  readonly bucket: Int
  readonly round: 'down' | 'up'
  /** Extra boundaries added at compile time: every threshold a decision compares this field against. */
  readonly boundaries: readonly Int[]
}

/**
 * A domain compiled against one position and one set of declared shocks.
 * game is the bucketed game the table is solved on. exact plays the same
 * rules on exact values, with ties in list order; the projections are
 * replayed on it. toBucket maps an exact state to the table state whose
 * bucket holds it. Both games share the same move lists and indices.
 */
export interface Model<S> {
  readonly game: Game<S>
  readonly exact: Game<S>
  toBucket(s: S): S
}

// ---------------------------------------------------------------------------
// 7. The solved table
//
// Built once per (domain digest, position, declared shocks, bucketing) by
// backward induction from the two absorbing sets, goal and ruin. Each state
// is solved once, after every successor it depends on. A state is winning if
// there is one user move such that every adversary move leads to the goal or
// to a state already winning. Every later question is a lookup. This table is
// the proved region the interface draws.
// ---------------------------------------------------------------------------

/**
 *   win       the user can force the goal; distance = steps to the goal
 *   ruin      the adversary can force ruin; distance = steps to ruin
 *   frontier  neither can be forced before the horizon; distance = steps to
 *             the horizon, score = the evaluation function under best play
 */
export type Outcome = 'win' | 'ruin' | 'frontier'

export interface TableEntry {
  readonly key: StateKey
  readonly step: Int
  readonly outcome: Outcome
  readonly distance: Int
  /** Index into userMoves. For win, the move that forces the goal. -1 for a state already at the goal or at the horizon. */
  readonly move: Int
  /** Present only when outcome is frontier. */
  readonly score?: Int
}

/**
 * Order used by the solver, best for the user first: win with a smaller
 * distance, then frontier with a higher score, then ruin with a larger
 * distance. Ties go to the earlier move in declaration order.
 */
export type OutcomeOrder = (a: TableEntry, b: TableEntry) => -1 | 0 | 1

/**
 * The table of a solved game. The solver may skip a state that cannot change
 * any stored value; every state it holds is solved exactly. Every successor
 * of a stored move is in the table, except states at the horizon: those are
 * leaves, scored by the evaluation function where they are reached.
 */
export interface GameTable {
  readonly rootKey: StateKey
  readonly horizon: Int
  readonly size: Int
  /** Entries in the order they were solved. */
  entry(index: Int): TableEntry
  lookup(key: StateKey): TableEntry | undefined
}

export interface SolvedTable extends GameTable {
  readonly domainDigest: string
  readonly position: Position
  readonly shocks: readonly DeclaredShock[]
  readonly bucketing: readonly Bucketing[]
  /** Every concrete user move, in declaration order. TableEntry.move indexes this. */
  readonly userMoves: readonly UserMove[]
}

/**
 * A solved table serialised for shipping. The three sample scenarios are
 * solved at build time and shipped in this form, so a visitor who clicks a
 * sample gets an answer with no computation and no network.
 */
export interface SolvedTableArtifact {
  readonly format: 1
  readonly domainDigest: string
  readonly position: Position
  readonly shocks: readonly DeclaredShock[]
  readonly bucketing: readonly Bucketing[]
  readonly horizon: Int
  readonly userMoves: readonly UserMove[]
  readonly rootKey: StateKey
  /** True when only the region reachable under the stored moves is kept. */
  readonly regionOnly: boolean
  /** Parallel arrays. */
  readonly keys: readonly StateKey[]
  readonly steps: readonly Int[]
  readonly outcomes: readonly Outcome[]
  readonly distances: readonly Int[]
  readonly moves: readonly Int[]
  /** null where outcome is not frontier. */
  readonly scores: readonly (Int | null)[]
}

// ---------------------------------------------------------------------------
// 8. Readings
//
// All three are deterministic replays of the same strategy (the stored move
// of the table at each state reached). No probabilities anywhere.
//   favourable  no shock fires
//   typical     each declared shock with a budget fires once, at step
//               floor(horizon / 2), or at its from_step if that is later
//   guaranteed  the adversary picks the worst timing: the line the table
//               proves
// Only guaranteed is a guarantee. The other two are projections, and the
// interface derives its wording from kind, never from the name.
//
// Step counts. The projections are replays on exact values, so their count
// is exact. The guaranteed count comes from the table, which floors and
// ceils each field to its bucket, so it is an upper bound: the copy reads
// "in at most N <unit>, guaranteed", never "in N <unit>". A coarse bucket
// stays correct and is only less flattering.
// ---------------------------------------------------------------------------

export const READING_NAMES = ['favourable', 'typical', 'guaranteed'] as const
export type ReadingName = (typeof READING_NAMES)[number]

export type ReadingKind = 'guarantee' | 'projection'

export const READING_KIND: Readonly<Record<ReadingName, ReadingKind>> = {
  favourable: 'projection',
  typical: 'projection',
  guaranteed: 'guarantee',
}

export type StepsBound = 'at_most' | 'exact'

export const READING_STEPS_BOUND: Readonly<Record<ReadingName, StepsBound>> = {
  favourable: 'exact',
  typical: 'exact',
  guaranteed: 'at_most',
}

/** The guaranteed win sentence must contain this phrase. The loader checks it. */
export const GUARANTEE_BOUND_PHRASE = 'at most'

/** Words that must never appear in the copy of a projection. */
export const PROJECTION_FORBIDDEN_WORDS = ['proved', 'guaranteed', 'certain'] as const

// ---------------------------------------------------------------------------
// 9. Results, figures and provenance
// ---------------------------------------------------------------------------

export type Unit = 'money' | 'steps' | 'rate' | 'count' | 'score'

/** A non-empty list. A figure with no ref is a type error. */
export type NonEmpty<T> = readonly [T, ...T[]]

/**
 * Every number the engine returns is a Figure. refs[0] is the rule that made
 * the figure; further refs are the rules behind the deltas that fed it. The
 * interface shows refs[0].rule and refs[0].line and looks the text up in
 * LoadedDomain.ruleById, never in the model.
 */
export interface Figure {
  readonly value: Int
  readonly unit: Unit
  readonly refs: NonEmpty<Ref>
  /** The step the figure belongs to, when it belongs to one. */
  readonly at?: Int
}

export interface TraceStep {
  readonly step: Int
  readonly userMove: UserMove
  readonly adversaryMove: AdversaryMove
  readonly deltas: readonly Delta[]
  readonly after: Snapshot
}

/** A replayable line of play, step by step. */
export interface Trace {
  readonly steps: readonly TraceStep[]
  readonly end: Outcome
}

export interface Reading {
  readonly name: ReadingName
  readonly kind: ReadingKind
  readonly label: string
  readonly ref: Ref
  readonly outcome: Outcome
  /** Steps to the outcome. */
  readonly steps: Figure
  /** at_most for guaranteed (READING_STEPS_BOUND), exact for the projections. */
  readonly stepsBound: StepsBound
  /** The domain's verdict sentence for this outcome, with {steps} filled. */
  readonly verdict: string
  readonly tightest: Figure
  /** Present when outcome is frontier. */
  readonly score?: Figure
  readonly trace: Trace
}

/**
 * What a guarantee was proved against. It travels with every guarantee
 * bearing result and cannot be built separately.
 */
export interface Assumptions {
  readonly domain: string
  readonly version: Int
  readonly domainDigest: string
  readonly position: Position
  readonly shocks: readonly DeclaredShock[]
  readonly horizon: Int
  readonly bucketing: readonly Bucketing[]
  readonly userMoves: readonly UserMove[]
  /** Fixed sentence: the proof holds for this model and these limits only. */
  readonly scope: string
}

export interface Plan {
  /** The first move, and the table that holds the move for every later state. */
  readonly firstMove: UserMove
  readonly tableRootKey: StateKey
}

/** A user-proposed strategy: one move for every step, or one move held throughout. */
export type Strategy =
  | { readonly kind: 'hold'; readonly move: UserMove }
  | { readonly kind: 'sequence'; readonly moves: readonly UserMove[] }

interface ResultBase {
  readonly seed: Int
  readonly assumptions: Assumptions
}

export type Result =
  | (ResultBase & {
      readonly kind: 'guaranteed'
      readonly plan: Plan
      /** An upper bound: the goal is reached in at most this many steps. */
      readonly steps: Figure
      readonly stepsBound: 'at_most'
      readonly tightest: Figure
      readonly readings: Readonly<Record<ReadingName, Reading>>
    })
  | (ResultBase & {
      readonly kind: 'not_guaranteed'
      readonly best: Plan
      /** One concrete adversary line that defeats the best plan. */
      readonly defeat: Trace
      readonly readings: Readonly<Record<ReadingName, Reading>>
    })
  | (ResultBase & {
      readonly kind: 'refuted'
      /** First step at which the proposed strategy fails against some allowed line. */
      readonly failsAt: Figure
      readonly adversaryMove: AdversaryMove
      readonly state: Snapshot
      readonly trace: Trace
    })
  | (ResultBase & {
      readonly kind: 'unresolved'
      /**
       * The table would exceed the state cap. Never a guarantee, never a
       * defeat. This is an engine count, not a domain figure, so it carries
       * no rule.
       */
      readonly states: Int
    })
  | { readonly kind: 'error'; readonly seed: Int; readonly message: string }

// ---------------------------------------------------------------------------
// 10. Entry points
// ---------------------------------------------------------------------------

export interface Budget {
  /** Largest number of distinct states the table may hold. */
  readonly maxStates: Int
}

/** The default cap. Set from the spike: the shipped file at buckets of 10 000 needs about 800 000. */
export const DEFAULT_MAX_STATES = 3_000_000

export interface SolveRequest {
  readonly domain: LoadedDomain
  readonly position: Position
  readonly shocks: readonly DeclaredShock[]
  readonly seed: Int
  readonly mode: 'guarantee' | 'replay'
  /** replay only. */
  readonly strategy?: Strategy
  readonly budget?: Budget
  /** Overrides step.horizon. */
  readonly horizon?: Int
  /** A prebuilt table for this exact request, e.g. a shipped sample. */
  readonly table?: SolvedTable
  /** Called while a table is built. Never part of the result. */
  readonly onProgress?: (p: Progress) => void
}

/** Progress reported while a table is being built. Never part of a Result. */
export interface Progress {
  readonly step: Int
  readonly states: Int
}

export interface CompileOptions {
  /** Overrides step.horizon. */
  readonly horizon?: Int
}

export interface SolveOptions {
  readonly seed?: Int
  readonly budget?: Budget
  readonly onProgress?: (p: Progress) => void
}

export interface Engine {
  loadDomain(text: string, fileLabel: string): LoadedDomain
  parsePosition(domain: LoadedDomain, raw: unknown): Position
  /** The shock limits as the file declares them by default. */
  defaultShocks(domain: LoadedDomain): DeclaredShock[]
  /** Checks declared shocks against the file's limits. Throws DomainError. */
  parseShocks(domain: LoadedDomain, raw: unknown): DeclaredShock[]
  compile(domain: LoadedDomain, position: Position, shocks: readonly DeclaredShock[], options?: CompileOptions): Model<unknown>
  solveTable(domain: LoadedDomain, position: Position, shocks: readonly DeclaredShock[], options?: SolveOptions & CompileOptions): SolvedTable
  solve(req: SolveRequest): Result
  serialiseTable(table: SolvedTable, options?: { readonly regionOnly?: boolean }): SolvedTableArtifact
  loadTable(artifact: SolvedTableArtifact): SolvedTable
}
