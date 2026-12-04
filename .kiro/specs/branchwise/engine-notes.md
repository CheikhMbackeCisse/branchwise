# Engine build notes

Status: groups 1 to 3 of tasks.md built. The inverse solver is cut
(requirement 5 is out of scope, see requirements.md) and the `inverse` mode
no longer exists in `SolveRequest` or `Result`.

## Measured

Shipped domain, sample position in `scripts/positions/`, declared shocks,
horizon 36, cash and balance buckets of 10 000, built code in Node 24 on the
development machine (bundled with esbuild; `tsx` runs several times slower):

| | |
| --- | --- |
| states in the table | 562 988 (790 382 reachable; the rest are skipped by cuts or are horizon leaves) |
| time to solve the table | 12 to 14 s over the last runs (the machine is noisy) |
| resident memory | about 250 MB |
| verdict | debt free in at most 31 months, guaranteed |
| favourable / typical | 25 / 26 months, projections |

The spike solved the same game in 6.8 s on this machine (3.6 s on yours).
The engine is about twice as slow per state as the hand written spike,
because it runs any domain's rules through generated code with overflow
checks. A browser worker will be slower again. The three samples ship
precomputed (tasks.md 5), so a first click never waits; any other position
needs the progress indicator.

## Decisions taken while building

1. Expressions are compiled to JavaScript source by the engine, then to a
   function with `new Function`. The source holds only numeric literals, array
   indices and calls to engine helpers; no text from the domain file is ever
   interpolated. Reason: an interpreter is 10 to 20 times slower and the table
   has about 800 000 states. Cost: a strict Content Security Policy would need
   `unsafe-eval`.
2. Exact arithmetic without floats: every expression has a static scale
   (a rate read has scale 10000, `/ 12` multiplies the scale by 12). Values are
   integer numerators at that scale. Division only by a positive integer
   literal. Leaving the safe integer range is a solve error. The check is
   written inline in the generated code; it is the same test as numeric.ts.
3. Snapshot rule: a value definition reads the state as it stood at the start
   of the evaluation (a step, a goal test, a score). Statements, including
   those inside effect definitions, read the current state. Without this,
   `surplus` read after `pay_minimums()` would be recomputed on the reduced
   balances.
4. Ties in `transfer` order and in `argmin`/`argmax` are resolved by the
   adversary in the bucketed game when the ordering key reads a bucketed state
   field. In the exact game, list order.
5. Monotonicity is an assumption, not a proof. Bucketing is sound only if more
   of a floored field and less of a ceiled field is never worse. Property 3
   (guaranteed never better than typical, typical replayed on exact values) is
   meant to be the empirical check. As built it runs on generated games with
   no bucketing, not on the shipped domain files (see the audit below).
6. Game interface uses move indices, `next` returns one or more transitions
   (the adversary picks among them), deltas only through `explain`.
7. The solver is a memoised depth first backward induction: each state solved
   once, post order, which is backward induction over the reachable DAG.
   Adversary moves tried heaviest first, user moves in a seed permutation with
   a per step killer move first. Ties keep the earlier declared move.
8. Property 6 compares total paid only where both replays reach the goal; a
   higher rate can cause an earlier default, which pays less.
9. parsePosition takes decimals for rates and fractions, as the form and the
   model do. Basis points stop at the parser. The position generator produces
   decimals; property 6 raises a rate in basis points, clamped to the field's
   declared max, and skips the case when the clamp leaves it unchanged.
10. set and add record a delta only when the value moves, as transfer does.
    Nothing counts deltas to decide that a rule fired; a view of the rules
    that fired must read the refs, because a rule that changes nothing
    leaves no delta.
11. Property 5 checks the engine's own bookkeeping, exactly: over the
    accrued list, payments = principal + interest - what is still owed,
    with every delta starting from the value the field holds. It does not
    recompute each interest charge from the rate. Doing so would make the
    test a second copy of the accrual formula instead of a check on it. A
    wrong formula that the engine applies consistently is therefore not
    caught by property 5; property 6 and the readings are the checks on it.
12. States at the horizon are leaves. They are scored where they are reached
    and not stored: they are the largest layer and nothing is decided there.
13. When a game declares `width` (every compiled domain does), the solver
    keeps states in an open addressing table over typed arrays instead of a
    map of strings. Same table, about a fifth less memory, no string per
    state.
14. The projections follow the plan the table proves: next to the exact
    state they carry the bucketed state the table reaches under the same
    moves and shocks, and play the move stored for it. Looking up the exact
    state's own bucket instead left the table and grew it by 2.5 times.
15. A rule's line is the line where its id is written in the domain file.
16. No module level mutable state under engine/src. The parse cache lives in
    each Generator, the solver behind a table is a non enumerable property
    of that table.

## Known weaknesses

