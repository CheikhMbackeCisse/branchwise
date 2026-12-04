import { useEffect, useRef } from 'react'
import type { LoadedDomain, ReadingName, Result } from '../../../engine/types'
import { READING_NAMES } from '../../../engine/types'
import { bpToPercent, formatByType, formatFigure, groupInt } from '../domain/format'
import { moveLabel, pathLabel, shockLabel, unitWord } from '../domain/view'
import { groupTrace, rangeText, traceFor } from '../state/plan'
import type { Run } from '../state/plan'
import { RefLink } from './Parts'

interface Common {
  readonly result: Result | null
  readonly domain: LoadedDomain | undefined
  readonly seed: number | null
  readonly onOpenRule: (line: number) => void
}

function Empty({ text }: { text: string }) {
  return <p className="secondary">{text}</p>
}

function endRowLabel(domain: LoadedDomain, end: 'win' | 'ruin' | 'frontier'): string {
  if (end === 'win') return domain.file.goal.label
  if (end === 'ruin') return domain.file.ruin.label
  return 'Time is up, goal not reached'
}

export function PlanTab({ result, domain, stance, onOpenRule }: Common & { stance: ReadingName }) {
  if (result === null || domain === undefined) return <Empty text="Nothing is solved yet. The plan appears here once you confirm a position." />
  if (result.kind !== 'guaranteed' && result.kind !== 'not_guaranteed') {
    return <Empty text="This answer has no plan to show. The reason is in the conversation." />
  }
  const reading = result.readings[stance]
  const trace = traceFor(result, stance)!
  const runs = groupTrace(trace)
  const tp = domain.file.readout.tight_point
  const tpSpec = domain.file.position_schema[tp.of]
  const fmt = (v: number | undefined) => (v === undefined ? '' : tpSpec !== undefined && tpSpec.type !== 'list' ? formatByType(tpSpec.type, v) : groupInt(v))
  const isGuarantee = reading.kind === 'guarantee'
  const defeats = result.kind === 'not_guaranteed' && stance === 'guaranteed'
  const total = trace.steps.length
  const lastStep = trace.steps[trace.steps.length - 1]

  return (
    <div>
      <p className="secondary" style={{ marginBottom: 8 }}>
        {defeats ? 'The line that defeats the best plan' : reading.label}
        {!isGuarantee && ', a projection'}
      </p>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 6, flexWrap: 'wrap' }}>
        {reading.stepsBound === 'at_most' && <span style={{ fontSize: 15.5 }}>at most</span>}
        <span className="headline panelsize" style={{ color: isGuarantee && reading.outcome === 'win' ? 'var(--teal-text)' : isGuarantee ? '#15201B' : '#5B6B64' }}>
          {formatFigure(reading.steps)}
        </span>
        <span style={{ fontSize: 15.5, color: '#283630' }}>
          {unitWord(domain, reading.steps)}
          {isGuarantee && reading.outcome === 'win' ? ', guaranteed' : ''}
        </span>
      </div>
      <p className="secondary" style={{ marginBottom: 18 }}>
        {reading.verdict} <RefLink domain={domain} refv={reading.ref} onOpen={onOpenRule} />
      </p>

      <div className="bar" aria-hidden="true">
        {trace.steps.map((s) => {
          const cls = s.adversaryMove.fire.length > 0 ? 'shock' : s === lastStep && trace.end === 'win' ? 'goal' : ''
          return <div key={s.step} className={cls} style={{ flex: 1 }} />
        })}
      </div>
      <div className="legend">
        <span><span className="sq navy" />a step with no shock starting</span>
        <span><span className="sq orange" />a shock starts</span>
        {trace.end === 'win' && <span><span className="sq teal" />the goal is reached</span>}
        <span className="mono" style={{ marginLeft: 'auto' }}>{total} {domain.file.step.unit}{total === 1 ? '' : 's'} shown</span>
      </div>

      <div className="prow" style={{ borderTop: 0, padding: '0 0 6px' }}>
        <span className="caption">{domain.file.step.unit}</span>
        <span className="caption">What happens</span>
        <span className="caption">{pathLabel(domain, tp.of)}</span>
      </div>
      {runs.map((r: Run) => {
        const shock = r.fire.length > 0
        return (
          <div key={r.from} className={`prow${shock ? ' shock' : ''}`}>
            <span className="when mono">{rangeText(r)}</span>
            <span className="what">
              {moveLabel(domain, r.move)}
              {shock && <span style={{ color: 'var(--orange-text)' }}>{`. ${r.fire.map((f) => shockLabel(domain, f)).join(', ')}.`}</span>}
            </span>
            <span className="val mono">{fmt(r.last.after.fields[tp.of])}</span>
          </div>
        )
      })}
      {lastStep !== undefined && (
        <div className="prow end">
          <span className="when mono">{lastStep.step}</span>
          <span className="what">{endRowLabel(domain, trace.end)}</span>
          <span className="val mono" />
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginTop: 22, paddingTop: 16, borderTop: '1px solid var(--rule)' }}>
        <span className="secondary">
          {tp.label} <RefLink domain={domain} refv={reading.tightest.refs[0]} onOpen={onOpenRule} />
        </span>
        <span className="mono" style={{ fontSize: 19, fontWeight: 600, color: 'var(--navy)' }}>{fmt(reading.tightest.value)}</span>
      </div>
      {reading.tightest.at !== undefined && <p className="caption" style={{ textAlign: 'right' }}>at step {reading.tightest.at}</p>}
    </div>
  )
}

