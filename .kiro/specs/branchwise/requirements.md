# Branchwise — Requirements

## Introduction

Branchwise answers one question, for any problem whose rules can be written
down: **is there a plan that reaches the goal whatever the world does, inside
limits the user declared?** If there is, it returns the plan and a proof. If
there is not, it returns the scenario that breaks every plan.

Every planning tool in this space returns a projection. Branchwise returns a
guarantee, scoped to a stated model. That scope is shown to the user, never
hidden. The guarantee holds for the shipped domain files and for files that use direct comparisons only.

The technology being reintroduced is the explicit, human readable evaluation
function, which Stockfish removed in July 2023 in favour of a neural network.
A learned evaluator is better at chess. An explicit one is better here, because
the user has to be able to read and contest the rule that produced their number.

Two domains ship: household debt and solvency (the main case), and a solar
battery household (the proof that the engine is not about money). Both are data
files. Neither has a line of code of its own.

Shipping target: a web app, a public GitHub repository with an open source
licence, and a test URL that stays free and reachable until 29 January 2027.

---

## Requirement 1 — Domain independence

**User story:** As a builder, I want a problem domain described entirely in one
data file, so that the engine can solve new domains without new code.

#### Acceptance criteria

1. WHEN the engine is given a domain file and a position THEN the engine SHALL
   produce a result without importing, branching on, or naming any domain.
2. WHEN a second domain file is added to the repository THEN the system SHALL
   require no change to any file under `engine/`.
3. IF a domain file is missing a required field THEN the loader SHALL reject it
   naming the field and the line, and SHALL NOT fall back to a default.
4. WHEN the test suite runs THEN it SHALL solve both shipped domains through the
   same entry point, and a test SHALL fail if `engine/` contains the strings
   `debt`, `loan`, `battery` or `solar`.

## Requirement 2 — The guarantee

**User story:** As someone with no margin for error, I want to know whether a
plan survives the worst thing that can happen, not what happens on average.

#### Acceptance criteria

1. WHEN asked for a guaranteed plan THEN the engine SHALL solve a finite table
   of states by backward induction, working back from the two absorbing sets,
   goal reached and ruin, and solving each state once. A state is the value of
   each state field declared in the domain file, the step, and the remaining
   budget of each shock.
2. A state SHALL be marked winning only if there is one user move such that
   every adversary move the declared limits allow leads to the goal or to a
   state already marked winning. For every state the table SHALL store the
   outcome, the distance in steps, and the winning move. This table is the
   proved region.
3. Discretisation SHALL be conservative. Each state field is bucketed with the
   size and rounding direction the domain file declares, and every threshold a
   move's effect compares a field against is a bucket boundary. A state marked
   winning SHALL be winning for every real value inside its bucket. The bucket
   sizes SHALL be part of the result.
4. WHEN a state at the horizon is neither winning nor ruined THEN the engine
   SHALL score it with the explicit evaluation function written in the domain
   file, which the user can read and edit. A score SHALL NOT make a state
   winning.
5. WHEN a guaranteed plan exists THEN the engine SHALL return it with the number
   of steps to the goal and the tightest point of the plan.
6. IF no plan reaches the goal against every allowed adversary move THEN the
   engine SHALL return `not_guaranteed` together with one concrete adversary
   sequence that defeats the best plan.
7. WHEN the engine returns a guarantee THEN it SHALL also return the exact set of
   adversary moves the guarantee was proved against.
8. The engine SHALL NOT use probabilities anywhere in the guarantee computation.

## Requirement 3 — Three readings of the same plan

**User story:** As a user, I want the realistic number beside the guaranteed one,
so that I can see what the guarantee costs me.

#### Acceptance criteria

1. WHEN a plan is returned THEN the system SHALL replay it under three named
   scenarios: worst allowed, typical, and favourable.
2. The worst allowed reading SHALL be labelled a guarantee. The other two SHALL
   be labelled projections, in the interface and in the API response.
