# Branchwise: Design

Status: draft for review. No `tasks.md`, no application code, and no edit to any
existing file has been produced. Section 0 lists what in the inputs blocks or
bends the design and needs a decision from you.

## 0. Inputs read, and what needs a decision

Read in full: `requirements.md`, `steering-architecture.md`,
`.kiro/steering/interface.md`, `.kiro/steering/testing.md`,
`debt-and-solvency.v1.json`, the three `ui-reference/*.html` files (desktop in
full), `README.md`, `.env.example`, the hook.

Placement. `requirements.md`, `steering-architecture.md` and
`debt-and-solvency.v1.json` sit at the repo root. The steering and hook files
expect `.kiro/specs/branchwise/requirements.md`, `.kiro/steering/architecture.md`
and `domains/debt-and-solvency.v1.json`. This design uses the expected paths.
The files need moving before any task runs. I have not moved them.

The domain file is the contract, and read closely it is not yet executable by a
domain blind engine. Each row is a gap and the amendment this design assumes.
Every amendment is additive, and none is applied.

| # | Gap in the file | Why it blocks | Assumed amendment |
| --- | --- | --- | --- |
| G1 | Effects call `pay_minimums()`, `pay_extra()`, and read `surplus`, `income_this_step`, `charges_this_step`. None is defined. `accrual` is a prose-prefixed string ("each step: ..."). | The engine cannot implement these without encoding the domain, which architecture.md forbids. | A `definitions` block that defines each of them in the expression language of section 2.3. `accrual` becomes `{ "rule": "...", "effect": "..." }` with no prose prefix. Only generic builtins stay in the engine. |
| G2 | Moves, shocks, goal, ruin and accrual carry ids but no link to the four entries in `rules`. | architecture.md and requirement 9 require every figure to carry a rule id and line. Without a link the engine has nothing to carry. | A required `rule` field on goal, ruin, every move, every shock and accrual, naming an entry of `rules`. The loader rejects a missing or unknown link (requirement 1.3). |
| G3 | `rate_rise` writes `debts[variable].rate`. No field marks a debt as variable. | The target set is undefined. | A `variable` boolean on the debt item in `position_schema`. |
| G4 | `adjustable` entries have direction and granularity but no bound. | Requirement 5.4 says "within the declared bounds". | A required `max` on each `adjustable` entry, in the resource's own unit. |
| G5 | "Median" and "favourable" readings are named in requirement 3, defined nowhere. | Cannot be built or tested. | Defined in 3.8. This is a decision for you. |
| G6 | `rules[].line` is 14 to 17. The physical lines in the file are 115 to 118. | Which number is "the line"? | The declared `line` is the line. The reference screen shows "line 14" as the tooltip, so the declared value is what the user sees. Physical lines are used only in loader errors (requirement 1.3). |
| G7 | testing.md says "six properties from requirement 10". Requirement 10 lists five properties and a sixth criterion that is the run-on-save rule. | I will not invent a sixth. | Criterion 5 holds two properties (conservation of payments, monotone rate). Counting them separately gives six. Confirm. |
| G8 | `rate_rise.at_step` is ambiguous: exact step or earliest step. | Changes the adversary's move set. | Earliest step. The shock may fire once, at any step at or after `at_step`. This is the stronger adversary, so the guarantee stays sound. |
| G9 | The second shipped domain (solar battery) does not exist yet. | Requirement 1.4 says both are solved through one entry point. | Genericity is proved by generated domains (4.3) until it exists. Its file is authored later, with no change under `engine/`. |

Two further readings are decisions, not gaps. `rules[].text` is display only and
is never executed. `ruin.when` is the executable condition, even where the
prose of `default_if` words it slightly differently.

## 1. Stack

