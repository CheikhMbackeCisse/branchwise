import type { LoadedDomain, ScalarFieldSpec } from '../../../engine/types'
import type { FormState, ItemRow } from '../state/formState'
import { blankItem } from '../state/formState'
import { minorToMoneyText } from '../state/money'
import { paramName } from '../domain/view'
import { MONEY_PLACES } from '../format'
import { Plus, Close } from './Icons'

interface Props {
  readonly domain: LoadedDomain
  readonly domains: readonly LoadedDomain[]
  readonly form: FormState
  readonly filled: number
  readonly empty: number
  readonly issues: Readonly<Record<string, string>>
  readonly issueNote: string
  readonly status: 'open' | 'solving' | 'closed'
  readonly canSwitchDomain: boolean
  readonly onChange: (form: FormState) => void
  readonly onDomain: (id: string) => void
  readonly onConfirm: () => void
  readonly onReset: () => void
}

function isNumeric(t: string): boolean {
  return t === 'money' || t === 'int'
}

function Scalar({
  id,
  spec,
  value,
  error,
  disabled,
  onChange,
}: {
  id: string
  spec: ScalarFieldSpec
  value: string | boolean
  error: string | undefined
  disabled: boolean
  onChange: (v: string | boolean) => void
}) {
  if (spec.type === 'boolean') {
    return (
      <div className="field">
        <span className="lab">{spec.label}</span>
        <label className="check">
          <input id={id} type="checkbox" checked={value === true} disabled={disabled} aria-label={spec.label} onChange={(e) => onChange(e.target.checked)} />
          <span>{value === true ? 'Yes' : 'No'}</span>
        </label>
        {error !== undefined && <div className="err">{error}</div>}
      </div>
    )
  }
  const pct = spec.type === 'rate' || spec.type === 'fraction'
  // Bounds are in the file's units: money in the smallest unit, shown as a person writes it.
  const bound = (n: number) => (spec.type === 'money' ? minorToMoneyText(n, MONEY_PLACES) : String(n))
  const hint = spec.min !== undefined || spec.max !== undefined
    ? [spec.min !== undefined ? `from ${bound(spec.min)}` : '', spec.max !== undefined ? `to ${bound(spec.max)}` : ''].filter(Boolean).join(' ')
    : ''
  return (
    <div className={`field${error !== undefined ? ' bad' : ''}`}>
      <label htmlFor={id}>{spec.label}{spec.required === true ? '' : ''}</label>
      <div className="suffix">
        <input
          id={id}
          type="text"
          inputMode={isNumeric(spec.type) || pct ? 'decimal' : 'text'}
          className={spec.type === 'text' ? '' : 'num'}
          value={String(value)}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error !== undefined}
        />
        {pct && <span>%</span>}
      </div>
      {error !== undefined ? <div className="err">{error}</div> : hint !== '' && !pct ? <div className="hint">{hint}</div> : null}
    </div>
  )
}

