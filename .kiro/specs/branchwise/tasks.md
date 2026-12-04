# Branchwise: Tasks

The contract is `engine/types.ts`. Where `design.md` disagrees with it (alpha
beta, transposition table, node budget, median reading, declared rule lines),
`types.ts` and `requirements.md` win. Those sections of `design.md` describe
the abandoned search and are kept only as history.

Order rule: each group depends only on groups above it. Groups 1 to 5 are the
product. Groups 6 to 9 are added on top and nothing in 1 to 5 waits on them.

Layout: implementation in `engine/src/`, importing `../types`. Tests in
`engine/__tests__/`. Interface in `ui/`. Build scripts in `scripts/`.

As built, groups 1 to 3 differ from the file names below in one place:
readings (1.5), the result builder (1.6) and table serialisation (1.7) all
live in `engine/src/solve/solve.ts`, and the state index is
`engine/src/solve/index.ts`. Measured figures and the decisions taken while
building are in `engine-notes.md`.

Spike figures the budgets below are set from (Node 24, desktop, shipped
domain, two debts, declared shocks, horizon 36, cash and balance buckets
10 000): 790 382 states, 6.8 s, 173 MB peak. A browser worker is expected at
two to three times that.

## 1. Engine

- [x] 1.1 Numeric core, `engine/src/numeric.ts`
  - Checked integer add, sub, mul against `Number.MAX_SAFE_INTEGER`; overflow
    throws a solve error, never wraps.
  - Exact rational evaluation (integer numerator and denominator), and one
    rounding function, half away from zero, used only when a value is written
    to an integer field.
  - Basis point decoding of decimals from text, at most four places.
  - Bucket floor and ceil with extra boundaries (`Bucketing.boundaries`).
  - _Requirements: 6.1; architecture: money is an integer._

- [x] 1.2 Backward induction solver, `engine/src/solve/table.ts`
  - `solveTable(game, budget, onProgress)` against the `Game` interface only.
    No import from the loader or the expression language.
  - Forward pass: enumerate reachable states layer by layer by step, keyed by
    `game.key`. Backward pass: from the horizon down, solve each state once.
  - A state is `win` if one user move makes every adversary move reach the
    goal or a `win` state. Store `outcome`, `distance`, `move` per
    `TableEntry`, and `score` from `game.evaluate` for `frontier` states.
  - Ordering as `OutcomeOrder`: smaller win distance, then higher frontier
    score, then later ruin; ties to the earlier move in declaration order.
  - Ruin before effects, goal after accrual, both absorbing.
  - Guard on `budget.maxStates` checked during the pass, not only per layer.
    Exceeding it yields `unresolved`, never a guarantee and never a defeat.
  - Progress callback per layer. No clock read inside the engine.
  - _Requirements: 2.1, 2.2, 2.4, 2.8, 6.3._

- [x] 1.3 Exhaustive minimax reference, `engine/src/solve/minimax.ts`
  - Plain recursive minimax over the same `Game`, no table, no pruning.
    Exported to tests only. It is the oracle for property 1.
  - _Requirements: 10.1._

- [x] 1.4 Table lookups and lines of play, `engine/src/solve/replay.ts`
  - Follow stored moves from the root to build a `Trace`.
  - Guaranteed line: at each step the adversary move that realises the stored
    outcome and distance, ties in declaration order. This is the `defeat`
    trace when the root is not `win`.
  - Replay of a fixed `Strategy` against every allowed adversary line,
    returning the earliest failing step, its adversary move and snapshot.
  - _Requirements: 2.6, 4.1, 4.2, 4.3._

