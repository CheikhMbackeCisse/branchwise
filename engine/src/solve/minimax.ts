/**
 * Plain exhaustive minimax over a Game: no table, no pruning, no ordering.
 * The reference the backward induction table is checked against
 * (requirement 10, property 1). Exported to tests only; exponential.
 */
import type { Game } from '../../types'
import { FRONTIER, RUIN, WIN, compareValues, type Value } from './value'

export function minimax<S>(game: Game<S>, s: S): Value {
  const t = game.step(s)
  if (game.isGoal(s)) return { o: WIN, d: 0, sc: 0 }
  if (t >= game.horizon) return { o: FRONTIER, d: 0, sc: game.evaluate(s) }
  let best: Value | null = null
  const nu = game.userMoves(s).length
  const na = game.adversaryMoves(s).length
  for (let u = 0; u < nu; u++) {
    let worst: Value | null = null
    for (let a = 0; a < na; a++) {
      for (const tr of game.next(s, u, a)) {
        let v: Value
        if (tr.kind === 'goal') v = { o: WIN, d: 1, sc: 0 }
        else if (tr.kind === 'ruin') v = { o: RUIN, d: 1, sc: 0 }
        else {
          const c = minimax(game, tr.next)
          v = { o: c.o, d: c.d + 1, sc: c.o === FRONTIER ? c.sc : 0 }
        }
        if (worst === null || compareValues(v, worst) < 0) worst = v
      }
    }
    if (best === null || compareValues(worst!, best) > 0) best = worst
  }
  return best!
}
