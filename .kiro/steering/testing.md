# Testing rules

## Where the tests live

Property based tests for the engine live in `engine/__tests__/properties`. One file per property, named after it.

## When they run

They run on every save of any file under `engine/`. The hook in `.kiro/hooks/engine-property-tests.kiro.hook` triggers them. A save that breaks a property is a failing change, whatever else it fixes.

## The non negotiable set

The six properties from requirement 10 of `.kiro/specs/branchwise/requirements.md` are the non negotiable set. Every one of them must have its own property test, and every one must pass before any engine change is accepted.

Criterion 5 of requirement 10 holds two properties and criterion 6 is the
run on save rule above, so the six are:

1. The table solved by backward induction gives every state the same outcome
   and distance as plain exhaustive minimax over the same game, for every
   generated game and every move ordering.
2. The same seed produces the same tree.
3. The guaranteed value is never better for the user than the typical reading
   of the same plan.
4. For every state in the solved region, playing the stored move reaches the
   stored outcome in the stored number of steps.
5. The sum of payments equals principal plus interest, within rounding.
6. Raising a rate never lowers the total paid.

## Rules

- Never weaken a property, narrow its generators or lower its run count to make it pass. Fix the engine, or stop and report.
- A failing property is reported with its name and its shrunk counterexample.
- Nothing under `engine/` may name a domain. A test enforces this: it scans every file under `engine/` for the identifiers of every file in `domains/` and fails on a match.
- Generators produce domains as well as inputs, so the engine is tested against rules it has never seen, not only against the shipped domain files.

## Command

TypeScript, Vite, Vitest and fast-check. After `npm ci`, with Node 20 or later:

```
npm run test:engine
```

which runs `vitest run engine/__tests__/properties`.