export function ReadingsTab({ result, domain, onOpenRule }: Common) {
  if (result === null || domain === undefined) return <Empty text="Nothing is solved yet." />
  if (result.kind !== 'guaranteed' && result.kind !== 'not_guaranteed') return <Empty text="This answer has no readings." />
  return (
    <div>
      <p className="secondary" style={{ marginBottom: 14 }}>
        The same plan, read three ways. Only the guaranteed reading is a guarantee. The other two replay one scenario each and are projections.
      </p>
      {(['guaranteed', 'typical', 'favourable'] as const).map((n) => {
        const r = result.readings[n]
        const g = r.kind === 'guarantee'
        return (
          <div key={n} style={{ padding: '14px 0', borderTop: '1px solid var(--rule)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'baseline' }}>
              <span style={{ fontWeight: 600, fontSize: 15 }}>{r.label}</span>
              <span className="caption">{g ? 'guarantee' : 'projection'}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, margin: '8px 0 4px' }}>
              {r.stepsBound === 'at_most' && <span>at most</span>}
              <span className="mono" style={{ fontSize: 26, fontWeight: 600, letterSpacing: '-0.02em', color: g && r.outcome === 'win' ? 'var(--teal-text)' : g ? '#15201B' : '#5B6B64' }}>{formatFigure(r.steps)}</span>
              <span>{unitWord(domain, r.steps)}</span>
            </div>
            <p className="secondary">{r.verdict} <RefLink domain={domain} refv={r.ref} onOpen={onOpenRule} /></p>
            <p className="caption" style={{ marginTop: 4 }}>
              {domain.file.readout.tight_point.label}: <span className="mono">{formatFigure(r.tightest)}</span>
              {r.tightest.at !== undefined ? `, at step ${r.tightest.at}` : ''}
              {r.score !== undefined ? `. Score at the horizon: ${formatFigure(r.score)}` : ''}
            </p>
          </div>
        )
      })}
      <p className="caption" style={{ borderTop: '1px solid var(--rule)', paddingTop: 12 }}>
        {READING_NAMES.length} readings. The step count of the guaranteed reading is an upper bound, because the table is solved on rounded values.
      </p>
    </div>
  )
}

