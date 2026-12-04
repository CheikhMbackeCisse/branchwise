/** "What I am solving with": the position and the declared shocks, read from the result's assumptions. */
import type { ReactElement, ReactNode } from 'react'
import type { Assumptions, DomainFile, FieldSpec, PositionItem, ScalarFieldSpec } from '../../../engine/types'
import { paramName } from '../domain/view'
import { count, countWord, money, rate, stepUnit } from '../format'

interface Cell {
  readonly key: string
  readonly label: string
  readonly main: string
  readonly aside?: string
}

function scalarText(spec: ScalarFieldSpec, v: unknown): string | null {
  if (typeof v !== 'number') return null
  if (spec.type === 'money') return money(v)
  if (spec.type === 'rate' || spec.type === 'fraction') return rate(v)
  if (spec.type === 'int') return count(v)
  return null
}

function cells(file: DomainFile, a: Assumptions): Cell[] {
  const out: Cell[] = []
  for (const [key, spec] of Object.entries(file.position_schema) as [string, FieldSpec][]) {
    const v = a.position[key]
    if (spec.type !== 'list') {
      const main = scalarText(spec, v)
      if (main !== null) out.push({ key, label: spec.label, main })
      continue
    }
    const items = (Array.isArray(v) ? v : []) as readonly PositionItem[]
    const fields = Object.entries(spec.item)
    const nameField = fields.find(([, f]) => f.type === 'text')?.[0]
    const mainField = fields.find(([, f]) => f.type === 'money')
    const asideField = fields.find(([, f]) => f.type === 'rate' || f.type === 'fraction')
    items.forEach((item, i) => {
      const name = nameField === undefined ? undefined : item[nameField]
      const label = typeof name === 'string' && name !== '' ? name : `${spec.label} ${i + 1}`
      const main = mainField === undefined ? null : scalarText(mainField[1], item[mainField[0]])
      const aside = asideField === undefined ? null : scalarText(asideField[1], item[asideField[0]])
      if (main !== null) out.push({ key: `${key}.${i}`, label, main, ...(aside === null ? {} : { aside }) })
    })
  }
  return out
}

function times(n: number): string {
  return n === 1 ? 'once' : n === 2 ? 'twice' : `${countWord(n)} times`
}

function shockLines(file: DomainFile, a: Assumptions): { id: string; body: ReactNode }[] {
  return a.shocks
    .filter((d) => d.times > 0)
    .map((d) => {
      const spec = file.adversary.shocks.find((s) => s.id === d.id)
      // Each value travels with its parameter's name: a bare "70" says nothing.
      const params = Object.entries(d.params).map(([k, v]) => {
        const t = spec?.params[k]?.type
        return { key: k, name: paramName(k), text: t === 'money' ? money(v) : t === 'rate' || t === 'fraction' ? rate(v) : count(v) }
      })
      return {
        id: d.id,
        body: (
          <>
            Shock allowed: {spec?.label ?? d.id}
            {params.map((p) => (
              <span key={p.key}>
                , {p.name} <span className="mono">{p.text}</span>
              </span>
            ))}
            , for <span className="mono">{count(d.lasts)}</span> {stepUnit(file, d.lasts)}, at most {times(d.times)}.
          </>
        ),
      }
    })
}

export function Inputs({ file, assumptions, onEdit }: { file: DomainFile; assumptions: Assumptions; onEdit?: () => void }): ReactElement {
  return (
    <section className="inputs" aria-labelledby="inputs-title">
      <div className="inputs-head">
        <h3 id="inputs-title">What I am solving with</h3>
        {onEdit !== undefined && (
          <button type="button" className="link-btn" onClick={onEdit}>
            Edit
          </button>
        )}
      </div>
      <div className="inputs-grid">
        {cells(file, assumptions).map((c) => (
          <div key={c.key}>
            <div className="inputs-label">{c.label}</div>
            <div className="mono inputs-value">
              {c.main}
              {c.aside !== undefined && <span className="inputs-aside"> {c.aside}</span>}
            </div>
          </div>
        ))}
      </div>
      {shockLines(file, assumptions).map((s) => (
        <p key={s.id} className="inputs-shock">
          <span className="square square-shock" aria-hidden="true" />
          {s.body}
        </p>
      ))}
      <p className="scope">{assumptions.scope}</p>
    </section>
  )
}
