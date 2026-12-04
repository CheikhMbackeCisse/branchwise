// Smoke run of the engine on every shipped domain. npx tsx scripts/try-engine.ts [horizon]
// tsx runs several times slower than built code; for timings, bundle first:
//   npx esbuild scripts/try-engine.ts --bundle --platform=node --format=esm --outfile=<tmp>/try.mjs
import { readFileSync, readdirSync } from 'node:fs'
import { engine } from '../engine/src/index'

const horizon = process.argv[2] ? Number(process.argv[2]) : undefined
for (const f of readdirSync('domains').filter((x) => x.endsWith('.json'))) {
  const domain = engine.loadDomain(readFileSync(`domains/${f}`, 'utf8'), f)
  const raw = JSON.parse(readFileSync(`scripts/positions/${f}`, 'utf8')) as { position: unknown; shocks: unknown }
  const position = engine.parsePosition(domain, raw.position)
  const shocks = engine.parseShocks(domain, raw.shocks)
  const t0 = performance.now()
  const opts = { seed: 4417, ...(horizon ? { horizon } : {}) }
  const table = engine.solveTable(domain, position, shocks, opts)
  const ms = Math.round(performance.now() - t0)
  const result = engine.solve({ domain, position, shocks, seed: 4417, mode: 'guarantee', table, ...(horizon ? { horizon } : {}) })
  const mem = Math.round(process.memoryUsage().rss / 1048576)
  console.log(f, result.kind, `${table.size.toLocaleString('en-US')} states`, `${ms} ms`, `${mem} MB rss`)
  if (result.kind === 'guaranteed' || result.kind === 'not_guaranteed') {
    for (const r of Object.values(result.readings)) console.log(`  ${r.name} (${r.kind}): ${r.verdict}  tightest ${r.tightest.value} at ${r.tightest.at}`)
    if (result.kind === 'guaranteed') console.log('  first move', JSON.stringify(result.plan.firstMove), 'buckets', JSON.stringify(result.assumptions.bucketing))
  } else console.log(JSON.stringify(result).slice(0, 600))
}