| Concern | Choice | Reason |
| --- | --- | --- |
| Language | TypeScript, `strict`, ES2022 | One language for engine, worker and interface. Integer arithmetic on `number` is exact up to 2^53, and the engine checks for overflow. |
| Build | Vite | Static output, workers and `?raw` imports with no server. |
| Interface | React with plain CSS. Tokens from `interface.md` become CSS variables in `ui/src/styles/tokens.css`. | No component library, as `interface.md` requires. The markup and inline values of `ui-reference/` are lifted into components and CSS. |
| Engine runtime | A module Web Worker in the browser. The same code runs in Node under test. | No server call to solve (requirement 8.2). The worker keeps the interface responsive during a long search. |
| Offline | `vite-plugin-pwa` (Workbox `generateSW`, precache). Domain files are bundled with `import.meta.glob('/domains/*.json', { query: '?raw' })`. | After first load, the shell, the engine, the domain files and the fonts are served from the precache. |
| Fonts | `@fontsource/ibm-plex-sans` (400, 500, 600, 700) and `@fontsource/ibm-plex-mono` (500, 600), bundled and precached. | The reference loads fonts from the Google Fonts CDN, which fails offline. Same families and weights, so the look is unchanged. |
| Tests | Vitest and fast-check | Property tests with shrinking, deterministic replay of a failure by seed and path. |
| Package manager | npm, lockfile committed | Node 24 and npm 11 are installed locally. `engines.node` is `>=20`. Versions are those current at install, pinned by the lockfile. |
| Hosting | Cloudflare Pages, static assets and one Pages Function for the model proxy. | Free tier, no account for visitors. I cannot verify the free tier holds until 29 January 2027. A GitHub Pages mirror with the model switched off is the fallback, and solving works on it. |

The language model. `README.md` and `.env.example` put the API key in an env
variable. A browser bundle cannot hold it. The key lives only in the Pages
Function (`functions/api/llm.ts`) and in a Vite dev middleware that reads
`.env`. No variable holding the key may carry the `VITE_` prefix. The browser
calls `/api/llm`. This is the only network path, it is used only at the two ends
of architecture.md (free text to form, result to sentences), and the service
worker marks it network only. A click on a sample scenario never touches it
(requirement 8.3). If the proxy is unreachable or has no key, the form is filled
by hand and the engine output is identical (requirement 7.4, 7.5).

A deterministic guard enforces requirement 7.2. Before any generated prose is
shown, every numeral in it must appear in the figure set of the engine result.
If one does not, the prose is dropped and the figures are shown alone.

Repository layout:

```
engine/
  src/        pure engine, no DOM, no Node API, no domain name
  __tests__/  properties/  boundary/  loader/  generators/
domains/      *.json domain files, and the format reference in README.md
config/       forbidden-terms.json  (read by the boundary test, see 4.2)
ui/           React app, worker entry, LLM adapter, copy
functions/    the model proxy
```

## 2. Engine: module boundaries, domain loading, validation

The engine takes text and plain data and returns plain data. It reads no file,
no clock, no random source, no network. Its only entry points are `loadDomain`,
`parsePosition` and `solve`.

### 2.1 Modules (all under `engine/src/`)

| Module | Role | Depends on |
| --- | --- | --- |
| `domain/source` | Parses JSON text into a tree that keeps the physical line and column of every key and value. | none |
| `domain/schema` | Types of the loaded domain. | none |
| `domain/validate` | Structural, type, reference and bound checks. Collects every error. | `source`, `lang` |
| `domain/load` | `loadDomain(text, name)` returns a `LoadedDomain` or throws `DomainError`. | the three above |
| `domain/position` | `parsePosition(domain, raw)` validates a filled form against `position_schema`. | `schema` |
| `numeric` | Fixed point (basis points), checked integer arithmetic, rounding rule. | none |
| `lang/` | Lexer, parser, type checker and evaluator for the expression language (2.3). Every assignment records a `Delta` tagged with the rule in force. | `numeric` |
| `model/compile` | Turns `LoadedDomain` and a `Position` into a `Game` (3.1). | `lang`, `domain` |
| `search/` | `game.ts` (the abstract `Game` interface), `minimax.ts` (reference), `alphabeta.ts`, `table.ts`, `order.ts`, `rng.ts`. Knows only `Game`. | `numeric` |
| `solve/` | `guarantee`, `replay`, `readings`, `inverse`, `region`. | `search`, `model` |
| `result/` | Result types, `Ref`, canonical serialisation, domain digest. | `numeric` |
| `index.ts` | Public exports. | all |

`search/` never imports `domain/` or `lang/`. That is what lets property 1 run
on generated abstract trees (4.1). `ui/` and the worker import only `index.ts`.

### 2.2 Loading and validation

`loadDomain(text, name)`:

1. Parse with a strict JSON parser that keeps source positions (`jsonc-parser`
   `parseTree`, comments and trailing commas rejected). A syntax error is a
   `DomainError` with line and column.
2. Walk the tree against a table of required and optional fields per section.
   A missing required field is rejected naming the field path and the physical
   line of its parent, and no default is applied (requirement 1.3). A default in
   the file (`"default": 0`) is data, not a loader default.
