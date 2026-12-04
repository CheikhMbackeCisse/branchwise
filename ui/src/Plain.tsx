/**
 * The plain rendering: a form built from position_schema and a result object
 * shown field by field. It depends on nothing but the engine's types and the
 * domain helpers, so the worker round trip can be checked before the styled
 * components are wired in. Every word comes from the domain file or from the
 * result; every figure carries the line of its rule.
 */
import type { LoadedDomain, Reading, Result } from '../../engine/types'
import { formatByType, formatFigure, groupInt } from './domain/format'
import { moveLabel, unitWord } from './domain/view'
import type { FormState, ItemRow } from './state/formState'
import { blankItem } from './state/formState'

export function PlainForm({
  domain,
  form,
  issues,
  disabled,
  onChange,
  onConfirm,
}: {
  domain: LoadedDomain
  form: FormState
  issues: Readonly<Record<string, string>>
  disabled: boolean
  onChange: (f: FormState) => void
  onConfirm: () => void
}) {
  const setPos = (name: string, v: string | boolean | ItemRow[]) => onChange({ ...form, position: { ...form.position, [name]: v } })
  const unit = domain.file.step.unit
  return (
    <form
      aria-label="Position"
      onSubmit={(e) => {
        e.preventDefault()
        onConfirm()
      }}
    >
      <h3>Check the form</h3>
      {Object.entries(domain.file.position_schema).map(([name, spec]) => {
        if (spec.type === 'list') {
          const rows = (form.position[name] as ItemRow[] | undefined) ?? []
          return (
            <fieldset key={name}>
              <legend>{spec.label}</legend>
              {rows.map((row, i) => (
                <div key={i}>
                  {Object.entries(spec.item).map(([k, f]) => (
                    <label key={k} style={{ display: 'block' }}>
                      {f.label}{' '}
                      {f.type === 'boolean' ? (
                        <input type="checkbox" checked={row[k] === true} disabled={disabled} onChange={(e) => setPos(name, rows.map((r, j) => (j === i ? { ...r, [k]: e.target.checked } : r)))} />
                      ) : (
                        <input
                          type="text"
                          name={`${name}[${i}].${k}`}
                          value={String(row[k] ?? '')}
                          disabled={disabled}
                          onChange={(e) => setPos(name, rows.map((r, j) => (j === i ? { ...r, [k]: e.target.value } : r)))}
                        />
                      )}
                      {issues[`${name}[${i}].${k}`] !== undefined && <span> {issues[`${name}[${i}].${k}`]}</span>}
                    </label>
                  ))}
                </div>
              ))}
              {rows.length < spec.max && (
                <button type="button" disabled={disabled} onClick={() => setPos(name, [...rows, blankItem(domain, name)])}>Add</button>
              )}
              {rows.length > spec.min && (
                <button type="button" disabled={disabled} onClick={() => setPos(name, rows.slice(0, -1))}>Remove the last</button>
              )}
            </fieldset>
          )
        }
        const v = form.position[name]
        return (
          <label key={name} style={{ display: 'block' }}>
            {spec.label}{' '}
            {spec.type === 'boolean' ? (
              <input type="checkbox" checked={v === true} disabled={disabled} onChange={(e) => setPos(name, e.target.checked)} />
            ) : (
              <input type="text" name={name} value={String(v ?? '')} disabled={disabled} onChange={(e) => setPos(name, e.target.value)} />
            )}
            {issues[name] !== undefined && <span> {issues[name]}</span>}
          </label>
        )
      })}
      {domain.file.adversary.shocks.length > 0 && (
        <fieldset>
          <legend>Limits on what can go wrong</legend>
          {domain.file.adversary.shocks.map((sh) => {
            const st = form.shocks[sh.id]
            if (st === undefined) return null
            const set = (patch: Partial<typeof st>) => onChange({ ...form, shocks: { ...form.shocks, [sh.id]: { ...st, ...patch } } })
            return (
              <div key={sh.id}>
                <strong>{sh.label}</strong>
                <label style={{ display: 'block' }}>How many times <input type="text" name={`${sh.id}.times`} value={st.times} disabled={disabled} onChange={(e) => set({ times: e.target.value })} />{issues[`${sh.id}.times`]}</label>
                <label style={{ display: 'block' }}>Lasts, in {unit}s <input type="text" name={`${sh.id}.lasts`} value={st.lasts} disabled={disabled} onChange={(e) => set({ lasts: e.target.value })} />{issues[`${sh.id}.lasts`]}</label>
                <label style={{ display: 'block' }}>Earliest {unit} (0 is the first) <input type="text" name={`${sh.id}.from_step`} value={st.from_step} disabled={disabled} onChange={(e) => set({ from_step: e.target.value })} />{issues[`${sh.id}.from_step`]}</label>
                {Object.keys(sh.params).map((k) => (
                  <label key={k} style={{ display: 'block' }}>{k.replace(/_/g, ' ')} <input type="text" name={`${sh.id}.params.${k}`} value={st.params[k] ?? ''} disabled={disabled} onChange={(e) => set({ params: { ...st.params, [k]: e.target.value } })} />{issues[`${sh.id}.params.${k}`]}</label>
                ))}
              </div>
            )
          })}
        </fieldset>
      )}
      <button type="submit" disabled={disabled}>Confirm and solve</button>
    </form>
  )
}

