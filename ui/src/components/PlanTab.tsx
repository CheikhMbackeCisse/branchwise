/**
 * "The plan": the guaranteed reading of the plan, phase by phase. For a
 * result with no guarantee it is the line that defeats the best plan.
 * Phases come from view/plan.ts; every figure is a snapshot field or a Figure
 * of the reading, written with formatFigure.
 */
import type { ReactElement } from 'react'
import type { Figure, LoadedDomain, Result } from '../../../engine/types'
import { capitalise, count, fig, lowerFirst, money, unitAfter } from '../format'
import { planView, type Phase, type PhaseKind } from '../view/plan'
import { Traced } from './RuleRef'

export type ResultWithReadings = Extract<Result, { kind: 'guaranteed' | 'not_guaranteed' }>

/**
 * Whether each phase's word fits under its own segment, as on the reference.
 * Layout only: a segment's share of the bar against the word's length, at
 * about 2% of the bar per character (a 400px bar, 12.5px type).
 */
function wordsFit(phases: readonly Phase[], words: Record<PhaseKind, string>): boolean {
  const total = phases.reduce((n, p) => n + p.to - p.from + 1, 0)
  if (phases.length > 6 || total === 0) return false
  return phases.every((p) => ((p.to - p.from + 1) * 100) / total >= 2 * words[p.kind].length + 2)
}

/** The kinds on the bar, in order of first appearance. Build and rebuild share a colour, so one entry. */
function legendKinds(phases: readonly Phase[]): PhaseKind[] {
  const out: PhaseKind[] = []
  for (const p of phases) {
    const k = p.kind === 'rebuild' && out.includes('build') ? 'build' : p.kind
    if (!out.includes(k)) out.push(k)
  }
  return out
}

function span(p: Phase): string {
  return p.from === p.to ? count(p.from) : `${count(p.from)} to ${count(p.to)}`
}

export function PlanTab({ domain, result }: { domain: LoadedDomain; result: ResultWithReadings }): ReactElement {
  const file = domain.file
  const g = result.readings.guaranteed
  const proved = result.kind === 'guaranteed'
  const view = planView(g, result.assumptions, file)
  const last = view.phases.length - 1
  const reserveField = file.readout.tight_point.of
  const reserveSpec = file.position_schema[reserveField]
  const reserveLabel = reserveSpec?.label ?? reserveField
  const reserveText = (v: number) => (reserveSpec?.type === 'money' ? money(v) : count(v))
  const goalWord = lowerFirst(file.goal.label)
  const barWord: Record<PhaseKind, string> = {
    build: 'build up',
    rebuild: 'rebuild',
    pay: 'draw down',
    shock: 'shock',
    goal: goalWord,
  }

  return (
    <div className="plan">
      <div className="plan-head">
        <Traced domain={domain} r={g.steps.refs[0]} className={`mono plan-figure${proved ? ' proved' : ''}`}>
          {fig(g.steps)}
        </Traced>
        <span className="plan-head-text">
          {unitAfter(file, g.steps)}
          {proved ? ' at most, guaranteed' : ', the line that defeats the best plan'}
        </span>
      </div>
      {!proved && <p className="plan-verdict">{g.verdict}</p>}

      <div className="bar" aria-hidden="true">
        {view.phases.map((p, i) => (
          <div
            key={p.from}
            className={`bar-seg bar-${p.kind}${i === 0 ? ' bar-first' : ''}${i === last ? ' bar-last' : ''}`}
            style={{ flex: p.to - p.from + 1 }}
          />
        ))}
      </div>
      {wordsFit(view.phases, barWord) ? (
        <div className="bar-words" aria-hidden="true">
          {view.phases.map((p, i) => (
            <span key={p.from} className={`bar-word bar-word-${p.kind}${i === last && p.kind === 'goal' ? ' bar-word-end' : ''}`} style={{ flex: p.to - p.from + 1 }}>
              {barWord[p.kind]}
            </span>
          ))}
        </div>
      ) : (
        <ul className="bar-legend" aria-hidden="true">
          {legendKinds(view.phases).map((k) => (
            <li key={k} className={`bar-word-${k}`}>
              <span className={`square square-${k === 'rebuild' ? 'build' : k}`} />
              {barWord[k]}
            </li>
          ))}
        </ul>
      )}

      <ol className="plan-rows" aria-label={`The plan, ${file.step.unit} by ${file.step.unit}`}>
        {view.phases.map((p, i) => (
          <PlanRows
            key={p.from}
            domain={domain}
            phase={p}
            reserveText={reserveText}
            lowest={i === view.lowestAfter ? view.lowest : undefined}
            last={i === last}
          />
        ))}
      </ol>
      <p className="plan-caption">
        {capitalise(file.step.unit)} numbers on the left. Figures on the right: {lowerFirst(reserveLabel)} at the end of each period.
      </p>

      <div className="plan-scope">
        <p className="plan-scope-text">{result.assumptions.scope}</p>
        <p className="plan-scope-seed">
          {g.label}. Seed <span className="mono">{count(result.seed)}</span>.
        </p>
      </div>
    </div>
  )
}

function PlanRows({
  domain,
  phase,
  reserveText,
  lowest,
  last,
}: {
  domain: LoadedDomain
  phase: Phase
  reserveText: (v: number) => string
  lowest: { label: string; figure: Figure } | undefined
  last: boolean
}): ReactElement {
  const goal = phase.kind === 'goal'
  const shock = phase.kind === 'shock'
  const stepClass = goal ? 'row-step proved-text' : shock ? 'row-step shock-text' : 'row-step'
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
            {reserveText(phase.reserve.value)}
          </Traced>
        )}
      </li>
      {lowest !== undefined && (
        <li className={`row${lowestIsLast ? ' row-last' : ''}`}>
          <span className="mono row-step shock-text">{lowest.figure.at === undefined ? '' : count(lowest.figure.at)}</span>
          <span className="row-label">{capitalise(lowest.label)}</span>
          <Traced domain={domain} r={lowest.figure.refs[0]} className="mono row-value">
            {fig(lowest.figure)}
          </Traced>
        </li>
      )}
    </>
  )
}