3. Check types: `money` and `int` are JSON integers, `rate` and `fraction` are
   decimals with at most four places, converted exactly by reading the number
   as text, never by float arithmetic. `0.33` becomes `3300` basis points.
4. Parse every expression string and type check it against the names in scope
   (position fields, state, params, definitions, builtins). An unknown name, a
   type mismatch or a division by a non literal is an error at the string's line.
5. Check references: every `rule` link resolves to an entry of `rules`, rule ids
   are unique, move and shock ids are unique, `state` paths exist in
   `position_schema`, param bounds satisfy `min <= default <= max`.
6. Return `LoadedDomain`, which holds the compiled expressions, the rules table
   keyed by id (`{ id, line, text }`), and a SHA-256 digest of the exact input
   text, computed in pure TypeScript. The digest ties a result to one file.

`DomainError` holds a list of `{ path, line, column, message }`. All errors are
reported at once. Nothing is silently skipped, and a domain that fails to load
cannot be solved.

`parsePosition` applies the same rule to a user form: required fields, list
`min` and `max`, integer money, rate as basis points. This is also the target
the model's form output is validated against (requirement 7.1). The user
confirms the parsed form before `solve` is ever called.

### 2.3 Expression language

Small, total and integer only, so a domain cannot loop forever or touch floats.

- Values: `int`, `money`, `rate` and `fraction` (basis points), `bool`, `text`,
  and lists of records.
- Operators: `+ - * /`, comparisons, `and or not`, `+= -= *=` as statements,
  `if ... else` statements, `;` sequencing.
- Builtins, all domain neutral: `sum`, `every`, `some`, `min`, `max`, `abs`,
  `round`, `clamp`, `argmax`, `argmin`, `count`, and list iteration inside
  `definitions`.
- Rounding: one rule, half away from zero, applied wherever a product leaves
  fixed point. `round(balance * rate / 12)` is
  `floorDiv(balance * bp * 2 + D, 2 * D)` with `D = 120000`, for non negative
  operands.
- Every intermediate result is checked against `Number.MAX_SAFE_INTEGER`. An
  overflow ends the solve with an `error` result. It never wraps and never
  becomes a float.
- Each statement that changes a state variable emits
  `Delta { step, path, from, to, ref }`. `ref` is the rule linked to the element
  being evaluated (G2). The engine needs no knowledge of what the variable means.

## 3. The search

### 3.1 The game

`model/compile` produces a `Game<S, M>` from a domain and a position:

```ts
interface Game<S, M> {
  initial: S
  role(s: S): 'user' | 'adversary'
  moves(s: S): M[]            // declaration order, stable
  apply(s: S, m: M): S
  terminal(s: S): number | null   // value, or null if not terminal
  key(s: S): string           // canonical, for the table
}
```

One step is two plies, in this order. Adversary first, then user. The adversary
declares this step's shock, then the user allocates knowing it. This makes the
guarantee a guarantee for an adaptive plan (a policy), which is what the stored
move per state in requirement 10.4 implies. It is also the real situation: a
month's income is known before the surplus is placed.

State: the variables listed in `state`, the step index, the remaining `times`
of each shock, and the months left on an active shock.

- User moves: each move of the domain, with every integer value of each declared
  parameter expanded. For the shipped file that is `3 + 7 = 10` concrete moves.
  Concrete moves whose successor state is identical are merged before search.
- Adversary moves: `pass`, plus one entry per shock that still has budget, with
  the parameters the user declared. The parameter `max` values in the file are
  hard limits on what the user may declare. The adversary never gets more than
  the declared values.
- Terminal, checked after each ply: `goal.when` holds (win), `ruin.when` holds
  (ruin, absorbing), or the step equals `step.horizon` (horizon).

### 3.2 Value

An integer, no probabilities (requirement 2.5). With `H = step.horizon`:

- win at step `n`: `H + 1 - n`, so a faster win is better, always `>= 1`
- ruin at step `n`: `-(H + 1 - n)`, so an earlier ruin is worse
- horizon reached without the goal: `0`

The user maximises, the adversary minimises. A guarantee exists if and only if
the root value is above zero. The guaranteed number of steps is `H + 1 - value`.
The tight point (`readout.tight_point`) is evaluated on the principal variation,
not folded into the value.

### 3.3 Alpha beta

