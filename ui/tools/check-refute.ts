/**
 * What the worker's refute message computes, run in Node on the debt sample:
 * every concrete move held as a strategy, against the declared shocks, and its
 * favourable reading from a replay with every shock's budget at zero.
 *
 *   node ../node_modules/tsx/dist/cli.mjs tools/check-refute.ts
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { engine } from '../../engine/src/index'

const here = dirname(fileURLToPath(import.meta.url))
const sample = JSON.parse(readFileSync(join(here, '..', 'src', 'samples', 'data', 'sample-1.json'), 'utf8'))
const domain = engine.loadDomain(readFileSync(join(here, '..', '..', 'domains', sample.domainFile), 'utf8'), sample.domainFile)
const position = engine.parsePosition(domain, sample.form.position)
const shocks = engine.parseShocks(domain, sample.form.shocks)
const quiet = shocks.map((s) => ({ ...s, times: 0 }))
const moves = sample.result.assumptions.userMoves as { id: string; params: Record<string, number> }[]

for (const move of moves) {
  const t0 = performance.now()
  const r = engine.solve({ domain, position, shocks, seed: sample.seed, mode: 'replay', strategy: { kind: 'hold', move } })
  const c = engine.solve({ domain, position, shocks: quiet, seed: sample.seed, mode: 'replay', strategy: { kind: 'hold', move } })
  const ms = Math.round(performance.now() - t0)
  const against = r.kind === 'refuted' ? `refuted at step ${r.failsAt.value} (${r.failsAt.refs[0].rule}), shocks fired ${JSON.stringify(r.adversaryMove.fire)}` : r.kind === 'guaranteed' ? `holds, at most ${r.steps.value}` : r.kind
  const calm = c.kind === 'guaranteed' ? `${c.readings.favourable.kind}: ${c.readings.favourable.verdict}` : c.kind === 'refuted' ? `fails at ${c.failsAt.value} even with no shock` : c.kind
  // Compare what the screen shows. The snapshots differ by design: one replay holds shock budgets, the other none.
  const shown = (x: { steps: unknown; verdict: string; tightest: unknown; outcome: string; trace: { steps: { userMove: unknown; adversaryMove: unknown; after: { fields: unknown } }[] } }) =>
    JSON.stringify([x.steps, x.verdict, x.tightest, x.outcome, x.trace.steps.map((s) => [s.userMove, s.adversaryMove, s.after.fields])])
  const same = r.kind === 'guaranteed' && c.kind === 'guaranteed' ? shown(r.readings.favourable) === shown(c.readings.favourable) : null
  console.log(`${move.id}${JSON.stringify(move.params)}  ${ms} ms\n  against the limits: ${against}\n  favourable: ${calm}${same === null ? '' : `\n  favourable equal both ways: ${same}`}`)
}
