/**
 * The strategies the engine enumerated for this solve: every concrete move,
 * in declaration order, from assumptions.userMoves. The count is the length
 * of that list. Replaying each one as a refutation is task 9.1, not built yet,
 * so no strategy carries an outcome here.
 */
import type { ReactElement } from 'react'
import type { LoadedDomain, Result, UserMove } from '../../../engine/types'
import { moveLabel } from '../domain/view'
import { capitalise, count, countWord } from '../format'

function same(a: UserMove, b: UserMove): boolean {
  return a.id === b.id && JSON.stringify(a.params) === JSON.stringify(b.params)
}

export function StrategiesTab({
  domain,
  result,
  onTest,
  busy,
}: {
  domain: LoadedDomain
  result: Result
  /** Replays one strategy, held every step, against the declared limits. */
  onTest?: ((move: UserMove) => void) | undefined
  busy?: boolean
}): ReactElement {
  if (result.kind === 'error') return <p className="panel-empty">This solve stopped before it listed any strategy.</p>
  const moves = result.assumptions.userMoves
  const first = result.kind === 'guaranteed' ? result.plan.firstMove : result.kind === 'not_guaranteed' ? result.best.firstMove : null
  return (
    <div className="strategies">
      <p className="body-text">
        {capitalise(countWord(moves.length))} strategies, each a move the rules allow, as the engine listed them for this solve.
        {first !== null && ' The plan opens with the one marked.'}
        {onTest !== undefined && ' Test replays one of them, held every step, against every line your limits allow.'}
      </p>
      <ol className="plan-rows">
        {moves.map((m, i) => {
          const opens = first !== null && same(m, first)
          return (
            <li key={`${m.id}-${i}`} className={`row${i === moves.length - 1 ? ' row-last' : ''}`}>
              <span className="mono row-step">{count(i + 1)}</span>
              <span className={opens ? 'row-label row-label-strong' : 'row-label'}>{moveLabel(domain, m)}</span>
              <span className="row-value">
                {opens && <span className="square square-proved" aria-label="The plan opens with this strategy" />}
                {onTest !== undefined && (
                  <button type="button" className="link-btn" disabled={busy === true} onClick={() => onTest(m)} aria-label={`Test this plan: ${moveLabel(domain, m)}`}>
                    Test
                  </button>
                )}
              </span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
