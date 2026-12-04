/**
 * The sidebar from the reference: brand and collapse control, New question,
 * Search, the lists, and the profile button with its menu. Every entry comes
 * from state: the shipped samples and the conversations of this session.
 */
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactElement } from 'react'
import { useDismiss } from '../hooks'
import { Chevron, DomainFiles, Globe, Help, LogOut, Mark, PanelGlyph, Person, Plus, Search, Settings } from './Icons'

export interface SidebarEntry {
  readonly id: string
  readonly title: string
}

export interface Profile {
  readonly initials: string
  readonly name: string
  readonly plan: string
  readonly language: string
}

export interface SidebarProps {
  readonly samples: readonly SidebarEntry[]
  readonly threads: readonly SidebarEntry[]
  readonly activeId: string | null
  readonly profile: Profile
  readonly onSample: (id: string) => void
  readonly onThread: (id: string) => void
  readonly onNewQuestion: () => void
  readonly onDomainFiles: () => void
  /** The sidebar's own collapse control. In the drawer it closes the drawer. */
  readonly onCollapse: () => void
  readonly collapseLabel: string
}

export function Sidebar(p: SidebarProps): ReactElement {
  const [query, setQuery] = useState<string | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const searching = query !== null
  useEffect(() => {
    if (searching) searchRef.current?.focus()
  }, [searching])

  const match = (e: SidebarEntry) => query === null || e.title.toLowerCase().includes(query.trim().toLowerCase())
  const samples = p.samples.filter(match)
  const threads = [...p.threads].reverse().filter(match)

  const entry = (e: SidebarEntry, onPick: (id: string) => void) => (
    <a
      key={e.id}
      href={`#${e.id}`}
      className={`side${e.id === p.activeId ? ' side-active' : ''}`}
      aria-current={e.id === p.activeId ? 'page' : undefined}
      onClick={(ev) => {
        ev.preventDefault()
        onPick(e.id)
      }}
    >
      {e.title}
    </a>
  )

  return (
    <aside className="sidebar" aria-label="Conversations">
      <div className="sidebar-head">
        <div className="brand">
          <Mark />
          <span className="brand-name">Branchwise</span>
        </div>
        <button type="button" className="ico" aria-label={p.collapseLabel} title={p.collapseLabel} onClick={p.onCollapse}>
          <PanelGlyph side="left" />
        </button>
      </div>

      <button type="button" className="btn btn-new" onClick={p.onNewQuestion}>
        <Plus />
        New question
      </button>
      {query === null ? (
        <button type="button" className="search-toggle" onClick={() => setQuery('')}>
          <Search />
          Search
        </button>
      ) : (
        <label className="search-field">
          <Search />
          <input
            ref={searchRef}
            type="search"
            value={query}
            placeholder="Search"
            aria-label="Search conversations"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setQuery(null)
            }}
            onBlur={() => {
              if (query.trim() === '') setQuery(null)
            }}
          />
        </label>
      )}

      <nav className="scroll sidebar-list" aria-label="Conversations and examples">
        {samples.length > 0 && (
          <>
            <div className="sec sec-first">Examples</div>
            {samples.map((s) => entry(s, p.onSample))}
          </>
        )}
        {threads.length > 0 && (
          <>
            <div className={`sec${samples.length === 0 ? ' sec-first' : ''}`}>Recent</div>
            {threads.map((t) => entry(t, p.onThread))}
          </>
        )}
        {searching && samples.length + threads.length === 0 && <p className="side-empty">Nothing matches.</p>}
      </nav>

      <ProfileButton profile={p.profile} onDomainFiles={p.onDomainFiles} />
    </aside>
  )
}

function ProfileButton({ profile, onDomainFiles }: { profile: Profile; onDomainFiles: () => void }): ReactElement {
  const [open, setOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const close = useCallback(() => setOpen(false), [])
  const refs = useRef([menuRef, buttonRef]).current
  useDismiss(open, close, refs)
  useEffect(() => {
    if (open) menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
  }, [open])

  const onMenuKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
    const i = items.indexOf(document.activeElement as HTMLElement)
    items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus()
  }

  const item = (icon: ReactElement, label: string, onPick?: () => void, extra?: string) => (
    <button
      type="button"
      role="menuitem"
      className="menu"
      disabled={onPick === undefined}
      onClick={() => {
        onPick?.()
        close()
      }}
    >
      {icon}
      <span className="menu-label">{label}</span>
      {extra !== undefined && <span className="menu-extra">{extra}</span>}
    </button>
  )

  return (
    <>
      {open && (
        <div ref={menuRef} className="profile-menu" role="menu" aria-label="Account" onKeyDown={onMenuKey}>
          {item(<Settings />, 'Settings')}
          {item(<Globe />, 'Language', undefined, profile.language)}
          {item(<Person />, 'Personalisation')}
          {item(<DomainFiles />, 'Domain files', onDomainFiles)}
          {item(<Help />, 'Help and shortcuts')}
          <div className="menu-rule" role="separator" />
          {item(<LogOut />, 'Log out')}
        </div>
      )}
      <button
        ref={buttonRef}
        type="button"
        className="profile"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="mono avatar" aria-hidden="true">
          {profile.initials}
        </span>
        <span className="profile-text">
          <span className="profile-name">{profile.name}</span>
          <span className="profile-plan">{profile.plan}</span>
        </span>
        <span className="profile-chevron">
          <Chevron dir={open ? 'down' : 'up'} />
        </span>
      </button>
    </>
  )
}