- [x] 1.5 Readings, `engine/src/solve/readings.ts`
  - Three replays of the stored policy, deterministic, no probabilities:
    favourable (no shock), typical (each declared shock with budget fires once
    at `floor(horizon / 2)`, or at its `from_step` if later), guaranteed (the
    table's line).
  - Projections replay on exact values; guaranteed takes its step count from
    the table. Set `kind` from `READING_KIND` and `stepsBound` from
    `READING_STEPS_BOUND`.
  - Fill `verdict` from the domain's `VerdictTemplates`, substituting only
    `{steps}`.
  - _Requirements: 3.1, 3.2, 3.3._

- [x] 1.6 Result builder, `engine/src/result/`
  - Build every `Result` variant with `Assumptions` mandatory on each
    guarantee bearing variant, `Figure.refs` non empty by type.
  - Tight point from `readout.tight_point` along the guaranteed line, with
    the readout's ref first.
  - `canonicalStringify`: sorted keys, integers only, no `undefined`, no
    timings. Byte identical for identical inputs and seed.
  - _Requirements: 2.5, 2.7, 6.1, 6.2, 9.1._

- [x] 1.7 Table serialisation, `engine/src/result/artifact.ts`
  - `serialiseTable` and `loadTable` for `SolvedTableArtifact`, parallel
    arrays, round trip exact. Option to keep only the region reachable under
    the stored moves and every adversary move, which is what the interface
    draws and replays.
  - _Requirements: 8.3, 10.4._

## 2. Loader

- [x] 2.1 Source parser, `engine/src/domain/source.ts`
  - Strict JSON parse that keeps line and column of every key and value.
    Comments and trailing commas rejected with their position.
  - _Requirements: 1.3._

- [x] 2.2 Expression language, `engine/src/lang/`
  - Lexer, parser, checker, evaluator for the grammar in `types.ts` section
    2: path reads, arithmetic, comparisons and logic, booleans as 0 or 1,
    lambdas as aggregate arguments, `PRIMITIVE_FUNCTIONS`, `EFFECT_VERBS`,
    `shock.<id>.active | fired | <param>`.
  - Names resolve to position fields, state fields, move parameters, shock
    reads, or definitions. Anything else is a `DomainIssue` naming the name and
    its line. Definitions may call earlier definitions; a cycle is an error.
  - Each write emits a `Delta` tagged with the `Ref` of the element whose
    effect is running.
  - _Requirements: 1.1, 1.3, 9.1._

- [x] 2.3 Validation and load, `engine/src/domain/load.ts`
  - Required fields per `DomainFile`, no fallback default.
  - Every `rule` field resolves to a `rules` entry; ids unique; `state` paths
    exist; param bounds `min <= default <= max`; every adjustable has `max`.
  - Rule lines computed from each entry's position in the file text.
  - The guaranteed win verdict contains `GUARANTEE_BOUND_PHRASE`; projection
    verdicts contain none of `PROJECTION_FORBIDDEN_WORDS`.
  - SHA-256 digest of the exact text, in pure TypeScript.
  - Collect every issue, then throw one `DomainError`.
  - _Requirements: 1.3, 3.3, 9.1, 9.3._

- [x] 2.4 Position and declared shocks, `engine/src/domain/position.ts`
  - `parsePosition` against `position_schema`: required fields, list bounds,
    integer money, basis point rates, booleans.
  - Declared shocks checked against the file's `max` values.
  - _Requirements: 1.3, 7.1._

- [x] 2.5 Compile to a Game, `engine/src/model/compile.ts`
  - Build `Game` from a loaded domain, a position and declared shocks.
  - User moves: each move with every int param value expanded, in order.
  - Adversary moves: every subset of shocks allowed this step by budget,
    `lasts` and `from_step`, empty set first.
  - Resolve every threshold a move compares a state field against (for
    example a param times a position field) into absolute values and add them
    to that field's `Bucketing.boundaries`. Floor and ceil per `StateFieldSpec`.
  - Explicit evaluation function from `evaluation.terms` with their weights.
  - _Requirements: 1.1, 2.3, 2.4._

- [x] 2.6 Entry point, `engine/src/index.ts`
  - Export the `Engine` methods only. `solve` accepts a prebuilt table and
    otherwise solves one.
  - _Requirements: 1.1, 1.4._

- [x] 2.7 Boundary and loader tests, `engine/__tests__/boundary/`, `engine/__tests__/loader/`
  - Scan every file under `engine/` for `debt`, `loan`, `battery`, `solar`
    and the id and file stem of every file in `domains/`; the term list lives
    outside `engine/` (`config/forbidden-terms.json`).
  - Scan `engine/src/` for `Date`, `Math.random`, `crypto`, `fetch`,
    `performance`, `setTimeout`.
  - One test per loader rejection class, and the shipped file loads clean.
  - _Requirements: 1.2, 1.3, 1.4, 6.3._

## 3. The six properties

Files in `engine/__tests__/properties/`, one per property, named after it.
Shared run count in `engine/__tests__/runs.ts`, never lowered. Generators in
`engine/__tests__/generators/` produce abstract games, whole domain files and
positions.

- [x] 3.1 Generators: abstract `Game` (random branching, depth, terminal
  values, move order), random valid domain files in the vocabulary loaded
  through `loadDomain`, random positions.
- [x] 3.2 `table-equals-minimax.property.test.ts`: every state, same outcome
  and distance as exhaustive minimax, every move ordering. _10.1_
- [x] 3.3 `same-seed-same-tree.property.test.ts`: same inputs and seed give
  a byte identical table and result. _10.2_
- [x] 3.4 `guarantee-never-beats-typical.property.test.ts`: on abstract and
  generated games. Not yet on the shipped domain files (see engine-notes.md,
  audit). Bucketing on a real file is checked by
  `bucketed-never-beats-exact.property.test.ts` (second shipped file only). _10.3_
- [x] 3.5 `stored-move-reaches-stored-outcome.property.test.ts`: every
  region state, replayed against every adversary line. _10.4_
- [x] 3.6 `payments-equal-principal-plus-interest.property.test.ts`: selects
  domains structurally (a list item with a rate field and a money field, and
  an accrual), never by id; fails, not skips, when none matches. _10.5_
- [x] 3.7 `higher-rate-never-lowers-total-paid.property.test.ts`: same
  selection. _10.5_
- [x] 3.8 Point the hook at `npm run test:engine` and confirm a failing
  property prints its name and shrunk counterexample. _10.6_

## 4. Interface: the plan and the two verdicts

- [ ] 4.1 Vite and React app in `ui/`, tokens from `interface.md` as CSS
  variables, IBM Plex bundled through `@fontsource`, markup lifted from
  `ui-reference/`.
- [ ] 4.2 Engine in a module Web Worker. Progress shown while a table is
  built. No position leaves the browser. _8.2_
- [ ] 4.3 Three panel layout, collapse controls, drag handle, phone drawer
  and full screen side panel under 900 px.
- [ ] 4.4 Form filled by hand from `position_schema` and declared shocks,
  confirmed before solve. Works with the model off. _7.1, 7.4, 7.5_
- [ ] 4.5 Guaranteed verdict: "in at most N", the three readings with kind
  derived wording, tight point, bucket sizes and the scope of the proof next
  to it. _2.5, 2.7, 3.1 to 3.3_
- [ ] 4.6 Not guaranteed verdict presented as a result: the defeating line,
  replayable step by step. _2.6, 4.3_
- [ ] 4.7 "The plan" tab and the "Proved region" tab drawn from the table.
- [ ] 4.8 Rule references: each figure reveals its rule id, computed line
  and text from the loaded domain; the full domain file readable. _9.2, 9.3_
- [ ] 4.9 Seed shown and in every export. _6.2_
- [ ] 4.10 The explicit evaluation function shown and editable; an edit
  re-solves. A score never shown as reaching the goal.

## 5. Three precomputed scenarios

- [ ] 5.1 Define the three sample positions and shock sets in
  `ui/src/samples/`.
- [ ] 5.2 `scripts/precompute-samples.ts`: solve each at build time with the
  shipped engine and write the region artefact. Fail the build if the domain
  digest or engine output changes without the artefact being rebuilt.
- [ ] 5.3 Measure artefact size; set a size budget and check it in the
  build.
- [ ] 5.4 One click on a sample answers from the artefact, no computation,
  no network, no model call, no account. _8.3_

## 6. Battery domain

- [ ] 6.1 Write `domains/<battery file>.v1.json` in the same vocabulary, with
  its own rules, readings, evaluation and buckets. No change under `engine/`.
  If the vocabulary cannot express it, stop and report the gap.
- [ ] 6.2 Solve it through the same entry point in the boundary test, and
  add a sample for it. _1.2, 1.4_

## 7. Model proxy

- [ ] 7.1 One `LlmProvider` interface; Groq through the OpenAI compatible
  endpoint, key read from an environment variable on the server only.
- [ ] 7.2 Proxy function and Vite dev middleware at `/api/llm`. No key in
  the bundle.
- [ ] 7.3 Free text to filled form, validated by `parsePosition`, confirmed
  by the user. _7.1_
- [ ] 7.4 Result to sentences; a guard drops any prose holding a numeral
  absent from the result's figures. _7.2, 7.3_
- [ ] 7.5 The model's role stated on screen.

## 8. Offline

- [ ] 8.1 Service worker precaching shell, engine, domain files, fonts and
  sample artefacts; `/api/llm` network only. _8.1_
- [ ] 8.2 Test with the network disconnected: solve, replay, samples.

## 9. Nine strategies tab

- [ ] 9.1 "Nine strategies" tab: each distinct concrete move held as a
  strategy, replayed as a refutation, beside the plan. The count shown is the
  engine's, not a constant. _4.1 to 4.3_
- [-] 9.2 and 9.3 (inverse solver) cut. Requirement 5 is out of scope: it needs
  several full solves per answer, and at 12 to 14 seconds each that is not
  interactive.