`search/alphabeta.ts` is fail soft alpha beta over the two role game above.
User nodes maximise, adversary nodes minimise. Four things make it fast, and
none changes the value:

1. Transposition table keyed by `key(s)`. Entries hold `value`, a bound type
   (`exact`, `lower`, `upper`) and the best move. A stored bound is used only if
   it cuts inside the current window.
2. Iterative deepening on the goal step. The search first asks "is a win within
   `N` steps forced" with a null window, for `N = 1 ... H`. The first `N` that
   succeeds fixes the exact value, and the table carries over between rounds.
3. Move ordering. Moves are sorted by a stable key (3.4). Ordering changes the
   work done and never the root value. This is requirement 10.1.
4. Merge of equal successors (3.1).

`search/minimax.ts` is the plain reference with no pruning and no table. It
exists for property 1 and for nothing else. It is exported only to tests.

Cost and the honest limit. The adversary side is polynomial, because a shock has
a bounded budget: for the shipped file it is a few thousand placements. The user
side is the risk. When a guarantee exists, good ordering finds a winning move per
node early. When none exists, every user move must be refuted. That is bounded by
how early the adversary can force ruin, and the table collapses equal states, but
it is exponential in the worst case. So:

- `solve` takes `budget.maxNodes`. If it is exhausted the result is
  `unresolved` with the nodes spent. It is never a guarantee and never
  `not_guaranteed`. A pruning bug can only make the engine slower or
  unresolved, not wrong, because the table and ordering never alter a value.
- The default `maxNodes` is not fixed by this document. It is set by a spike
  (section 5, S1) that runs the shipped file at horizon 36 and at the horizon
  slider's maximum, and records node counts. If the shipped file does not
  resolve inside the budget, that is a finding to bring back to you. No cutoff
  or heuristic value is allowed to stand in for a proof.

### 3.4 The seed

The seed is a 32 bit unsigned integer from the request. It is shown in the
header of the conversation (`seed 4417` in the reference) and is part of every
exported result (requirement 6.2).

Use: tie breaking in move ordering only. For a state `s` and move `m` the order
key is `mix32(seed, hash32(key(s)), hash32(id(m)))`, with `mix32` the murmur3
finaliser, using `Math.imul`. The key depends on the state and move, never on
traversal order or table contents, so the ordering of a node is the same
whether or not its subtree was searched before. That makes the result
reproducible under table reuse and under a change of search order.

Across seeds the root value is identical (property 1). The principal variation
can differ between equal valued lines. Within one seed it is fixed.

Byte identical output (requirement 6.1) rests on four rules:

1. No clock, `Math.random`, `Date`, `crypto.getRandomValues` or `fetch` anywhere
   under `engine/src/`. The boundary test greps for them.
2. Result objects are built with a fixed key order and serialised by
   `canonicalStringify`: sorted keys, integers only (a non integer number throws),
   no `undefined`, no timing or node counts that vary. `nodesSearched` is a
   function of the inputs and is included. Wall time is measured by the worker
   outside the engine and is never in the result.
3. Lists are built in declaration order. No `Map` or `Set` iteration order leaks
   into a result.
4. `JSON.stringify` of the result is the exported artefact, UTF-8, no BOM.

### 3.5 Carrying rule identifiers and line numbers to the interface

A `Ref` is the unit of provenance:

```ts
type Ref = { domain: string; version: number; rule: string; line: number }
```

`rule` is an id from `rules`, and `line` is the declared line (G6). It is built
once, in `loadDomain`, for each element through its `rule` link (G2). The
evaluator tags each `Delta` with the `Ref` of the element that ran. So the engine
copies a reference and never interprets it.

Every figure in a result has this shape, and none is a bare number:

```ts
type Figure = { value: number; unit: 'money' | 'steps' | 'rate' | 'count'; refs: Ref[]; at?: number }
```

- `refs` for a delta based figure are the refs of the deltas that produced it.
- `refs` for a readout, such as the tight point, are the readout's own link plus
  the refs of the deltas on the variable at that step.
- A figure with an empty `refs` is a type error in the engine's result builder.
  A property in `engine/__tests__/loader` checks that no returned figure has an
  empty `refs`.

In the interface, `ui/src/components/Ref.tsx` renders the dotted `.ref` element
from the reference. It looks the `Ref` up in the loaded domain's rules table and
shows `debt-and-solvency v1, line 14, default_if: <text>`, as in the reference
tooltip. The text comes from the domain file and never from the model. The full
file is readable from the interface through the "Domain files" menu entry
(requirement 9.3). The engine result carries only `rule` and `line`, so the
result stays small and the text cannot drift from the file.

