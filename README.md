# Branchwise

![Branchwise workspace on desktop](ui-reference/workspace-desktop.png)

Live demo: https://cheikhmbackecisse.github.io/branchwise/ . The hosted demo runs with the language model off, because a static host has no place to keep an API key; the three sample scenarios and the solver run there with no network.

## Check the claims yourself

Needs Node 20 or later. From a fresh clone:

```
npm ci
```

Every block below is real output from the last run on the development machine (Windows, Node 24), pasted as printed. Timings change from run to run. The results do not.

### 1. The full suite

```
npm test
```

```
 Test Files  12 passed (12)
      Tests  47 passed (47)
   Duration  6.73s
```

`npm test` runs the engine and loader tests. The proxy and the browser-side checks are a separate command, `npm run test:llm`. At the time of writing it passes 136 of 137 tests. The one failure is a scan that looks for the API key in the browser code. It flags two lines under `ui/` that were being edited while this was written: a comment in `ui/vite.config.ts` and a `VITE_BRANCHWISE_MODEL` read in `ui/src/services/model.ts`. It is not fixed yet.

### 2. The engine properties

```
npm run test:engine
```

```
Property 1  backward induction table equals exhaustive minimax
  checked on every stored state: outcome, distance, frontier score

  abstract games         300 games   1,369 states
    user move order    seeded permutation, a new seed per game
    adversary order    declared  144 games, shuffled  156 games
    outcomes           win   256  ruin   349  frontier   764
  generated domains       60 games     532 states

  result             every state matched

 Test Files  9 passed (9)
      Tests  16 passed (16)
   Duration  6.72s
```

This runs the six required properties and the check that `engine/` names no domain. A failing property prints its name and its shrunk counterexample. The same command runs on every save under `engine/`, through `.kiro/hooks/engine-property-tests.kiro.hook`.

### 3. Bucketing, tested on a real domain file

The solver works on rounded values, cash rounded down and balances rounded up, so that its answer can only be less flattering than the exact one. This property checks that on a real file, loaded and compiled by the real path. For each generated position it solves the rounded table and the exact table, and fails if the rounded answer is better for the user than the exact one.

```
npx vitest run engine/__tests__/properties/bucketed-never-beats-exact
```

```
 Test Files  1 passed (1)
      Tests  2 passed (2)
   Duration  1.64s
```

Does the property bite? This script draws 200 positions, once on the real file and once on a copy with every rounding direction flipped by hand:

```
npx tsx scripts/bucketing-sensitivity.ts
```

```
clinic-power.v1.json  real file                  200 positions  same 196  bucketed worse 4  bucketed BETTER 0
clinic-power.v1.json  rounding flipped by hand   200 positions  same 191  bucketed worse 0  bucketed BETTER 9
```

On the real file the rounded answer is never better. With the rounding wrong, it is better in 9 positions, and the property fails. Only about 2 per cent of draws make rounding matter, so the property is sensitive and not dense.

**What this does not cover.** The debt file's rounded table is compared to nothing. One solve takes 10 to 26 seconds and the property needs two per run, so only the clinic file is checked. For the debt file, "at most 31 months, guaranteed" rests on the rounding rule, the monotonicity assumption in `engine-notes.md`, and the absence of any check. Properties 1 to 4 run on generated games that are never rounded. They test the solver, not the rounding.

The guarantee holds for the shipped domain files and for files that use direct comparisons only. Three kinds of comparison escape the loader. `.kiro/specs/branchwise/engine-notes.md` lists them first among the known weaknesses.

### 4. Both shipped domains, same engine

```
npx tsx scripts/try-engine.ts
```

