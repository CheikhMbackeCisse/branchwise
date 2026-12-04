/**
 * The reserve along one reading, from the reference chart. Every plotted value
 * is a snapshot field of the reading's trace; the marked point is the
 * reading's tightest figure. Only pixel positions are computed here.
 */
import type { ReactElement } from 'react'
import type { Assumptions, DomainFile, Reading } from '../../../engine/types'
import { fig, lowerFirst } from '../format'
import { shockWindowsOf } from '../view/plan'

const W = 620
const LEFT = 28
const RIGHT = 604
const BASE = 112
const TOP = 38

export function ReserveChart({ reading, assumptions, file }: { reading: Reading; assumptions: Assumptions; file: DomainFile }): ReactElement | null {
  const field = file.readout.tight_point.of
  const start = assumptions.position[field]
  const values = [typeof start === 'number' ? start : 0, ...reading.trace.steps.map((s) => s.after.fields[field] ?? 0)]
  const n = values.length - 1
  if (n < 1) return null

  const lo = Math.min(0, ...values)
  const hi = Math.max(...values)
  const span = hi - lo || 1
  const x = (i: number) => LEFT + (i * (RIGHT - LEFT)) / n
  const y = (v: number) => BASE - ((v - lo) * (BASE - TOP)) / span

  const windows = shockWindowsOf(reading, assumptions)
  const low = reading.tightest
  const lowAt = low.at ?? 0
  const lowX = x(lowAt)
  const lowY = y(low.value)
  const labelLeft = lowX > RIGHT - 90
  const unit = file.step.unit
  const firstShock = windows[0]
  const shockLabel = firstShock === undefined ? undefined : file.adversary.shocks.find((s) => s.id === firstShock.id)?.label

  const description = `${file.readout.tight_point.label} over ${n} ${file.readout.metric.label}, lowest at ${fig(low)} in ${unit} ${lowAt}`

  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} 148`} role="img" aria-label={description}>
        {windows.map((w) => (
          <rect key={`${w.id}-${w.from}`} x={x(w.from - 1)} y={14} width={x(w.to) - x(w.from - 1)} height={BASE - 14} className="chart-shock" />
        ))}
        <line x1={LEFT} y1={BASE} x2={RIGHT} y2={BASE} className="chart-base" />
        <polyline
          points={values.map((v, i) => `${x(i)},${y(v)}`).join(' ')}
          className="chart-line"
        />
        <circle cx={lowX} cy={lowY} r="5" className="chart-dot" />
        <text
          x={labelLeft ? lowX - 10 : lowX + 10}
          y={lowY - 3}
          textAnchor={labelLeft ? 'end' : 'start'}
          className="chart-low"
        >
          {fig(low)}
        </text>
        {firstShock !== undefined && shockLabel !== undefined && (
          <text x={x(firstShock.from - 1) + 4} y={132} className="chart-label chart-label-shock">
            {lowerFirst(shockLabel)}
          </text>
        )}
        <text x={LEFT} y={132} className="chart-label">
          {unit} 1
        </text>
        <text x={RIGHT} y={132} textAnchor="end" className="chart-label">
          {unit} {n}
        </text>
      </svg>
    </figure>
  )
}
