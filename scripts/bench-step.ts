// Diagnostic: cost of one solver step, on real states.
// Bundle first for real timings: npx esbuild scripts/bench-step.ts --bundle --platform=node --format=esm --outfile=<tmp>/bench.mjs
import { readFileSync } from 'node:fs'
import { engine } from '../engine/src/index'
import { H } from '../engine/src/lang/runtime'
import type { Game } from '../engine/types'

const f = 'debt-and-solvency.v1.json'
const domain = engine.loadDomain(readFileSync(`domains/${f}`, 'utf8'), f)
const raw = JSON.parse(readFileSync(`scripts/positions/${f}`, 'utf8')) as { position: unknown; shocks: unknown }
const model = engine.compile(domain, engine.parsePosition(domain, raw.position), engine.parseShocks(domain, raw.shocks)) as unknown as { game: Game<number[]> }
const g = model.game

let layer = [g.initial]
for (let t = 0; t < 12; t++) {
  const m = new Map<string, number[]>()
  for (const s of layer) for (let u = 0; u < 10; u++) for (let a = 0; a < g.adversaryMoves(s).length; a++) for (const tr of g.next(s, u, a)) if (tr.kind === 'continue') m.set(g.key(tr.next), tr.next)
  layer = [...m.values()]
}
const pairs: [number[], number, number][] = []
for (const s of layer) for (let u = 0; u < 10; u++) for (let a = 0; a < g.adversaryMoves(s).length; a++) pairs.push([s, u, a])
const time = (label: string, fn: () => void) => {
  fn()
  const t = performance.now()
  fn()
  console.log(label.padEnd(22), (((performance.now() - t) * 1000) / pairs.length).toFixed(3), 'us per pair')
}
console.log(pairs.length, 'pairs from', layer.length, 'states')
time('next', () => { for (const [s, u, a] of pairs) g.next(s, u, a) })
time('key', () => { for (const [s] of pairs) g.key(s) })
time('roundDiv x3', () => { let x = 0; for (const [s] of pairs) { x += H.R(s[2]! * 2290, 120000) + H.R(s[3]! * 800, 120000) + H.R(s[1]! * 7, 10000) } if (x === 1) console.log(x) })
time('adversaryMoves', () => { for (const [s] of pairs) g.adversaryMoves(s) })