```
clinic-power.v1.json not_guaranteed 204 states 13 ms 74 MB rss
  favourable (projection): The essential load stays on for all 7 days, if nothing goes wrong.  tightest 7000 at 1
  typical (projection): The essential load stays on for all 7 days, if each event hits once halfway through.  tightest 7000 at 1
  guaranteed (guarantee): No guarantee exists within your limits. The worst timing cuts the essential load by day 2.  tightest 2500 at 1
debt-and-solvency.v1.json guaranteed 562,988 states 9731 ms 266 MB rss
  favourable (projection): Debt free in 25 months, if nothing goes wrong.  tightest 500000 at 1
  typical (projection): Debt free in 26 months, if each shock hits once halfway through.  tightest 206000 at 20
  guaranteed (guarantee): Debt free in at most 31 months, guaranteed.  tightest 500000 at 1
  first move {"id":"target_highest_rate","params":{}} buckets [{"path":"cash","bucket":10000,"round":"down","boundaries":[0,300000,600000,900000,1200000,1500000,1800000]},{"path":"debts[].balance","bucket":10000,"round":"up","boundaries":[-1,0]}]
```

| | Debt and solvency | Clinic power |
| --- | --- | --- |
| Question | Can I clear my debts before I run out of cash? | Can this panel and battery keep the essential load on through every outage pattern I declare? |
| Position file | `scripts/positions/debt-and-solvency.v1.json` | `scripts/positions/clinic-power.v1.json` |
| States in the table | 562,988 | 204 |
| Time to solve | 9,731 ms in this run (10 to 26 s across runs) | 13 ms |
| Answer | guaranteed, at most 31 months | no guarantee exists, the worst timing cuts the load by day 2 |

One engine, no change between the two runs. The two domains differ only in the file under `domains/`. The sizes follow the position: the debt position gives a table of 562,988 states over 36 months, the clinic position gives 204 over 7 days. A different clinic position gives a different count. The clinic answer is a "no guarantee" result, which is also a result.

Branchwise tells you whether a plan exists that reaches your goal whatever the world does, inside limits you declare. Every planner you have used returns a projection, a line drawn from the figures you gave it. This one returns a guarantee, scoped to a stated model: "debt free in at most 31 months", proved against every sequence of shocks the limits allow, with no probabilities anywhere. When no guarantee exists it says so, shows the scenario that defeats the best plan, and treats that as an answer.

The rules of the problem are not in the engine. They are in a domain file in `domains/`, written as data. The engine reads any such file and contains no word of any subject.

Status: the engine, the loader, the solver and the shipped domain are built and tested. The interface in `ui/` and the model proxy are not built yet, so today you run the engine from the command line.

## How to run it

Node 20 or later.

```
npm ci
npm test
```

`npm test` runs every test, including the six properties of the engine. At the time of writing it reports 10 test files and 42 tests passed.

To solve the shipped example (a position with two debts, a card at 19.9 per cent and a car loan, and three declared shocks) run:

```
npx tsx scripts/try-engine.ts
```

`tsx` interprets TypeScript and runs this about four times slower than built code, roughly 54 seconds on the development machine. For a real timing, bundle it first:

```
npx esbuild scripts/try-engine.ts --bundle --platform=node --format=esm --outfile=try.mjs
node try.mjs
```

The script solves the position in `scripts/positions/debt-and-solvency.v1.json`: income 4,000.00, charges 3,000.00, cash 5,000.00, a card of 15,000.00 at 19.9 per cent (variable) with a minimum of 400.00, and a car loan of 6,000.00 at 8 per cent with a minimum of 200.00. Money is written in the smallest unit, so 400000 means 4,000.00. The declared shocks are an income drop of 33 per cent for 2 months, an unplanned expense of 1,500.00, and a variable rate rise of 3 points, each at most once.

The real output, for both shipped domains, is in section 4 at the top of this file. The script solves the table once, then reads the result from it, so the state count it prints is the size of the table.

The debt solve takes 10 to 26 seconds on the development machine, depending on load. Read the figures on the "guaranteed" line like this: `tightest 500000 at 1` is the lowest the cash reserve gets along the guaranteed line (5,000.00, in month 1), and the first move is to pay the minimums and send the whole surplus to the highest current rate.

## The three readings

The engine replays the same plan three ways. Only one of them is a guarantee.

