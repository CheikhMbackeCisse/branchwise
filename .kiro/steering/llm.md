# Language model boundary

Provider: Groq, OpenAI compatible.

Base URL: https://api.groq.com/openai/v1

Key: GROQ_API_KEY, read server side only. Never in the browser bundle, never in
the repo. .env.example carries the name and no value.

## Models

| Job | Model |
| --- | --- |
| Free text into a filled form | openai/gpt-oss-120b |
| Result object into prose | openai/gpt-oss-20b |
| Voice note into text | whisper-large-v3-turbo |

All three are on the Groq free plan: 30 requests a minute, 1,000 a day, 8,000
tokens a minute, counted per model. Splitting the two text jobs across two
models doubles the per-minute budget.

If a model id is rejected, fall back to openai/gpt-oss-20b for both text jobs
and tell me. Never switch provider and never add a second one.

## The boundary

The model runs at two points only: before a solve, turning free text into a form
the user confirms, and after a solve, turning the result object into prose. It
never runs during a solve.

The model never produces, modifies, ranks or rounds a number the engine reads or
the user sees as a result. Writing a number into a prompt and reading one back
out is the failure this rule exists to prevent.

At the input end the model fills a form. The user sees every field and confirms
it before anything is solved. A field the model cannot fill is left empty, never
guessed.

At the output end the model receives the result object and writes prose. Every
figure in that prose must be a verbatim copy of a field of that object. The
renderer checks this: a number in the model's text that is not in the object is
a failure, and the UI falls back to the plain template.

## Offline

With no key, no network, or a failed call, the app still works. Input falls back
to the form filled by hand. Output falls back to a template that formats the
result object directly. The three precomputed examples run with no network.

Nothing in the engine, loader or solver touches the network, and a test asserts
it.

## Rate limits

A 429 is expected on the free plan. Retry once after the delay the response
header gives, then fall back to the offline path and say so in one line. Never
drop a result silently.

## Forbidden

No prompt carries a solved table, a state count or an intermediate figure.

No model output is parsed into a number the engine consumes.

No key in the client bundle.

No fallback that moves the boundary.
