// Does the bucketing property bite? For every file listed as covered in
// config/bucketing-property-domains.json, draw 200 positions the way the property
// does, then compare the bucketed answer with the exact one, on the real file and on
// a copy whose rounding directions are all flipped by hand.
//   npx tsx scripts/bucketing-sensitivity.ts
import { readFileSync } from 'node:fs'
import fc from 'fast-check'
import { engine } from '../engine/src/index'
import { solveGame } from '../engine/src/solve/table'
import { compareValues, entryValue } from '../engine/src/solve/value'
import { nearEdgePositions } from '../engine/__tests__/generators/domains'
import type { Model } from '../engine/types'

const listing = JSON.parse(readFileSync('config/bucketing-property-domains.json', 'utf8')) as { covered: string[] }
const DRAWS = 200

function flip(text: string): string {
  return text.replace(/"round": "(down|up)"/g, (_, d: string) => `"round": "${d === 'down' ? 'up' : 'down'}"`)
}

for (const file of listing.covered) {
  const original = readFileSync(`domains/${file}`, 'utf8')
  for (const [label, text] of [['real file', original], ['rounding flipped by hand', flip(original)]] as const) {
    const domain = engine.loadDomain(text, file)
    const shocks = engine.defaultShocks(domain)
    const tally = { same: 0, bucketed_worse: 0, bucketed_BETTER: 0 }
    for (const raw of fc.sample(nearEdgePositions(domain.file.position_schema), { numRuns: DRAWS, seed: 7 })) {
      const model = engine.compile(domain, engine.parsePosition(domain, raw), shocks) as Model<unknown>
      const tb = solveGame(model.game, { seed: 0 })
      const te = solveGame(model.exact, { seed: 0 })
      const c = compareValues(entryValue(tb.lookup(tb.rootKey)!), entryValue(te.lookup(te.rootKey)!))
      if (c === 0) tally.same++
      else if (c < 0) tally.bucketed_worse++
      else tally.bucketed_BETTER++
    }
    console.log(`${file}  ${label.padEnd(26)} ${DRAWS} positions  same ${tally.same}  bucketed worse ${tally.bucketed_worse}  bucketed BETTER ${tally.bucketed_BETTER}`)
  }
}