| Reading | What it replays | Kind |
| --- | --- | --- |
| favourable | No shock fires. | projection |
| typical | Each declared shock fires once, halfway through the horizon, or at its earliest allowed step if that is later. | projection |
| guaranteed | The adversary picks the worst timing of every shock the limits allow, at every step. | guarantee |

The guaranteed reading is the guarantee because it is computed against every adversary move the domain file allows. The solver builds a table by backward induction from the two absorbing outcomes, goal and ruin. A state is winning if one move of yours leads to the goal or to another winning state whatever the adversary answers. If the starting state is winning, the plan is proved. Nothing in that computation is a probability.

The favourable and typical readings are single scenarios. They show what happens on one path, and a path that happens to be kind says nothing about the unkind ones. They are labelled projections in the code, the API and the interface, and their wording may never contain "proved", "guaranteed" or "certain". The loader enforces that on the verdict sentences of the domain file.

The guaranteed month count is an upper bound ("at most 31"), not an exact figure. The table is solved on rounded values, cash rounded down and balances rounded up, so it can only be less flattering than the exact replay, never more. The two projections replay exact values, so their counts are exact. A test checks that the guaranteed reading is never better for you than the typical one.

A guarantee always travels with the assumptions it was proved against: the domain and version, the digest of the file text, your position, the declared shocks, the horizon, the bucket sizes and the moves considered. It holds inside that model and says nothing outside it.

## The boundary

A language model sits at the two ends of the engine and nowhere else.

- At the input end it turns free text into a filled form. You see every field and confirm it before anything is solved. A field it cannot fill stays empty.
- At the output end it turns a result into sentences. Every figure in those sentences must be a verbatim copy of a field of the result. A sentence with a number that is not in the result is dropped and a plain template is shown instead.
- It never runs during a solve and never produces, changes, rounds or ranks a number the engine reads or you see as a result.

The engine runs in the browser. A position is never sent to a server to be solved. With no key, no network or a failed model call, the form is filled by hand and the result is written by a template, so the shipped examples work offline. The model is Groq, reached through its OpenAI compatible endpoint, with the key read server side only (`GROQ_API_KEY`, see `.env.example`). The model proxy is not built yet.

## How a domain file works

A domain file is one JSON file, `domains/<id>.v<version>.json`. The shipped example is `domains/debt-and-solvency.v1.json`. Read it next to this section. The engine reads only this file and the closed vocabulary below. Anything else is rejected at load.

Strict JSON: no comments, no trailing commas. Unknown fields are rejected. A required field that is missing is rejected, and the loader never fills in a default for it.

### The fields

| Field | What it holds |
| --- | --- |
| `id`, `version`, `title`, `question` | Identity and the question the domain answers. `id` is lowercase words joined by hyphens. |
| `step` | `unit` (a word such as "month"), `horizon` (1 to 120 steps) and `order`, which is always `move_then_shock`: you commit a move, the adversary picks which shocks fire, then the step resolves. |
| `position_schema` | The form. Each field has a `type` (`money`, `int`, `rate`, `fraction`, `boolean`, `text`) and a `label`. Optional: `required`, `default`, `min`, `max`. A `list` field has `min`, `max` (at most 64) and an `item` block of scalar fields. Money is an integer in the smallest unit. A rate or fraction is written as a decimal with at most four places and is held as basis points. `text` is a label and cannot be read in an expression. |
| `state` | The dimensions of the table, each `{ path, bucket, round }`. `path` is a numeric field (`cash`) or a list item field (`debts[].balance`). `bucket` is a size in the field's unit, 1 meaning exact. `round` is `down` or `up` and must be the direction in which you are worse off: `down` for cash, `up` for what you owe. |
| `definitions` | Named helpers: a `value` expression or an `effect` list, each with an `id`, a `rule` and optional `params`. A definition may call earlier definitions. A cycle is an error. |
| `goal`, `ruin` | `{ id, label, rule, when }`. `when` is an expression that is true at the goal or at ruin. Both are absorbing. |
| `moves` | What you can do each step: `{ id, label, rule, effect }`. An optional `params` block gives integer parameters `{ type: "int", min, max }` (at most 65 values), and each value becomes one concrete move. |
| `adversary` | `{ label, declared_by_user, shocks }`. Each shock has `id`, `label`, `rule`, and three budgets `times`, `lasts`, `from_step`, each `{ default, max }`, plus `params`. At most 8 shocks. A shock has no effect statements. Definitions read it through `shock.<id>.active`, `.fired` and `.<param>`. |
| `accrual` | Optional. Statements run at the end of every step, after the move. |
| `evaluation` | The explicit scoring function: `{ rule, label, terms }`, each term `{ id, label, value, weight }` with an integer weight. It ranks states still undecided at the horizon. It never turns a state into a win. |
| `readings` | For each of `favourable`, `typical`, `guaranteed`: a `label`, a `rule` and three verdict sentences, `win`, `ruin`, `frontier`. The only placeholder is `{steps}`. The guaranteed `win` sentence must contain "at most". Projection sentences must not contain "proved", "guaranteed" or "certain". |
| `adjustable` | The inputs the user may change: `{ id, label, rule, direction, granularity, max }`. `id` is a scalar position field or `horizon`. `max` is required. |
| `readout` | `metric` (`steps_to_goal`, with a `label` and a `rule`) and `tight_point` (`of` a state path, `take` of `min` or `max`, a `label` and a `rule`). |
| `rules` | The list of `{ id, text }` entries, in plain words. |

