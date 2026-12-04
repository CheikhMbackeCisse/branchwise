/**
 * The side panel: the zone title "Overview" with export, widen and close,
 * then the tab strip, then the content of the selected tab. One thing per
 * tab. Tabs close with an x; the plus opens one.
 */
import { useCallback, useRef, useState, type KeyboardEvent, type ReactElement, type ReactNode } from 'react'
import { useDismiss } from '../hooks'
import { Close, Export, SmallPlus, TabClose, Widen } from './Icons'

export interface TabKind {
  readonly id: string
  readonly label: string
}

export interface SidePanelProps {
  readonly kinds: readonly TabKind[]
  readonly open: readonly string[]
  readonly active: string | null
  readonly onActivate: (id: string) => void
  readonly onCloseTab: (id: string) => void
  readonly onOpenTab: (id: string) => void
  /** Absent disables the control: there is nothing to export yet. */
  readonly onExport?: (() => void) | undefined
  readonly onClose: () => void
  /** Desktop only. Absent hides the control. */
  readonly widen?: { readonly on: boolean; readonly label: string; readonly toggle: () => void } | undefined
  readonly children: ReactNode
}

export function SidePanel(p: SidePanelProps): ReactElement {
  const strip = useRef<HTMLDivElement>(null)
  const label = (id: string) => p.kinds.find((k) => k.id === id)?.label ?? id

  const onKey = (e: KeyboardEvent, id: string) => {
    const i = p.open.indexOf(id)
    let next: string | undefined
    if (e.key === 'ArrowRight') next = p.open[(i + 1) % p.open.length]
    else if (e.key === 'ArrowLeft') next = p.open[(i + p.open.length - 1) % p.open.length]
    else if (e.key === 'Home') next = p.open[0]
    else if (e.key === 'End') next = p.open[p.open.length - 1]
    else if (e.key === 'Delete') {
      e.preventDefault()
      p.onCloseTab(id)
      return
    }
    if (next === undefined) return
    e.preventDefault()
    p.onActivate(next)
    strip.current?.querySelector<HTMLElement>(`[data-tab="${next}"]`)?.focus()
  }

  return (
    <section className="panel" aria-label="Overview">
      <div className="panel-head">
        <span className="panel-title">Overview</span>
        <div className="panel-controls">
          <button
            type="button"
            className="ico"
            aria-label="Export a report"
            title="Export a report"
            disabled={p.onExport === undefined}
            onClick={p.onExport}
          >
            <Export />
          </button>
          {p.widen !== undefined && (
            <button type="button" className="ico" aria-label={p.widen.label} title={p.widen.label} aria-pressed={p.widen.on} onClick={p.widen.toggle}>
              <Widen narrow={p.widen.on} />
            </button>
          )}
          <button type="button" className="ico" aria-label="Close this panel" title="Close this panel" onClick={p.onClose}>
            <Close />
          </button>
        </div>
      </div>

      <div className="tabs-row">
        <div ref={strip} className="tabs" role="tablist" aria-label="Overview tabs">
          {p.open.map((id) => {
            const selected = id === p.active
            return (
              <div key={id} className={`tab${selected ? ' tab-on' : ''}`}>
                <button
                  type="button"
                  role="tab"
                  id={`tab-${id}`}
                  data-tab={id}
                  aria-selected={selected}
                  aria-controls="panel-body"
                  tabIndex={selected ? 0 : -1}
                  className="tab-label"
                  onClick={() => p.onActivate(id)}
                  onKeyDown={(e) => onKey(e, id)}
                >
                  {label(id)}
                </button>
                <button type="button" className="tab-x" aria-label={`Close ${label(id)}`} tabIndex={selected ? 0 : -1} onClick={() => p.onCloseTab(id)}>
                  <TabClose colour={selected ? '#5B6B64' : '#8A948F'} />
                </button>
              </div>
            )
          })}
        </div>
        <NewTab kinds={p.kinds} open={p.open} onOpen={p.onOpenTab} />
      </div>

      <div
        id="panel-body"
        className="scroll panel-body"
        role={p.active === null ? undefined : 'tabpanel'}
        aria-labelledby={p.active === null ? undefined : `tab-${p.active}`}
      >
        {p.active === null ? <p className="panel-empty">No tab is open. The plus opens one.</p> : p.children}
      </div>
    </section>
  )
}

function NewTab({ kinds, open, onOpen }: { kinds: readonly TabKind[]; open: readonly string[]; onOpen: (id: string) => void }): ReactElement {
  const [shown, setShown] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const close = useCallback(() => setShown(false), [])
  const refs = useRef([button, menu]).current
  useDismiss(shown, close, refs)

  return (
    <div className="newtab">
      <button
        ref={button}
        type="button"
        className="tab-plus"
        aria-label="New tab"
        title="New tab"
        aria-haspopup="menu"
        aria-expanded={shown}
        onClick={() => setShown((s) => !s)}
      >
        <SmallPlus size={14} colour="#5B6B64" weight={1.6} />
      </button>
      {shown && (
        <div ref={menu} className="popover newtab-menu" role="menu" aria-label="Open a tab">
          {kinds.map((k) => (
            <button
              key={k.id}
              type="button"
              role="menuitem"
              className="menu"
              onClick={() => {
                onOpen(k.id)
                setShown(false)
              }}
            >
              <span className="menu-label">{k.label}</span>
              {open.includes(k.id) && <span className="menu-extra">open</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
