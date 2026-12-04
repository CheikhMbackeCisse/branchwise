import type { LoadedDomain, Reading, ReadingName, Result } from '../../../engine/types'
import { DEFAULT_MAX_STATES } from '../../../engine/types'
import { formatByType, formatFigure, groupInt } from '../domain/format'
import { figureText, moveLabel, pathLabel, shockLabel, splitSentence, unitWord } from '../domain/view'
import { extreme, series, startValue, traceFor } from '../state/plan'
import type { TabId } from '../state/types'
import { LineChart, RefLink } from './Parts'

export interface ResultViewProps {
  readonly result: Result
  readonly domain: LoadedDomain
  readonly stance: ReadingName
  readonly proseText: string | null
  readonly onOpenTab: (tab: TabId, line?: number) => void
}

const ORDER: readonly ReadingName[] = ['guaranteed', 'typical', 'favourable']

function pluralWord(domain: LoadedDomain): string {
  return `${domain.file.step.unit}s`
}

function ReadingColumn({ r, domain, onOpen }: { r: Reading; domain: LoadedDomain; onOpen: (line: number) => void }) {
  const isGuarantee = r.kind === 'guarantee'
  const colour = isGuarantee && r.outcome === 'win' ? 'var(--teal-text)' : isGuarantee ? '#15201B' : '#5B6B64'
  return (
    <div>
      <div className="name">{r.label}</div>
      <div className="kind">{isGuarantee ? 'Holds against every line the limits allow.' : 'One scenario. A projection.'}</div>
      <div className="figure">
        {r.stepsBound === 'at_most' && <span style={{ fontSize: 15.5 }}>at most</span>}
        <span className="headline" style={{ color: colour }}>{formatFigure(r.steps)}</span>
        <span className="unit" style={{ color: isGuarantee ? '#15201B' : '#5B6B64' }}>{unitWord(domain, r.steps)}</span>
      </div>
      <p className="verdict">
        {r.verdict} <RefLink domain={domain} refv={r.ref} onOpen={onOpen} />
      </p>
    </div>
  )
}