### Rules and lines

Every element that changes or decides something carries a `rule` field naming an entry of `rules`. Every figure the engine returns carries the id and the line of the rule that made it, so the interface can show the sentence behind a number.

You never write a line number. The loader computes it from where the rule's `id` is written in the file text. In the shipped file, `highest_rate_first` is on line 172, so a figure produced by the move `target_highest_rate` points to line 172. A `rule` that names no entry is an error. A rule that nothing points to is allowed.

### Expressions

Expressions are strings in a small closed language. A name must be one of: a position field, a state field, a move parameter, the parameter of a definition, `shock.<id>.<param | active | fired>`, or the `id` of a definition. Anything else is rejected, naming the name and its line.

- Numbers, path reads (`a.b`, `list[].field`, `d.field` inside a lambda).
- Arithmetic `+ - * /` and unary minus. Division is only by a positive whole number written in the expression, so it never divides by zero. A rate or fraction reads as its real value, and evaluation is exact in integers. Rounding happens once, half away from zero, when a value is written to an integer field. A value that leaves the safe integer range is a solve error.
- Comparisons `== != < <= > >=` and the operators `and`, `or`, `not`. A boolean used in arithmetic counts as 0 or 1.
- Lambdas `d => expr`, only as an argument to an aggregate or as the ordering of `transfer`.

### The primitive vocabulary

Functions (`PRIMITIVE_FUNCTIONS`):

| Call | Meaning |
| --- | --- |
| `sum(list, d => x)` | Total of x over the list. |
| `min(a, b)`, `min(list, d => x)` | Smaller of two, or smallest over a list. |
| `max(a, b)`, `max(list, d => x)` | Larger of two, or largest over a list. |
| `argmin(list, d => x)` | First item with the smallest x. |
| `argmax(list, d => x)` | First item with the largest x. |
| `every(list, d => p)` | True on an empty list. |
| `any(list, d => p)` | False on an empty list. |

Effect verbs (`EFFECT_VERBS`), used in `effect` lists, where each entry is one call:

| Call | Meaning |
| --- | --- |
| `set(path, x)` | `path` becomes x. |
| `add(path, x)` | x is added to `path`. |
| `transfer(x, from, to, by)` | Moves x out of the field `from` into the items of the list field `to` (written `L[].field`), highest `by` first, ties in list order. `by` is a lambda. Each item absorbs at most its current value. What no item absorbs stays in `from`. |

A path containing `[]` applies the statement to every item of that list, and every `[]` in the same statement refers to the same item. One statement iterates one list. Only state fields can be written. A call to an effect definition is also a statement.