### 3.6 The result

One entry point:

```ts
solve(req: {
  domain: LoadedDomain; position: Position; seed: number
  mode: 'guarantee' | 'replay' | 'inverse'
  strategy?: Strategy               // replay only
  budget?: { maxNodes: number }
}): Result
```

```ts
type Result =
  | { kind: 'guaranteed';       plan: Plan; steps: Figure; tightest: Figure; readings: Readings; assumptions: Assumptions; seed: number }
  | { kind: 'not_guaranteed';   defeat: Line; best: Plan; assumptions: Assumptions; seed: number; inverse?: Inverse }
  | { kind: 'refuted';          failsAt: number; move: string; state: Snapshot; line: Line; assumptions: Assumptions; seed: number }
  | { kind: 'unresolved';       nodes: number; assumptions: Assumptions; seed: number }
  | { kind: 'error';            message: string }
```

`assumptions` is a required field on every guarantee bearing variant, so a
guarantee cannot be built without it (architecture.md: the two are not
separable). It lists the domain digest, the position, each shock with its
declared parameters, the horizon, every concrete user move considered, and the
fixed sentence that the proof holds for this model only.

`not_guaranteed` is a normal result. `defeat` is one concrete adversary line
against the best plan, as a list of `{ step, adversaryMove, userMove, deltas }`,
so the interface can replay it step by step (requirement 4.3).

### 3.7 Refutation (requirement 4)

The user's strategy is a per step list of concrete user moves, or one move
repeated. `replay` fixes the user side and searches only the adversary. It
returns the earliest failing step over all allowed adversary lines, ties broken
by declaration order, with the move, the state and the deltas at that step. If
no line fails it returns the same guarantee shape as `solve`, for that strategy.

### 3.8 Readings (requirement 3)

The plan is replayed three times and labelled in the result by a `kind` field,
`'guarantee'` or `'projection'`. The interface derives its wording from `kind`,
so a projection component has no code path that prints "guaranteed", "proved" or
"certain".

| Reading | kind | Definition |
| --- | --- | --- |
| Worst allowed | guarantee | The principal variation of the search. |
| Favourable | projection | The adversary passes at every step. |
| Median | projection | Every adversary line allowed by the declared budget is replayed against the plan's policy. The outcomes are sorted and the middle one is taken (lower middle for an even count). Lines are weighted equally. |

The median uses equal weights over the allowed lines. That is a way of choosing
a representative line, not a probability of the world, and the interface says so
next to the figure. Because worst allowed is the minimum over those same lines,
the guaranteed value is never better than the median (property 3). If the count
of lines exceeds a stated cap, the lines are drawn with the request seed, and the
result says it is a sample.

### 3.9 Inverse solver (requirement 5)

For each `adjustable` entry, in file order, it looks for the smallest number of
granules `k`, up to `max` (G4), such that applying `k * granularity` in the
declared `direction` makes a guarantee exist. It gallops (`1, 2, 4, ...`) to find
a `k` that works, then scans `1 .. k` upward for the smallest. It does not
binary search, because a guarantee is not assumed monotone in the resource. The
table is shared across probes only for states that do not depend on the adjusted
field.

The result is `{ resource, amount, steps }`, or an explicit
`{ found: false, searched: [{resource, upTo}] }` if no change inside the bounds
works (requirement 5.4). The resource is whatever the domain names. The engine
holds no knowledge that it is money (requirement 5.2). The reference's
"To get back the two months, +12 000 F" line is this result for the resource
with the smallest `k`.

### 3.10 Solved region (requirement 10.4)

After the root is solved, `region` walks every state reachable under the stored
user moves and every adversary move, and records for each:
`{ key, move, value, steps }`, using exact table entries only. This is the data
behind the "Proved region" tab. Property 4 replays each stored move and checks
the outcome and the step count. The region is capped by `budget.maxRegion`. A
capped region says so and is never presented as complete.

## 4. Tests and the command

### 4.1 Command

```
npm run test:engine
```

which runs `vitest run engine/__tests__/properties` with the shared
`vitest.config.ts` (`include: ['engine/__tests__/**/*.test.ts']`, which the
path argument narrows). The hook runs it through `scripts/run-engine-tests.mjs`,
which takes a lock first. `npm test` runs every test, loader and boundary
tests included. `npm run typecheck` is `tsc --noEmit` and is not part of the hook.

