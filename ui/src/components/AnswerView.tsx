/**
 * One engine result in the conversation.
 *
 * The heading is the domain's verdict sentence, or a fixed sentence for a
 * result with no guarantee. The figures are fields of the result, written
 * with formatFigure. The paragraph is the model's prose when the guard passed
 * it, otherwise the plain template from llm/prose.ts. Only the guaranteed
 * reading is drawn in the proved colour, and only it is called a guarantee.
 */
import type { ReactElement } from 'react'
import type { LoadedDomain, Reading, ReadingName, Result } from '../../../engine/types'
import { renderTemplate } from '../llm/prose'
import { FMT, capitalise, count, fig, unitAfter } from '../format'
import { Inputs } from './Inputs'
import { ReserveChart } from './ReserveChart'
import { Traced } from './RuleRef'

export interface AnswerProse {
  readonly source: 'model' | 'template'
  /** The model's guarded prose. Ignored when source is 'template'. */
  readonly text: string
  /** One line when the template stands in for the model. */
  readonly note?: string | undefined
}

export interface AnswerViewProps {
  readonly domain: LoadedDomain
  readonly result: Result
  /** Which reading the chart follows. The guaranteed reading always leads the figures. */
  readonly stance: ReadingName
  readonly prose: AnswerProse
  readonly fromSample: boolean
  /** Under 900px: shortcuts that open the full screen panel at a tab. */
  readonly shortcuts?: readonly { id: string; label: string }[] | undefined
  readonly onShortcut?: ((id: string) => void) | undefined
}

/** The template's sentences, minus the scope sentence, which is drawn next to the inputs. */
export function templateLines(domain: LoadedDomain, result: Result): string[] {
  const text = renderTemplate(result, { ...FMT, tightPointLabel: capitalise(domain.file.readout.tight_point.label) })
  const scope = result.kind === 'error' ? null : result.assumptions.scope
  return text.split('\n').filter((l) => l !== scope)
}

function Figure({ domain, r, tone }: { domain: LoadedDomain; r: Reading; tone: 'proved' | 'plain' | 'projected' }): ReactElement {
  const unit = unitAfter(domain.file, r.steps)
  return (
    <div className="verdict-figure">
      <Traced domain={domain} r={r.steps.refs[0]} className={`mono headline ${tone}`}>
        {fig(r.steps)}
      </Traced>
      {unit !== '' && <span className={`verdict-unit${tone === 'projected' ? ' verdict-unit-quiet' : ''}`}>{unit}</span>}
    </div>
  )
}

export function AnswerView({ domain, result, stance, prose, fromSample, shortcuts, onShortcut }: AnswerViewProps): ReactElement {
  const file = domain.file

  if (result.kind === 'error') {
    return (
      <article className="answer">
        <h2 className="answer-heading">The engine could not solve this.</h2>
        <p className="body-text">{result.message}</p>
      </article>
    )
  }

  const lines = templateLines(domain, result)
  const paragraph = prose.source === 'model' && prose.text !== '' ? prose.text : lines.slice(1).join(' ')

  let heading: string
  let figures: ReactElement | null = null
  let chart: ReactElement | null = null

  if (result.kind === 'guaranteed' || result.kind === 'not_guaranteed') {
    const g = result.readings.guaranteed
    const t = result.readings[stance === 'guaranteed' ? 'typical' : stance]
    heading = result.kind === 'guaranteed' ? g.verdict : 'No guarantee exists inside the limits you declared.'
    figures = (
      <div className="verdicts">
        <div className="verdict">
          <Figure domain={domain} r={g} tone={result.kind === 'guaranteed' ? 'proved' : 'plain'} />
          <p className="verdict-caption">{result.kind === 'guaranteed' ? `${g.label}.` : g.verdict}</p>
        </div>
        <div className="verdict verdict-second">
          <Figure domain={domain} r={t} tone="projected" />
          <p className="verdict-caption">Projection. {t.verdict}</p>
        </div>
      </div>
    )
    chart = <ReserveChart reading={result.readings[stance]} assumptions={result.assumptions} file={file} />
  } else if (result.kind === 'refuted') {
    heading = 'That plan fails inside your limits.'
    figures = (
      <div className="verdicts">
        <div className="verdict">
          <div className="verdict-figure">
            <span className="verdict-unit">{file.step.unit}</span>
            <Traced domain={domain} r={result.failsAt.refs[0]} className="mono headline plain">
              {fig(result.failsAt)}
            </Traced>
          </div>
          <p className="verdict-caption">The first {file.step.unit} at which some allowed line defeats it.</p>
        </div>
      </div>
    )
  } else {
    heading = 'No answer. This position is too large to solve here.'
    figures = (
      <p className="body-text">
        The table would pass the state cap. States counted: <span className="mono">{count(result.states)}</span>. This is neither a guarantee nor a defeat.
      </p>
    )
  }

  return (
    <article className="answer">
      <h2 className="answer-heading">{heading}</h2>
      {figures}
      {paragraph !== '' && <p className="body-text">{paragraph}</p>}
      {chart}
      <Inputs file={file} assumptions={result.assumptions} />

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
          ? 'The language model read your message and wrote the paragraph above. Every figure is the engine\u2019s and comes from the result object.'
          : fromSample
            ? 'A stored example, solved ahead of time by the same engine. The sentences are the plain template; no language model was called.'
            : 'The sentences are the plain template; no language model wrote them. Every figure is the engine\u2019s.'}
      </p>
    </article>
  )
}