When values are read. A value definition reads the state as it stood at the start of the evaluation it is used in (a step, a goal test, a score). A path written directly in a statement, including one inside an effect definition, reads the current value, after the writes before it. The goal is tested on the state after the step. Ruin is tested after the adversary's shocks and before the move's effects.

### What the loader says when a file is wrong

It collects every issue it finds and throws one `DomainError`. Each issue has the JSON path, the line and column, and a message. Changing `"smallest_first"` to `"smallest_firts"` in the `rule` of the third move gives:

```
path:    moves[2].rule
line:    68, column 15
message: "smallest_firts" is not the id of an entry in rules
```

### Writing a second domain

Write a file of your own and test it before you trust it.

1. Start with the question and the position. Decide what the user enters (`position_schema`), what the step is (`step`), and which fields change from step to step (`state`). Pick `round` so that rounding never flatters the user.
2. Write the goal and the ruin as conditions on the state.
3. Write the moves as effects. Use `definitions` for anything used twice.
4. Write the adversary. Give every shock a budget the user can lower and a `max` it can never exceed. These limits are the assumptions the guarantee is proved against.
5. Write the three readings and the `rules`, one rule per element, in plain words. Link every `rule` field to its entry.
6. Load it with `engine.loadDomain(text, name)`. Fix every issue it names. Then write a position file under `scripts/positions/` and run it.

A second shipped domain is `domains/clinic-power.v1.json`. A fuller field by field reference with a worked second example is planned for `domains/README.md`.

## Known weaknesses

The full list, with measurements and the decisions taken while building, is in `.kiro/specs/branchwise/engine-notes.md`. The ones to know before relying on a result:

- **The guarantee holds for the shipped domain files and for files that use direct comparisons only.** A direct comparison is a bucketed field read at the start of a step and compared with a constant. Bucket boundaries are placed only where a bucketed field is read directly and compared with a constant. Three cases escape, and the loader accepts all three: a comparison made after an earlier statement in the same step has written that field, a comparison against a value that depends on the state, and a comparison of a derived value such as `cash + x`. For a domain that has one, "at most N, guaranteed" is not proved by the table. The shipped file has none that matter. This is the first weakness in `engine-notes.md`.
- **Bucketing assumes monotonicity.** More of a rounded-down field, or less of a rounded-up one, is assumed never to be worse for you. Nothing proves it. The property that the guaranteed reading is never better than the typical reading is meant to be the empirical check. As built it runs on generated games with no bucketing. A separate property, `bucketed-never-beats-exact`, checks bucketing on the second shipped file through the real loader and compiler. The debt file is not covered, because one solve takes 10 to 26 seconds.
- **The solve is slow.** The shipped debt example takes 10 to 26 seconds on the development machine for a table of 562,988 states, and a browser worker is expected to be two to three times slower. The three sample scenarios are meant to ship precomputed so a first click does not wait. Any other position needs the progress indicator.
- **The inverse solver is out of scope.** Asking "what is the smallest change that would make a guarantee exist" needs several full solves per answer, which at 12 to 14 seconds each is not interactive. The `adjustable` block is read and checked by the loader, but nothing searches it.
- **The expression compiler uses `new Function`.** Domain text is never interpolated into the generated code, but a strict Content Security Policy would need `unsafe-eval`.
- **Expressions are checked against a probe position with one item per list.** A fault that appears only with two or more items is caught at compile time, not at load time.

## Repository layout

| Path | Contents |
| --- | --- |
| `engine/` | The domain independent solver. It must never name a domain. |
| `engine/types.ts` | The contract every module builds against. |
| `engine/src/` | Loader, expression language, compiler, solver, results. |
| `engine/__tests__/properties/` | The six property tests, run on every save under `engine/`. |
| `domains/` | Domain files. |
| `scripts/` | Command line scripts and the sample positions. |
| `ui/` | The interface, built from `ui-reference/`. |
| `ui-reference/` | The design source of truth: HTML and rendered PNGs. |
| `.kiro/specs/branchwise/` | Requirements, design, tasks and engine notes. |
| `.kiro/steering/` | Architecture, interface, model boundary and testing rules. |

## Licence

MIT. See `LICENSE`.
