// Diagnostic: what properties 5 and 6 actually exercise. npx tsx scripts/coverage-p5-p6.ts
import fc from 'fast-check'
import { accruedList, engineEntry, replayPaid, shippedDomains } from '../engine/__tests__/shipped'
import { positionFor } from '../engine/__tests__/generators/domains'

const engine = await engineEntry()
const { domain, target } = shippedDomains().map((d) => accruedList(engine, d.text, d.file)).find((x) => x !== null)!
const c: Record<string, number> = { cases: 0, replays: 0, goal: 0, ruin: 0, horizon: 0, p6compared: 0, p6skipped: 0, maxRatePct: 0 }
for (const [raw, pick, rise] of fc.sample(fc.tuple(positionFor(domain.file.position_schema), fc.nat(), fc.integer({ min: 1, max: 2000 })), { seed: 1, numRuns: 60 })) {
  c.cases!++
  const items = raw[target.list] as Record<string, unknown>[]
  for (const it of items) c.maxRatePct = Math.max(c.maxRatePct!, (it[target.rate] as number) * 100)
  const i = pick % items.length
  const current = Math.round((items[i]![target.rate] as number) * 10000)
  const next = Math.min(current + rise, 3000)
  const low = engine.parsePosition(domain, raw)
  const lm = engine.compile(domain, low, engine.defaultShocks(domain))
  const high = engine.parsePosition(domain, { ...raw, [target.list]: items.map((it, k) => (k === i ? { ...it, [target.rate]: next / 10000 } : it)) })
  const hm = engine.compile(domain, high, engine.defaultShocks(domain))
  for (let u = 0; u < lm.exact.userMoves(lm.exact.initial).length; u++) {
    for (const r of ['favourable', 'typical'] as const) {
      const a = replayPaid(lm, low, target, u, r)
      const b = replayPaid(hm, high, target, u, r)
      c.replays!++
      c[a.outcome]!++
      if (next === current) c.p6skipped!++
      else if (a.outcome === 'goal' && b.outcome === 'goal') c.p6compared!++
    }
  }
}
console.log(c)