export function FormCard(p: Props) {
  const { domain, form, issues, status } = p
  const disabled = status !== 'open'
  const unit = domain.file.step.unit
  const setPos = (name: string, v: string | boolean | ItemRow[]) => p.onChange({ ...form, position: { ...form.position, [name]: v } })
  const entries = Object.entries(domain.file.position_schema)

  return (
    <div className="formcard">
      <h3>Check the form</h3>
      <p className="secondary" style={{ marginTop: 2 }}>
        Every field is yours to confirm. Nothing is solved until you do.
        {p.filled + p.empty > 0 && ` ${p.filled} filled from your message, ${p.empty} left empty.`}
      </p>

      {p.canSwitchDomain && p.domains.length > 1 && (
        <div className="field" style={{ marginTop: 12 }}>
          <label htmlFor="domain-pick">What this is about</label>
          <select id="domain-pick" value={domain.file.id} disabled={disabled} onChange={(e) => p.onDomain(e.target.value)}>
            {p.domains.map((d) => (
              <option key={d.file.id} value={d.file.id}>{d.file.title}</option>
            ))}
          </select>
        </div>
      )}

      <div className="fgrid">
        {entries.filter(([, s]) => s.type !== 'list').map(([name, spec]) => {
          if (spec.type === 'list') return null
          return (
            <Scalar
              key={name}
              id={`f-${name}`}
              spec={spec}
              value={(form.position[name] as string | boolean | undefined) ?? ''}
              error={issues[name]}
              disabled={disabled}
              onChange={(v) => setPos(name, v)}
            />
          )
        })}
      </div>

      {entries.map(([name, spec]) => {
        if (spec.type !== 'list') return null
        const rows = (form.position[name] as ItemRow[] | undefined) ?? []
        return (
          <div key={name}>
            <div className="sub">{spec.label}</div>
            {issues[name] !== undefined && <div className="field"><div className="err">{issues[name]}</div></div>}
            {rows.map((row, i) => (
              <div key={i} className="group">
                <div className="ghead">
                  <span>{`${spec.label} ${i + 1}`}</span>
                  {rows.length > spec.min && (
                    <button type="button" className="ico" disabled={disabled} aria-label={`Remove entry ${i + 1}`} onClick={() => setPos(name, rows.filter((_, j) => j !== i))}>
                      <Close />
                    </button>
                  )}
                </div>
                <div className="fgrid" style={{ margin: '6px 0 0' }}>
                  {Object.entries(spec.item).map(([k, f]) => (
                    <Scalar
                      key={k}
                      id={`f-${name}-${i}-${k}`}
                      spec={f}
                      value={row[k] ?? ''}
                      error={issues[`${name}[${i}].${k}`]}
                      disabled={disabled}
                      onChange={(v) => setPos(name, rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)))}
                    />
                  ))}
                </div>
              </div>
            ))}
            {rows.length < spec.max && (
              <button type="button" className="btn small" disabled={disabled} onClick={() => setPos(name, [...rows, blankItem(domain, name)])}>
                <Plus size={14} />Add
              </button>
            )}
          </div>
        )
      })}

      {domain.file.adversary.shocks.length > 0 && (
        <div>
          <div className="sub">Limits on what can go wrong</div>
          <p className="secondary">
            {domain.file.adversary.label.charAt(0).toUpperCase() + domain.file.adversary.label.slice(1)} can do only what you list here, no more. Set a count to 0 to rule one out.
          </p>
          {domain.file.adversary.shocks.map((sh) => {
            const st = form.shocks[sh.id]
            if (st === undefined) return null
            const set = (patch: Partial<typeof st>) => p.onChange({ ...form, shocks: { ...form.shocks, [sh.id]: { ...st, ...patch } } })
            const field = (key: 'times' | 'lasts' | 'from_step', label: string, max: number | undefined) => (
              <div className={`field${issues[`${sh.id}.${key}`] !== undefined ? ' bad' : ''}`}>
                <label htmlFor={`s-${sh.id}-${key}`}>{label}</label>
                <input id={`s-${sh.id}-${key}`} type="text" inputMode="numeric" className="num" value={st[key]} disabled={disabled} onChange={(e) => set({ [key]: e.target.value })} />
                {issues[`${sh.id}.${key}`] !== undefined ? <div className="err">{issues[`${sh.id}.${key}`]}</div> : max !== undefined ? <div className="hint">at most {max}</div> : null}
              </div>
            )
            return (
              <div key={sh.id} className="group">
                <div className="ghead">
                  <span style={{ display: 'inline-flex', alignItems: 'center' }}><span className="sq orange" />{sh.label}</span>
                </div>
                <div className="fgrid" style={{ margin: '6px 0 0' }}>
                  {field('times', 'How many times', sh.times.max)}
                  {field('lasts', `Lasts, in ${unit}s`, sh.lasts.max)}
                  {field('from_step', `Earliest ${unit} (0 is the first)`, sh.from_step.max)}
                  {Object.entries(sh.params).map(([k, prm]) => {
                    const pct = prm.type === 'rate' || prm.type === 'fraction'
                    const err = issues[`${sh.id}.params.${k}`]
                    return (
                      <div key={k} className={`field${err !== undefined ? ' bad' : ''}`}>
                        <label htmlFor={`s-${sh.id}-p-${k}`}>{paramName(k)}</label>
                        <div className="suffix">
                          <input
                            id={`s-${sh.id}-p-${k}`}
                            type="text"
                            inputMode="decimal"
                            className="num"
                            value={st.params[k] ?? ''}
                            disabled={disabled}
                            onChange={(e) => set({ params: { ...st.params, [k]: e.target.value } })}
                          />
                          {pct && <span>%</span>}
                        </div>
                        {err !== undefined ? <div className="err">{err}</div> : prm.max !== undefined || prm.min !== undefined ? (
                          <div className="hint">{[prm.min !== undefined ? `from ${prm.min}` : '', prm.max !== undefined ? `to ${prm.max}` : ''].filter(Boolean).join(' ')}</div>
                        ) : null}
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {p.issueNote !== '' && <p style={{ color: 'var(--orange-text)', fontSize: 14.5, marginTop: 12 }}>{p.issueNote}</p>}

      <div className="actions">
        <button type="button" className="btn dark" disabled={disabled} onClick={p.onConfirm}>Confirm and solve</button>
        <button type="button" className="btn" disabled={disabled} onClick={p.onReset}>Reset</button>
        {status === 'solving' && <span className="secondary">Solving</span>}
      </div>
    </div>
  )
}
