/**
 * Requirement 10, property 1. The table solved by backward induction gives
 * every state the same outcome and distance as plain exhaustive minimax over
 * the same game, for every generated game and every move ordering.
 */
import fc from 'fast-check'
import { afterAll, describe, it } from 'vitest'
import { solveGame } from '../../src/solve/table'
import { minimax } from '../../src/solve/minimax'
import { OUTCOME_NAMES, entryValue, sameValue, type Value } from '../../src/solve/value'
import { buildGame, gameSpec } from '../generators/games'
import { domainCase } from '../generators/domains'
import { NUM_RUNS, DOMAIN_RUNS } from '../runs'

/** What the run covered, printed once at the end so a reader can see it ran. */
const tally = {
  abstract: { games: 0, states: 0, ordered: 0, shuffled: 0, wins: 0, ruins: 0, frontiers: 0 },
  domains: { games: 0, states: 0 },
  passed: { abstract: false, domains: false },
}
const n = (x: number, w = 7) => x.toLocaleString('en-US').padStart(w)

afterAll(() => {
  const a = tally.abstract
  const d = tally.domains
  const ok = tally.passed.abstract && tally.passed.domains
  // process.stdout, not console.log: vitest swallows console output of a
  // passing file in some reporters, and this summary is meant to be seen.
  process.stdout.write(
    [
      '',
      'Property 1  backward induction table equals exhaustive minimax',
      '  checked on every stored state: outcome, distance, frontier score',
      '',
      '  abstract games     ' + n(a.games) + ' games ' + n(a.states) + ' states',
      '    user move order    seeded permutation, a new seed per game',
      '    adversary order    declared ' + n(a.ordered, 4) + ' games, shuffled ' + n(a.shuffled, 4) + ' games',
      '    outcomes           win ' + n(a.wins, 5) + '  ruin ' + n(a.ruins, 5) + '  frontier ' + n(a.frontiers, 5),
      '  generated domains  ' + n(d.games) + ' games ' + n(d.states) + ' states',
      '',
      ok
        ? '  result             every state matched'
        : '  result             FAILED, see the counterexample above (counts are up to the failure)',
      '',
    ].join('\n') + '\n',
  )
})

/** Both sides in the same words, so a failure reads without decoding. */
const show = (v: Value) =>
  `${OUTCOME_NAMES[v.o] ?? `outcome code ${v.o}`} in ${v.d} step${v.d === 1 ? '' : 's'}${OUTCOME_NAMES[v.o] === 'frontier' ? `, score ${v.sc}` : ''}`
const mismatch = (key: string, table: Value, ref: Value) =>
  `state ${key}: table says ${show(table)}, minimax says ${show(ref)}`

describe('table equals minimax', () => {
  it('on abstract games, for every seed and both adversary orders', () => {
    fc.assert(
      fc.property(gameSpec, fc.nat(), fc.boolean(), (spec, seed, seeded) => {
        const game = buildGame(spec)
        const table = solveGame(game, { seed, seededAdversaryOrder: seeded })
        tally.abstract.games++
        if (seeded) tally.abstract.shuffled++
        else tally.abstract.ordered++
        for (let i = 0; i < table.size; i++) {
          const e = table.entry(i)
          const ref = minimax(game, game.decode(e.key))
          tally.abstract.states++
          if (e.outcome === 'win') tally.abstract.wins++
          else if (e.outcome === 'ruin') tally.abstract.ruins++
          else tally.abstract.frontiers++
          if (!sameValue(entryValue(e), ref)) {
            throw new Error(mismatch(e.key, entryValue(e), ref))
          }
        }
      }),
      { numRuns: NUM_RUNS },
    )
    tally.passed.abstract = true
  })

  it('on generated domains', () => {
    fc.assert(
      fc.property(domainCase, fc.nat(), (c, seed) => {
        const game = c.model().game
        const table = solveGame(game, { seed })
        tally.domains.games++
        for (let i = 0; i < table.size; i++) {
          const e = table.entry(i)
          const ref = minimax(game, game.decode(e.key))
          tally.domains.states++
          if (!sameValue(entryValue(e), ref)) {
            throw new Error(mismatch(e.key, entryValue(e), ref))
          }
        }
      }),
      { numRuns: DOMAIN_RUNS },
    )
    tally.passed.domains = true
  })
})
