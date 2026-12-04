import type { LoadedDomain, Ref } from '../../../engine/types'
import { groupInt } from '../domain/format'
import { refTitle } from '../domain/view'
import type { Point } from '../state/plan'
import { extreme } from '../state/plan'

/** A figure's provenance: the rule line it came from, with the rule text on hover and the file on click. */
export function RefLink({ domain, refv, onOpen }: { domain: LoadedDomain | undefined; refv: Ref; onOpen: (line: number) => void }) {
  return (
    <button type="button" className="ref" title={refTitle(domain, refv)} onClick={() => onOpen(refv.line)}>
      line {refv.line}
    </button>
  )
}

/**
 * A series along a line of play. Shock steps are marked by small squares on the
 * baseline. The chart is drawn from the engine's trace only.
 */
export function LineChart({
  points,
  take,
  label,
  stepWord,
  width = 620,
  height = 148,
}: {
  points: readonly Point[]
  take: 'min' | 'max'
  label: string
  stepWord: string
  width?: number
  height?: number
}) {
  if (points.length < 2) return null
  const padL = 28
  const padR = 16
  const top = 22
  const bottom = height - 34
  const values = points.map((p) => p.value)
  let lo = Math.min(...values)
  let hi = Math.max(...values)
  if (lo === hi) { lo -= 1; hi += 1 }
  const first = points[0]!.step
  const last = points[points.length - 1]!.step
  const x = (s: number) => padL + ((s - first) / Math.max(1, last - first)) * (width - padL - padR)
  const y = (v: number) => bottom - ((v - lo) / (hi - lo)) * (bottom - top)
  const poly = points.map((p) => `${x(p.step).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')
  const ex = extreme(points, take)!
  const labelRight = x(ex.step) < width * 0.7
  const zero = lo < 0 && hi > 0 ? y(0) : null
  return (
    <figure style={{ margin: '0 0 16px' }}>
      <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: 'auto' }} role="img" aria-label={`${label}, ${take === 'min' ? 'lowest' : 'highest'} ${groupInt(ex.value)}`}>
        <line x1={padL} y1={bottom} x2={width - padR} y2={bottom} stroke="#D3D9D6" />
        {zero !== null && <line x1={padL} y1={zero} x2={width - padR} y2={zero} stroke="#D3D9D6" strokeDasharray="3 3" />}
        <polyline points={poly} fill="none" stroke="#01497C" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {points.filter((p) => p.shock).map((p) => (
          <rect key={p.step} x={x(p.step) - 4} y={bottom + 6} width="8" height="8" rx="2" fill="#F18F01" />
        ))}
        <circle cx={x(ex.step)} cy={y(ex.value)} r="5" fill="#fff" stroke="#15201B" strokeWidth="2" />
        <text
          x={x(ex.step) + (labelRight ? 10 : -10)}
          y={y(ex.value) + (y(ex.value) > bottom - 20 ? -10 : 18)}
          textAnchor={labelRight ? 'start' : 'end'}
          fontFamily="IBM Plex Mono, monospace"
          fontSize="13.5"
          fontWeight="600"
          fill="#15201B"
        >
          {groupInt(ex.value)}
        </text>
        <text x={padL} y={height - 6} fontFamily="IBM Plex Sans, sans-serif" fontSize="13" fill="#5B6B64">{`${stepWord} ${first === 0 ? 0 : first}`}</text>
        <text x={width - padR} y={height - 6} textAnchor="end" fontFamily="IBM Plex Sans, sans-serif" fontSize="13" fill="#5B6B64">{`${stepWord} ${last}`}</text>
      </svg>
      <figcaption className="caption" style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <span>{label}</span>
        {points.some((p) => p.shock) && (
          <span style={{ display: 'inline-flex', alignItems: 'center' }}>
            <span className="sq orange" />a shock fires
          </span>
        )}
      </figcaption>
    </figure>
  )
}