function Facts({ result, domain }: { result: Exclude<Result, { kind: 'error' }>; domain: LoadedDomain }) {
  const pos = result.assumptions.position
  const schema = domain.file.position_schema
  const scalars = Object.entries(schema).filter(([, s]) => s.type !== 'list')
  const lists = Object.entries(schema).filter(([, s]) => s.type === 'list')
  return (
    <div style={{ marginBottom: 16 }}>
      <h3 style={{ fontSize: 15.5, fontWeight: 600, marginBottom: 9 }}>What I am solving with</h3>
      <div className="facts">
        {scalars.map(([name, spec]) => {
          const v = pos[name]
          return (
            <div key={name}>
              <div className="k">{spec.label}</div>
              <div className="v mono">{v === undefined || Array.isArray(v) ? '' : formatByType(spec.type, v)}</div>
            </div>
          )
        })}
      </div>
      {lists.map(([name, spec]) => {
        if (spec.type !== 'list') return null
        const rows = pos[name]
        if (!Array.isArray(rows)) return null
        const cols = Object.entries(spec.item)
        return (
          <div key={name} className="scroll" style={{ overflowX: 'auto', marginTop: 12 }}>
            <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 14.5 }}>
              <caption style={{ textAlign: 'left', fontSize: 13.5, color: '#5B6B64', paddingBottom: 4 }}>{spec.label}</caption>
              <thead>
                <tr>
                  {cols.map(([k, f]) => (
                    <th key={k} style={{ textAlign: 'left', fontWeight: 500, fontSize: 13.5, color: '#5B6B64', padding: '4px 12px 4px 0', borderBottom: '1px solid var(--line)' }}>{f.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={i}>
                    {cols.map(([k, f]) => (
                      <td key={k} className={f.type === 'text' ? '' : 'mono'} style={{ padding: '6px 12px 6px 0', borderBottom: '1px solid var(--rule)' }}>
                        {formatByType(f.type, row[k])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      })}
      <ShockLine result={result} domain={domain} />
    </div>
  )
}

function ShockLine({ result, domain }: { result: Exclude<Result, { kind: 'error' }>; domain: LoadedDomain }) {
  const active = result.assumptions.shocks.filter((s) => s.times > 0)
  return (
    <p className="secondary" style={{ marginTop: 9, display: 'flex', alignItems: 'baseline' }}>
      <span className="sq orange" style={{ position: 'relative', top: -1 }} />
      <span>
        {active.length === 0
          ? 'No shock is allowed in this solve.'
          : `Shocks allowed: ${active.map((s) => `${shockLabel(domain, s.id)} (${s.times} at most)`).join(', ')}.`}
      </span>
    </p>
  )
}

export function ResultView({ result, domain, stance, proseText, onOpenTab }: ResultViewProps) {
  const openRule = (line: number) => onOpenTab('rules', line)

  if (result.kind === 'error') {
    return (
      <div className="msg">
        <h2 className="answer">The solve stopped.</h2>
        <p>{result.message}</p>
      </div>
    )
  }

  if (result.kind === 'unresolved') {
    return (
      <div className="msg">
        <h2 className="answer">This position is too large to solve here.</h2>
        <p style={{ marginBottom: 12 }}>
          The table would hold {groupInt(result.states)} states, over the cap of {groupInt(DEFAULT_MAX_STATES)}. This is neither a guarantee nor a defeat. A coarser bucket or a shorter horizon would let it finish.
        </p>
        <Facts result={result} domain={domain} />
        <Scope result={result} onOpenTab={onOpenTab} />
      </div>
    )
  }

  if (result.kind === 'refuted') {
    return (
      <div className="msg">
        <h2 className="answer">That strategy fails.</h2>
        <p style={{ marginBottom: 12 }}>It fails at step {formatFigure(result.failsAt)}.</p>
        <Scope result={result} onOpenTab={onOpenTab} />
      </div>
    )
  }

  const guaranteed = result.readings.guaranteed
  const { head, rest } = splitSentence(guaranteed.verdict)
  const tp = domain.file.readout.tight_point
  const trace = traceFor(result, stance)
  const pts = trace === null ? [] : series(trace, tp.of, startValue(domain, result.assumptions.position, tp.of))
  const low = extreme(pts, tp.take)
  const first = result.kind === 'guaranteed' ? result.plan.firstMove : result.best.firstMove

  return (
    <div className="msg">
      <h2 className="answer">{head}</h2>
      {result.kind === 'guaranteed' && (
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 10 }}>
          <span style={{ fontSize: 16 }}>at most</span>
          <span className="headline" style={{ color: 'var(--teal-text)' }}>{formatFigure(result.steps)}</span>
          <span style={{ fontSize: 16 }}>{unitWord(domain, result.steps)}</span>
        </div>
      )}
      {rest !== '' && <p style={{ marginBottom: 12 }}>{rest}</p>}

      <div className="readings">
        {ORDER.map((n) => (
          <ReadingColumn key={n} r={result.readings[n]} domain={domain} onOpen={openRule} />
        ))}
      </div>

      <p style={{ marginBottom: 14 }}>
        {proseText ?? templateProse(result, domain, first, low?.value, low?.step, tp.label)}{' '}
        {low !== undefined && result.kind === 'guaranteed' && <RefLink domain={domain} refv={result.tightest.refs[0]} onOpen={openRule} />}
      </p>

      {trace !== null && pts.length > 1 && (
        <LineChart
          points={pts}
          take={tp.take}
          label={`${pathLabel(domain, tp.of)} along the ${stance === 'guaranteed' ? (result.kind === 'guaranteed' ? 'guaranteed line' : 'line that defeats the best plan') : 'projected line'}`}
          stepWord={domain.file.step.unit}
        />
      )}

      <Facts result={result} domain={domain} />
      <Scope result={result} onOpenTab={onOpenTab} />
      <p style={{ margin: '12px 0 0' }} className="secondary">
        The plan is open on the right. {pluralWord(domain) === '' ? '' : ''}
        <button type="button" className="linkbtn" onClick={() => onOpenTab('plan')}>Open the plan</button>
      </p>
    </div>
  )
}

function Scope({ result, onOpenTab }: { result: Exclude<Result, { kind: 'error' }>; onOpenTab: (t: TabId) => void }) {
  return (
    <p className="secondary" style={{ margin: '12px 0 0', paddingTop: 12, borderTop: '1px solid var(--rule)' }}>
      {result.assumptions.scope}{' '}
      <button type="button" className="linkbtn" onClick={() => onOpenTab('assumptions')}>See the assumptions</button>
    </p>
  )
}

/** The plain rendering: sentences built from the result's own fields and the domain's own words. */
function templateProse(
  result: Extract<Result, { kind: 'guaranteed' | 'not_guaranteed' }>,
  domain: LoadedDomain,
  first: { id: string; params: Readonly<Record<string, number>> },
  lowValue: number | undefined,
  lowStep: number | undefined,
  tightLabel: string,
): string {
  const move = moveLabel(domain, first)
  const low = lowValue === undefined ? '' : ` Along that line, ${tightLabel} is ${groupInt(lowValue)} at its lowest, at step ${lowStep}.`
  if (result.kind === 'guaranteed') return `The first move is: ${move}.${low}`
  return `The best plan starts with: ${move}. One line of play defeats it, and it is drawn below.${low}`
}

export { figureText }
