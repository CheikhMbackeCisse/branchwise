import { useState } from 'react'
import type { LoadedDomain, ReadingName, Result } from '../../../engine/types'
import { ALL_TABS, TAB_LABELS } from '../state/types'
import type { TabId } from '../state/types'
import { Close, Export, Plus, Widen } from './Icons'
import { AssumptionsTab, PlanTab, ReadingsTab, RulesTab } from './PanelTabs'

interface Props {
  readonly tabs: readonly TabId[]
  readonly active: TabId | null
  readonly result: Result | null
  readonly domain: LoadedDomain | undefined
  readonly seed: number | null
  readonly stance: ReadingName
  readonly ruleLine: number | null
  readonly onSelect: (t: TabId) => void
  readonly onCloseTab: (t: TabId) => void
  readonly onAddTab: (t: TabId) => void
  readonly onOpenRule: (line: number) => void
  readonly onClosePanel: () => void
  readonly onWiden: () => void
  readonly onExport: () => void
  readonly canExport: boolean
}

export function SidePanel(p: Props) {
  const [menu, setMenu] = useState(false)
  const closed = ALL_TABS.filter((t) => !p.tabs.includes(t))
  const common = { result: p.result, domain: p.domain, seed: p.seed, onOpenRule: p.onOpenRule }

  return (
    <>
      <div className="phead">
        <span className="ptitle">Overview</span>
        <div className="tools">
          <button type="button" className="ico" aria-label="Export a report" disabled={!p.canExport} onClick={p.onExport}><Export /></button>
          <button type="button" className="ico" aria-label="Widen this panel" onClick={p.onWiden}><Widen /></button>
          <button type="button" className="ico" aria-label="Close this panel" onClick={p.onClosePanel}><Close /></button>
        </div>
      </div>

      <div className="tabs" role="tablist">
        {p.tabs.map((t) => (
          <button key={t} type="button" role="tab" aria-selected={p.active === t} className={`tab${p.active === t ? ' active' : ''}`} onClick={() => p.onSelect(t)}>
            {TAB_LABELS[t]}
            <span
              className="x"
              role="button"
              tabIndex={0}
              aria-label={`Close ${TAB_LABELS[t]}`}
              onClick={(e) => { e.stopPropagation(); p.onCloseTab(t) }}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); p.onCloseTab(t) } }}
            >
              <Close size={13} color={p.active === t ? '#5B6B64' : '#8A948F'} />
            </span>
          </button>
        ))}
        <div className="tabmenu">
          <button type="button" className="tab" style={{ paddingLeft: 9, paddingRight: 9 }} aria-label="New tab" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
            <Plus size={14} color="#5B6B64" width={1.6} />
          </button>
        </div>
      </div>
      {menu && (
        <div style={{ position: 'relative' }}>
          <div className="menu" role="menu" style={{ right: 14, top: 4 }}>
            {closed.length === 0 && <div className="caption" style={{ padding: '8px 10px' }}>Every tab is open.</div>}
            {closed.map((t) => (
              <button key={t} type="button" role="menuitem" onClick={() => { p.onAddTab(t); setMenu(false) }}>{TAB_LABELS[t]}</button>
            ))}
          </div>
        </div>
      )}

      <div className="pbody scroll" role="tabpanel">
        {p.active === null && <p className="secondary">No tab is open. Use the plus to open one.</p>}
        {p.active === 'plan' && <PlanTab {...common} stance={p.stance} />}
        {p.active === 'readings' && <ReadingsTab {...common} />}
        {p.active === 'assumptions' && <AssumptionsTab {...common} />}
        {p.active === 'rules' && <RulesTab domain={p.domain} line={p.ruleLine} />}
      </div>
    </>
  )
}
