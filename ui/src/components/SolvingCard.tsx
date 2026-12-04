import { useEffect, useState } from 'react'
import { count } from '../format'

/**
 * The only thing between the user and a frozen screen on a large position.
 * The count is the engine's own: it is reported by the solver through its
 * progress callback, and nothing here estimates or smooths it. It is written
 * with formatFigure (through count), like every other figure on screen.
 */
export function SolvingCard({ states, startedAt, onCancel }: { states: number; startedAt: number; onCancel: () => void }) {
  const [now, setNow] = useState(() => performance.now())
  useEffect(() => {
    const t = setInterval(() => setNow(performance.now()), 200)
    return () => clearInterval(t)
  }, [])
  const secs = Math.max(0, (now - startedAt) / 1000)
  return (
    <div className="formcard progress" role="status" aria-live="polite" style={{ marginBottom: 18 }}>
      <h3>Solving in your browser</h3>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, margin: '10px 0 2px', flexWrap: 'wrap' }}>
        <span className="mono count">{count(states)}</span>
        <span className="secondary">states searched</span>
      </div>
      <p className="caption">
        {states === 0
          ? 'The first count arrives after the first 65 536 states.'
          : 'The count is reported by the solver as it works.'}{' '}
        <span className="mono">{secs.toFixed(1)} s</span>
      </p>
      <p className="secondary" style={{ marginTop: 8 }}>The search runs in a worker, so this page stays responsive. Nothing leaves your device.</p>
      <div className="actions">
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  )
}
