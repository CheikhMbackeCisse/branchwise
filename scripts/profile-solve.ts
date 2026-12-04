// Diagnostic: CPU profile of one solve, top self-time functions. npx tsx scripts/profile-solve.ts [horizon]
import { readFileSync } from 'node:fs'
import { Session } from 'node:inspector/promises'
import { engine } from '../engine/src/index'

const f = 'debt-and-solvency.v1.json'
const domain = engine.loadDomain(readFileSync(`domains/${f}`, 'utf8'), f)
const raw = JSON.parse(readFileSync(`scripts/positions/${f}`, 'utf8')) as { position: unknown; shocks: unknown }
const position = engine.parsePosition(domain, raw.position)
const shocks = engine.parseShocks(domain, raw.shocks)
const horizon = Number(process.argv[2] ?? 24)

const session = new Session()
session.connect()
await session.post('Profiler.enable')
await session.post('Profiler.start')
const t0 = performance.now()
const table = engine.solveTable(domain, position, shocks, { horizon, seed: 4417 })
const ms = performance.now() - t0
const { profile } = (await session.post('Profiler.stop')) as { profile: { nodes: { id: number; callFrame: { functionName: string; url: string; lineNumber: number; columnNumber: number } }[]; samples: number[]; timeDeltas: number[] } }
const byId = new Map(profile.nodes.map((n) => [n.id, n]))
const self = new Map<string, number>()
profile.samples.forEach((id, i) => {
  const n = byId.get(id)!
  const k = `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber + 1}:${n.callFrame.columnNumber}`
  self.set(k, (self.get(k) ?? 0) + (profile.timeDeltas[i] ?? 0))
})
const total = [...self.values()].reduce((a, b) => a + b, 0)
console.log(`horizon ${horizon}: ${table.size} states, ${Math.round(ms)} ms`)
for (const [k, t] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(`${((100 * t) / total).toFixed(1).padStart(5)}%  ${k}`)
