/**
 * The user's own strategy, replayed by the engine (the worker's refute
 * message).
 *
 * Against the declared limits it is either refuted, with the first step some
 * allowed line defeats it, or it holds, which is a guarantee for that strategy
 * and is drawn as one. Its favourable reading is a projection: one scenario
 * in which no shock fires. It is drawn in grey, labelled a projection, and
 * never called proved, guaranteed or certain.
 */
import type { ReactElement } from 'react'
import type { LoadedDomain, Strategy } from '../../../engine/types'
import { moveLabel, shockLabel } from '../domain/view'
import type { Replay } from '../engine/protocol'
import { fig, unitAfter } from '../format'
import { templateLines } from './AnswerView'
import { Inputs } from './Inputs'
import { Traced } from './RuleRef'

function strategyLabel(domain: LoadedDomain, s: Strategy): string {
  return s.kind === 'hold' ? moveLabel(domain, s.move) : s.moves.map((m) => moveLabel(domain, m)).join(', then ')
}

export function RefutationView({ domain, strategy, replay }: { domain: LoadedDomain; strategy: Strategy; replay: Replay }): ReactElement {
  const file = domain.file
  const unit = file.step.unit
  const r = replay.result
  const name = strategyLabel(domain, strategy)

  if (r.kind !== 'refuted' && r.kind !== 'guaranteed') {
    return (
      <article className="answer">
        <h2 className="answer-heading">Your plan could not be tested.</h2>
        <p className="body-text">{r.kind === 'error' ? r.message : 'The engine returned no replay for it.'}</p>
      </article>
    )
  }

  const lines = templateLines(domain, r)
  const calm = replay.calm

  return (
    <article className="answer">
      <h2 className="answer-heading">{r.kind === 'refuted' ? 'Your plan fails inside your limits.' : 'Your plan holds inside your limits.'}</h2>
      <p className="body-text">
        Your plan: {name}{strategy.kind === 'hold' ? `, every ${unit}` : ''}.
      </p>

      <div className="verdicts">
        <div className="verdict">
          {r.kind === 'refuted' ? (
            <>
              <div className="verdict-figure">
                <span className="verdict-unit">{unit}</span>
                <Traced domain={domain} r={r.failsAt.refs[0]} className="mono headline plain">
                  {fig(r.failsAt)}
                </Traced>
              </div>
              <p className="verdict-caption">
                The first {unit} at which a line your limits allow defeats it.
                {r.adversaryMove.fire.length > 0 ? ` In that ${unit}: ${r.adversaryMove.fire.map((id) => shockLabel(domain, id)).join(', ')}.` : ''}
              </p>
            </>
          ) : (
            <>
              <div className="verdict-figure">
                <Traced domain={domain} r={r.steps.refs[0]} className="mono headline proved">
                  {fig(r.steps)}
                </Traced>
                <span className="verdict-unit">{unitAfter(file, r.steps)}</span>
              </div>
              <p className="verdict-caption">{r.readings.guaranteed.verdict}</p>
            </>
          )}
        </div>

        <div className="verdict verdict-second">
          {calm !== null ? (
            <>
              <div className="verdict-figure">
                <Traced domain={domain} r={calm.steps.refs[0]} className="mono headline projected">
                  {fig(calm.steps)}
                </Traced>
                <span className="verdict-unit verdict-unit-quiet">{unitAfter(file, calm.steps)}</span>
              </div>
              <p className="verdict-caption">Projection, your plan with nothing going wrong. {calm.verdict}</p>
            </>
          ) : replay.calmFailsAt !== null ? (
            <p className="verdict-caption">
              Projection: even with nothing going wrong, this plan does not get there. The replay stops in {unit}{' '}
              <Traced domain={domain} r={replay.calmFailsAt.refs[0]} className="mono">
                {fig(replay.calmFailsAt)}
              </Traced>
              .
            </p>
          ) : null}
        </div>
      </div>

      {lines.length > 0 && <p className="body-text">{lines.join(' ')}</p>}
      <Inputs file={file} assumptions={r.assumptions} />
      <p className="model-role">The engine replayed your plan against every line your limits allow. The sentences are the plain template; no language model wrote them.</p>
    </article>
  )
}