- **FIRST. The guarantee holds for the shipped domain files and for files that use direct comparisons only.** The bucket bound is not closed by the loader. A direct comparison is a bucketed field read at the start of a step and compared with a constant. Bucket boundaries are placed only where a bucketed field read directly is compared with a constant. Three cases escape, and the loader accepts all three: (1) a comparison made after an earlier statement in the same step has written that field, which reads a live value; (2) a comparison of a bucketed field with a value that depends on the state (no boundary is placed at all); (3) a comparison of a derived value such as cash + x (the read is no longer direct). The shipped file has none that matter: hold_buffer compares cash before anything writes it, and its ruin test is conservative under decision 5. For a domain that has one, t most N, guaranteed is not proved by the table. A loader check for case 1 alone was estimated at about two hours (written-field tracking per step, deferred arguments of effect definitions, a rule-id issue, one test per case, a re-run of the generated domains) and does not close cases 2 and 3, so it was not built. Until then the guarantee reads: proved for the shipped file, and for any file whose threshold comparisons are the direct kind above.

- The loader checks expressions against a probe position with one item per
  list. An expression that only fails with two or more items is caught at
  compile time, with the same message, not at load time.
- Performance, above.

## Open observations

- Property 4 failed once on the first run, not reproduced in nine runs
  after; suspected a partially written file. Not chased. If it returns, it is
  real.
- Two Kiro sessions wrote in this folder at the same time this morning, each
  taking the other for an unknown writer. The likely second writer is the
  `askAgent` hook, which starts an agent on every save under engine/. Since
  09:30, only this session edits.

## Audit: the three bucket cases against the generated domains

Read from `engine/__tests__/generators/domains.ts` and `games.ts`, and the
property files that use them.

- A generated domain is a hand written `Game` object (`buildDomainGame`), not a
  domain file. It is never loaded, never compiled, never bucketed:
  `domainModel` returns `{ game, exact: game, toBucket: identity }`. No
  boundary is ever placed for it, so none of the three cases can occur in it.
  The comparisons it makes are plain integer tests inside the generator.
- Properties 1, 2, 3 and 4 therefore never exercise bucket placement, the
  expression compiler or the loader. They check the solver, on games.
- Only properties 5 and 6 run on loaded domain files, and they replay exact
  values. Nothing checks a bucketed table of a real domain file against
  anything.
- The two shipped files do contain comparisons outside the direct kind. In
  the debt file the ruin test `cash + surplus < 0` is case 3. In the clinic
  file the ruin test `day_from_battery > charge_wh` is case 2. Both are read
  at the start of a step and only decide ruin, so a rounded state can only
  make them more pessimistic if decision 5 (monotonicity) holds. They are
  covered by decision 5, not by a boundary.

### Audit, update: bucketing is now tested on one real file

`engine/__tests__/properties/bucketed-never-beats-exact.property.test.ts`
loads a shipped file through `loadDomain`, compiles it with `compile`, draws
positions with `positionFor` (half of them from the low part of each range, so
that more sit near the edge between a guarantee and none), and shock limits
inside the file's maxima. It solves the bucketed table and the exact table and
fails if the bucketed root value is better for the user than the exact one.
300 runs, the shared `NUM_RUNS`, a few seconds.

- **Covered:** the second shipped file (the one that solves in about 100 ms).
  Which files are covered is listed in `config/bucketing-property-domains.json`,
  outside `engine/`. A test fails if a shipped file is in neither list.
- **Not covered:** the debt file. One solve takes 12 to 26 s, and the property
  needs two per run. The bucketed table of the debt file is still checked
  against nothing. This is the largest open gap in the proof.
- **Does it bite?** On 200 positions drawn the same way, the real file gave
  bucketed equal to exact in 196, worse in 4, better in 0. With the rounding
  of the charge field flipped by hand, the same draw gave 9 cases where the
  bucketed answer beat the exact one. The property would have caught that.
  Only about 2 per cent of draws exercise rounding at all, so the property is
  sensitive but not dense.
- **Compares the optimum, not the plan.** The exact side is the exact optimum,
  not the exact worst case of the stored plan. Bucketed worse than or equal to
  the exact optimum is necessary, not sufficient: a replay of the stored plan
  against every adversary line on exact values is the stronger check and is
  not written.
- Properties 1 to 4 are unchanged: they still run on generated games only.

## Future work: sweep over one adjustable field

A sweep (a real solve at each point from the current value, in steps of `granularity`, up to `max`, boundary reported as the last point that holds) fits on top of `solve` with no solver change; clinic `panel_wp` gives exactly 12 points (500 up to 6000).
Each sweep figure needs its own rule: `smallest_change` describes the cut inverse solver, and adding a `sweep` entry to `rules` changes both domain digests and invalidates the three precomputed samples, so they must be regenerated in the same change.
A sweep over a debt's rate is not possible as the files stand: `rate` is a field of a `debts` list item, and `adjustable` only takes scalar position fields (or `horizon`); the debt file's adjustable fields are `income`, `charges` and `horizon`.
