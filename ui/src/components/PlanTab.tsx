/**
 * "The plan": the guaranteed reading of the proved plan, phase by phase.
 * Phases come from view/plan.ts; every figure is a snapshot field or a Figure
 * of the reading, written with formatFigure.
 */
import type { ReactElement } from 'react'
import type { LoadedDomain } from '../../../engine/types'
import { capitalise, fig, lowerFirst, money, stepUnit } from '../format'
import type { GuaranteedResult } from '../model/conversation'
import { planView, type Phase, type PhaseKind } from '../view/plan'
import { Traced } from './RuleRef'

const BAR_WORD: Record<PhaseKind, string> = {
  build: 'buffer',
  rebuild: 'rebuild',
  pay: 'pay down',
  shock: 'shock',
  goal: 'free',
}

function span(p: Phase): string {
  return p.from === p.to ? String(p.from) : `${p.from} to ${p.to}`
}

export function PlanTab({ domain, result }: { domain: LoadedDomain; result: GuaranteedResult }): ReactElement {
  const file = domain.file
  const g = result.readings.guaranteed
  const view = planView(g, result.assumptions, file)
  const last = view.phases.length - 1
  const reserveField = file.readout.tight_point.of
  const reserveLabel = file.position_schema[reserveField]?.label ?? reserveField

  return (
    <div className="plan">
      <div className="plan-head">
        <Traced domain={domain} r={result.steps.refs[0]} className="mono plan-figure">
          {fig(result.steps)}
        </Traced>
        <span className="plan-head-text">{stepUnit(file, result.steps.value)} at most, guaranteed</span>
      </div>

      <div className="bar" aria-hidden="true">
        {view.phases.map((p, i) => (
          <div
            key={`${p.from}`}
            className={`bar-seg bar-${p.kind}${i === 0 ? ' bar-first' : ''}${i === last ? ' bar-last' : ''}`}
            style={{ flex: p.to - p.from + 1 }}
          />
        ))}
      </div>
      <div className="bar-words" aria-hidden="true">
        {view.phases.map((p, i) => (
          <span key={`${p.from}`} className={`bar-word bar-word-${p.kind}${i === last && p.kind === 'goal' ? ' bar-word-end' : ''}`} style={{ flex: p.to - p.from + 1 }}>
            {BAR_WORD[p.kind]}
          </span>
        ))}
      </div>

      <ol className="plan-rows" aria-label={`The plan, ${file.step.unit} by ${file.step.unit}`}>
        {view.phases.map((p, i) => (
          <PlanRows key={p.from} domain={domain} phase={p} lowest={i === view.lowestAfter ? view.lowest : undefined} last={i === last} />
        ))}
      </ol>
      <p className="plan-caption">Figures on the right: {lowerFirst(reserveLabel)} at the end of each period.</p>

      <div className="plan-scope">
        <p className="plan-scope-text">{result.assumptions.scope}</p>
        <p className="plan-scope-seed">
          {g.label}. Seed <span className="mono">{result.seed}</span>.
        </p>
      </div>
    </div>
  )
}

function PlanRows({
  domain,
  phase,
  lowest,
  last,
}: {
  domain: LoadedDomain
  phase: Phase
  lowest: { label: string; figure: GuaranteedResult['tightest'] } | undefined
  last: boolean
}): ReactElement {
  const goal = phase.kind === 'goal'
  const shock = phase.kind === 'shock'
  const stepClass = goal ? 'row-step proved-text' : shock ? 'row-step shock-text' : 'row-step'
  const lowestAt = lowest?.figure.at
  const lowestIsLast = last && lowest !== undefined

  return (
    <>
      <li className={`row${last && !lowestIsLast ? ' row-last' : ''}`}>
        <span className={`mono ${stepClass}`}>{span(phase)}</span>
        <span className={goal ? 'row-label proved-text row-label-strong' : 'row-label'}>{phase.label}</span>
        {shock ? (
          <span className="row-value shock-text">{phase.absorbed === true ? 'absorbed' : 'not absorbed'}</span>
        ) : phase.reserve === null ? (
          <span />
        ) : (
          <Traced domain={domain} r={phase.reserve.ref} className={`mono row-value${goal ? ' proved-text' : ''}`}>
            {money(phase.reserve.value)}
          </Traced>
        )}
      </li>
      {lowest !== undefined && (
        <li className={`row${lowestIsLast ? ' row-last' : ''}`}>
          <span className="mono row-step shock-text">{lowestAt ?? ''}</span>
          <span className="row-label">{capitalise(lowest.label)}</span>
          <Traced domain={domain} r={lowest.figure.refs[0]} className="mono row-value">
            {fig(lowest.figure)}
          </Traced>
        </li>
      )}
    </>
  )
}
