// Diagnostic: states reachable from the root, per step, every move and every answer,
// against the states the solver stores. npx tsx scripts/count-states.ts [horizon]
import { readFileSync } from 'node:fs'
import { engine } from '../engine/src/index'
import { TableSolver } from '../engine/src/solve/table'

const f = 'debt-and-solvency.v1.json'
const domain = engine.loadDomain(readFileSync(`domains/${f}`, 'utf8'), f)
const raw = JSON.parse(readFileSync(`scripts/positions/${f}`, 'utf8')) as { position: unknown; shocks: unknown }
const position = engine.parsePosition(domain, raw.position)
const shocks = engine.parseShocks(domain, raw.shocks)
const H = Number(process.argv[2] ?? 12)
const model = engine.compile(domain, position, shocks, { horizon: H }) as unknown as { game: import('../engine/types').Game<number[]> }
const g = model.game
const all = new Set<string>([g.key(g.initial)])
let layer = new Map<string, number[]>([[g.key(g.initial), g.initial]])
for (let t = 0; t < H - 1; t++) {
  const next = new Map<string, number[]>()
  for (const s of layer.values()) {
    for (let u = 0; u < g.userMoves(s).length; u++) for (let a = 0; a < g.adversaryMoves(s).length; a++) {
      for (const tr of g.next(s, u, a)) if (tr.kind === 'continue') next.set(g.key(tr.next), tr.next)
    }
  }
  layer = next
  for (const k of next.keys()) all.add(k)
}
let calls = 0
const counted = { ...g, next: (s: number[], u: number, a: number) => { calls++; return g.next(s, u, a) } }
const t0 = performance.now()
const solver = new TableSolver(counted, { seed: 4417 }).solveRoot()
const ms = Math.round(performance.now() - t0)
console.log({ nextCalls: calls, perState: Math.round(calls / solver.size) })
let tc = 0
const tN = performance.now()
for (let i = 0; i < 200000; i++) { const s = g.initial; g.next(s, i % 10, 0); tc++ }
console.log({ usPerNext: ((performance.now() - tN) * 1000 / tc).toFixed(2) })
let outside = 0
const examples: string[] = []
for (let i = 0; i < solver.size; i++) {
  const k = solver.entry(i).key
  if (!all.has(k)) { outside++; if (examples.length < 3) examples.push(k) }
}
console.log({ horizon: H, reachable: all.size, stored: solver.size, outside, examples, ms, rssMB: Math.round(process.memoryUsage().rss / 1048576) })