function ReadingBlock({ r, domain }: { r: Reading; domain: LoadedDomain }) {
  return (
    <li data-reading={r.name} data-kind={r.kind}>
      <strong>{r.label}</strong> ({r.kind}): {r.stepsBound === 'at_most' ? 'at most ' : ''}
      <span className="mono">{formatFigure(r.steps)}</span> {unitWord(domain, r.steps)}. {r.verdict}{' '}
      <span className="mono">{r.ref.rule}, line {r.ref.line}</span>
    </li>
  )
}

export function PlainResult({ result, domain }: { result: Result; domain: LoadedDomain }) {
  if (result.kind === 'error') return <div data-result="error"><h2>The solve stopped.</h2><p>{result.message}</p></div>
  if (result.kind === 'unresolved') {
    return (
      <div data-result="unresolved">
        <h2>This position is too large to solve here.</h2>
        <p>The table would hold {groupInt(result.states)} states. This is neither a guarantee nor a defeat.</p>
        <p>{result.assumptions.scope}</p>
      </div>
    )
  }
  if (result.kind === 'refuted') {
    return <div data-result="refuted"><h2>That strategy fails at step {formatFigure(result.failsAt)}.</h2><p>{result.assumptions.scope}</p></div>
  }
  const g = result.readings.guaranteed
  const first = result.kind === 'guaranteed' ? result.plan.firstMove : result.best.firstMove
  const trace = g.trace
  return (
    <div data-result={result.kind}>
      <h2>{g.verdict}</h2>
      <p>
        First move: {moveLabel(domain, first)}. {domain.file.readout.tight_point.label}:{' '}
        <span className="mono">{formatByType('int', result.kind === 'guaranteed' ? result.tightest.value : g.tightest.value)}</span>
        {g.tightest.at !== undefined ? `, at step ${g.tightest.at}` : ''}{' '}
        <span className="mono">{g.tightest.refs[0].rule}, line {g.tightest.refs[0].line}</span>
      </p>
      <ul>
        {(['guaranteed', 'typical', 'favourable'] as const).map((n) => (
          <ReadingBlock key={n} r={result.readings[n]} domain={domain} />
        ))}
      </ul>
      <p>{trace.steps.length} steps on the {result.kind === 'guaranteed' ? 'guaranteed line' : 'line that defeats the best plan'}, ending in {trace.end}.</p>
      <p data-scope>{result.assumptions.scope}</p>
      <p className="mono">seed {result.seed}</p>
    </div>
  )
}