3. WHEN the typical or favourable reading is shown THEN the system SHALL NOT use
   the words proved, guaranteed, or certain.

## Requirement 4 — Refutation

**User story:** As a user, I want to see exactly where my own idea fails, not
just that it scores worse.

#### Acceptance criteria

1. WHEN the user proposes a strategy THEN the engine SHALL replay it and return
   either a guarantee or the first step at which it fails.
2. WHEN a strategy fails THEN the response SHALL name the step, the adversary
   move that caused it, and the state at that step.
3. WHEN a refutation exists THEN the system SHALL be able to replay it step by
   step for display.

## Requirement 5 - Withdrawn

Moved to the out of scope list below. The number stays so that references to
requirements 6 to 10 do not change.

## Requirement 6 — Determinism

**User story:** As a judge, I want to run the same question twice and get the
same answer.

#### Acceptance criteria

1. WHEN the same domain file, position and seed are supplied THEN the engine
   SHALL return a byte identical result.
2. The seed SHALL be visible in the interface and included in every exported
   result.
3. The engine SHALL NOT call any clock, random source or network during a solve.

## Requirement 7 — The language model boundary

**User story:** As a user, I want to type my situation in my own words, without
the model deciding anything.

#### Acceptance criteria

1. WHEN the user writes free text THEN the model SHALL return only a filled form
   matching the domain file's input schema, and the user SHALL confirm or correct
   it before any solve.
2. WHEN a result is explained in prose THEN the model SHALL use only figures
   present in the engine's response.
3. The model SHALL NOT be called during a solve, and SHALL NOT produce, modify or
   rank any number used by the engine.
4. WHEN the model is switched off THEN the user SHALL be able to fill the form
   directly, and the engine's output SHALL be identical.
5. WHEN the model is unavailable THEN solving SHALL still work.

## Requirement 8 — Offline and cost

**User story:** As someone on a slow connection, I want the app to work after it
has loaded once.

#### Acceptance criteria

1. WHEN the page has loaded once THEN solving and replaying
   SHALL work with the network disconnected.
2. The engine SHALL run in the browser. No position SHALL be sent to a server in
   order to be solved.
3. WHEN a visitor opens the test URL THEN at least three pre-filled scenarios
   SHALL be solvable in one click with no model call and no account.

## Requirement 9 — Traceability

**User story:** As a user, I want to see which rule produced a number.

#### Acceptance criteria

1. WHEN the engine applies a rule from the domain file THEN the result SHALL
   carry that rule's identifier and line number.
2. WHEN a figure is shown in the interface THEN the user SHALL be able to reveal
   the rule that produced it, as written in the domain file.
3. The domain file SHALL be readable in full from the interface.

## Requirement 10 — Property based tests

**User story:** As a maintainer, I want the engine's correctness checked by
properties, not only by examples.

#### Acceptance criteria

1. The table solved by backward induction SHALL give every state the same
   outcome and distance as plain exhaustive minimax over the same game, for
   every generated game and every move ordering.
2. The same seed SHALL produce the same tree.
3. The guaranteed value SHALL never be better for the user than the typical
   reading of the same plan.
4. For every state in the solved region, playing the stored move SHALL reach the
   stored outcome in the stored number of steps.
5. For the debt domain, the sum of payments SHALL equal principal plus interest,
   within rounding, and raising a rate SHALL never lower the total paid.
6. These properties SHALL run on every save of a file under `engine/`.

---

## Out of scope for this release

Accounts, sync, bank connections, more than two domains, reminders and
month by month tracking over real time, collaboration, currency conversion, and
any claim that a guarantee holds outside the declared model.

Also out of scope: the inverse solver (former requirement 5, the smallest change
to one adjustable input that makes a guarantee exist). It needs several full
solves per answer, and at 12 to 14 seconds each that is not interactive.
