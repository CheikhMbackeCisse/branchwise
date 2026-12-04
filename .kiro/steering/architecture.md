# Architecture rules

These hold for every file in this repository. They are the project, not a
preference. If a task seems to need one broken, stop and say so instead.

## The boundary

The language model sits at the two ends and nowhere else.

- At the input end it turns free text into a filled form. The user confirms it.
- At the output end it turns an engine result into sentences.
- It is never called during a solve.
- It never produces, changes, rounds or ranks a number the engine uses or shows.

Writing a number into a prompt and reading one back out is the failure this rule
exists to prevent. If you find yourself doing it, the design is wrong.

## The engine

- Pure functions. No clock, no random source, no network, no global state.
- Randomness comes from a seed passed in, nothing else.
- Everything the engine needs about a domain comes from the domain file.
- `engine/` must not contain the words `debt`, `loan`, `battery`, `solar`, or any
  other domain name. A test enforces this.
- Money is an integer in the smallest unit. No floats for currency, ever.
- Every returned figure carries the identifier and line of the rule that made it.

## The guarantee

- A guarantee is computed against every adversary move the domain file allows,
  with no probabilities.
- Anything computed with probabilities or a single scenario is a projection, and
  must be labelled a projection in the code, the API and the interface.
- Never use the words proved, guaranteed or certain for a projection.
- A guarantee statement always travels with the set of assumptions it was proved
  against. They are not separable.

## Honesty in the interface

- The model's role is stated on screen, not buried.
- The scope of a proof is shown next to the proof.
- "No guarantee exists" is a valid, useful answer and is presented as a result,
  not as a failure.
- Never imply that a guarantee holds outside the declared model.

## Running

- The engine runs in the browser. A position is never sent to a server to be
  solved.
- After the first load, solving works offline.
- No paid service is on the path of a visitor who clicks a sample scenario.
