/**
 * One answer in the conversation. The heading and the paragraph are the
 * model's (or the template's). Every figure is read from the result object
 * and written with formatFigure. The guarantee is drawn in teal text with its
 * scope beside it; the user's plan is a projection and its failure point.
 */
import type { ReactElement } from 'react'
import type { LoadedDomain } from '../../../engine/types'
import { fig, stepUnit } from '../format'
import type { Answer, AnswerProse } from '../model/conversation'
import { Inputs } from './Inputs'
import { ReserveChart } from './ReserveChart'
import { RuleRef, Traced } from './RuleRef'

export interface AnswerViewProps {
  readonly domain: LoadedDomain
  readonly answer: Answer
  readonly prose: AnswerProse
  /** Under 900px: shortcuts that open the full screen panel at a tab. */
  readonly shortcuts?: readonly { id: string; label: string }[]
  readonly onShortcut?: (id: string) => void
}

export function AnswerView({ domain, answer, prose, shortcuts, onShortcut }: AnswerViewProps): ReactElement {
  const file = domain.file
  const proved = answer.proved
  const g = proved.readings.guaranteed
  const mine = answer.yourPlan

  return (
    <article className="answer">
      <h2 className="answer-heading">{prose.heading}</h2>

      <div className="verdicts">
        <div className="verdict">
          <div className="verdict-figure">
            <Traced domain={domain} r={proved.steps.refs[0]} className="mono headline proved">
              {fig(proved.steps)}
            </Traced>
            <span className="verdict-unit">{stepUnit(file, proved.steps.value)}</span>
          </div>
          <p className="verdict-caption">{g.verdict}</p>
        </div>
        {mine !== undefined && (
          <div className="verdict verdict-second">
            <div className="verdict-figure">
              <Traced domain={domain} r={mine.calm.steps.refs[0]} className="mono headline projected">
                {fig(mine.calm.steps)}
              </Traced>
              <span className="verdict-unit verdict-unit-quiet">{stepUnit(file, mine.calm.steps.value)}</span>
            </div>
            <p className="verdict-caption">
              Your plan, projected with nothing going wrong. It breaks in {file.step.unit}{' '}
              <Traced domain={domain} r={mine.refuted.failsAt.refs[0]} className="mono">
                {fig(mine.refuted.failsAt)}
              </Traced>
              .
            </p>
          </div>
        )}
      </div>

      <p className="body-text">
        {prose.body.map((s, i) => (typeof s === 'string' ? <span key={i}>{s}</span> : <RuleRef key={i} domain={domain} r={s.ref} />))}
      </p>

      <ReserveChart reading={g} assumptions={proved.assumptions} file={file} />

      <Inputs file={file} assumptions={proved.assumptions} />

      {shortcuts !== undefined && shortcuts.length > 0 && (
        <div className="shortcuts">
          {shortcuts.map((s) => (
            <button key={s.id} type="button" className="btn btn-chip" onClick={() => onShortcut?.(s.id)}>
              {s.label}
            </button>
          ))}
        </div>
      )}

      {prose.note !== undefined && <p className="note">{prose.note}</p>}
      <p className="model-role">
        {prose.source === 'model'
          ? 'The language model read your message and wrote these sentences. Every figure is the engine\u2019s, and each one links to the rule that made it.'
          : 'These sentences are the plain template; the language model wrote none of them. Every figure is the engine\u2019s.'}
      </p>
    </article>
  )
}