On failure, fast-check prints the property's name, the seed, the path and the
shrunk counterexample, which is the report format `testing.md` asks for. A fixed
run count lives in `engine/__tests__/runs.ts` (`NUM_RUNS = 500`). Every property
file imports it, and no file may pass a lower value. A test checks that
`runs.ts` and the imports are intact.

Text to put in `testing.md`, once you confirm G7:

```
1. Alpha beta pruning returns the same root value as plain minimax, for every generated tree and every move ordering.
2. The same seed produces the same tree.
3. The guaranteed value is never better for the user than the median reading of the same plan.
4. For every state in the solved region, playing the stored move reaches the stored outcome in the stored number of steps.
5. The sum of payments equals principal plus interest, within rounding.
6. Raising a rate never lowers the total paid.
```

Command line for `testing.md`:
`npm run test:engine` (Node 20 or later, after `npm ci`).

### 4.2 Files

One file per property, named after it, in `engine/__tests__/properties/`:

1. `alpha-beta-equals-minimax.property.test.ts`
2. `same-seed-same-tree.property.test.ts`
3. `guarantee-never-beats-median.property.test.ts`
4. `stored-move-reaches-stored-outcome.property.test.ts`
5. `payments-equal-principal-plus-interest.property.test.ts`
6. `higher-rate-never-lowers-total-paid.property.test.ts`

Other tests, outside the non negotiable set:

- `boundary/no-domain-names.test.ts`. Scans every file under `engine/`, tests
  and READMEs included, for the terms in `config/forbidden-terms.json`
  (`debt`, `loan`, `battery`, `solar`) and for the id, file stem and title words
  of every file in `domains/`. The list lives in `config/` and not under
  `engine/`, so the scanner does not match its own data. The same test greps
  `engine/src/` for `Date`, `Math.random`, `crypto.getRandomValues`, `fetch`,
  `performance.now`, `setTimeout`.
- `loader/*.test.ts`. One test per rejection class of 2.2, and the empty `refs`
  check of 3.5.
- `boundary/one-entry-point.test.ts`. Solves every file in `domains/` through
  `solve`, and fails if a file under `engine/` branches on a domain id.

Properties 5 and 6 are about the first domain but sit under `engine/`, so they
cannot name it. They select domains structurally: those whose `position_schema`
holds a list whose items have a `rate` typed field and a `money` field, and
which have a top level `accrual`. Payments are the negative deltas on that
money field whose `ref` is not the `accrual` ref, and interest is the deltas
whose `ref` is. The test never reads a domain id, so the boundary scan passes.
If no domain matches, the files fail, not skip.

### 4.3 Generators

`engine/__tests__/generators/` has three generators, all seeded:

- `tree`: random game trees with random branching, depth and leaf values, and a
  random move ordering. Used by properties 1 and 2. Run through the abstract
  `Game` interface of 3.1, with no domain at all.
- `domain`: random valid domain files in the contract's format (random
  position schema, random shocks and moves written in the expression language,
  random definitions and rule links), then loaded through `loadDomain`. Used by
  properties 3 and 4 and by the loader tests. The engine is therefore tested on
  rules it has never seen, as `testing.md` requires.
- `position`: random positions for a given domain, from its `position_schema`.

Property 1 runs alpha beta, with every ordering and with the table on and off,
against `minimax`. Property 4 runs on generated domains and on every shipped
file.

## 5. Spikes and open points before `tasks.md`

- S1. Run the section 3.3 search on the shipped file and report node counts at
  horizon 36, for a guarantee case and a no guarantee case. This sets
  `maxNodes`. It is the largest technical risk in this design.
- S2. Confirm the fixed point rounding of 2.3 reproduces the reference screen's
  figures (for example the 42 000 lowest point) once the amended domain file
  exists.
- D1. Approve or change G1 to G4. Until they are applied the loader cannot
  accept the shipped file, by requirement 1.3.
- D2. Confirm the median definition (3.8).
- D3. Confirm the split of criterion 5 into properties 5 and 6 (G7).
- D4. Confirm Cloudflare Pages and the proxy for the model (section 1).
- D5. Say whether I move the three root files to the paths in section 0.

Out of scope here, as in the requirements: accounts, sync, bank links, a third
domain, real time tracking.