export function AssumptionsTab({ result, domain, seed, onOpenRule }: Common) {
  if (result === null || domain === undefined) return <Empty text="Nothing is solved yet. The assumptions of a solve are listed here." />
  if (result.kind === 'error') return <Empty text="This solve stopped before it produced assumptions." />
  const a = result.assumptions
  const unit = domain.file.step.unit
  const rows: [string, React.ReactNode][] = [
    ['Domain', `${a.domain}, version ${a.version}`],
    ['File digest', <span key="d" className="mono" style={{ fontSize: 13 }}>{a.domainDigest.slice(0, 16)}</span>],
    ['Horizon', `${a.horizon} ${unit}${a.horizon === 1 ? '' : 's'}`],
    ['Seed', <span key="s" className="mono">{seed ?? result.seed}</span>],
  ]
  return (
    <div>
      <p style={{ marginBottom: 14 }}>{a.scope}</p>
      <div className="kv" style={{ borderTop: '1px solid var(--rule)' }}>
        {rows.map(([k, v]) => (
          <div key={k} style={{ display: 'contents' }}>
            <span className="k">{k}</span>
            <span>{v}</span>
          </div>
        ))}
      </div>
      <div className="kv">
        <span className="k">Shocks declared</span>
        <span>
          {a.shocks.map((s) => (
            <span key={s.id} style={{ display: 'block', marginBottom: 6 }}>
              <span className="sq orange" />
              {shockLabel(domain, s.id)}: at most {s.times} {s.times === 1 ? 'time' : 'times'}, lasting {s.lasts} {unit}{s.lasts === 1 ? '' : 's'}, from step {s.from_step}
              {Object.entries(s.params).map(([k, v]) => {
                const p = domain.file.adversary.shocks.find((x) => x.id === s.id)?.params[k]
                return <span key={k} className="mono">{`, ${k.replace(/_/g, ' ')} ${p !== undefined && (p.type === 'rate' || p.type === 'fraction') ? bpToPercent(v) + '%' : groupInt(v)}`}</span>
              })}
              {' '}
              <RefLink domain={domain} refv={domain.refs[`adversary.shocks.${s.id}`]!} onOpen={onOpenRule} />
            </span>
          ))}
          {a.shocks.length === 0 && 'None'}
        </span>
      </div>
      <div className="kv">
        <span className="k">Moves considered</span>
        <span>
          {a.userMoves.map((m, i) => (
            <span key={i} style={{ display: 'block' }}>{moveLabel(domain, m)}</span>
          ))}
        </span>
      </div>
      <div className="kv">
        <span className="k">Bucket sizes</span>
        <span>
          {a.bucketing.map((b) => (
            <span key={b.path} style={{ display: 'block' }}>
              {pathLabel(domain, b.path)}: <span className="mono">{groupInt(b.bucket)}</span>, rounded {b.round === 'down' ? 'down' : 'up'}
            </span>
          ))}
        </span>
      </div>
      <div className="kv">
        <span className="k">Position</span>
        <span>
          {Object.entries(domain.file.position_schema).map(([name, spec]) => {
            const v = a.position[name]
            if (spec.type === 'list') {
              const rows = Array.isArray(v) ? v : []
              return (
                <span key={name} style={{ display: 'block', marginBottom: 6 }}>
                  {spec.label}: {rows.length}
                  {rows.map((row, i) => (
                    <span key={i} className="mono" style={{ display: 'block', fontSize: 13.5 }}>
                      {Object.entries(spec.item).map(([k, f]) => formatByType(f.type, row[k])).join('  ')}
                    </span>
                  ))}
                </span>
              )
            }
            return (
              <span key={name} style={{ display: 'block' }}>
                {spec.label}: <span className="mono">{v === undefined ? '' : formatByType(spec.type, v)}</span>
              </span>
            )
          })}
        </span>
      </div>
    </div>
  )
}

export function RulesTab({ domain, line }: { domain: LoadedDomain | undefined; line: number | null }) {
  const hit = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    hit.current?.scrollIntoView({ block: 'center' })
  }, [line, domain])
  if (domain === undefined) return <Empty text="No domain is loaded." />
  const lines = domain.text.split('\n')
  return (
    <div>
      <p className="secondary" style={{ marginBottom: 12 }}>
        {domain.file.title}, version {domain.file.version}. This is the file the engine read, line by line. <span className="mono" style={{ fontSize: 13 }}>{domain.digest.slice(0, 12)}</span>
      </p>
      <div className="code" role="region" aria-label="Domain file">
        {lines.map((t, i) => (
          <div key={i} className={`ln${line === i + 1 ? ' hit' : ''}`} ref={line === i + 1 ? hit : undefined}>
            <span className="n">{i + 1}</span>
            <span className="t">{t}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
