/**
 * Every icon is lifted from ui-reference/workspace-desktop.html path for path.
 * Colours are hex literals on purpose: CSS variables are not resolved in SVG
 * presentation attributes by every browser. They match tokens.css.
 */
import type { ReactElement } from 'react'

const GREY = '#5B6B64'
const SOFT = '#283630'
const INK = '#15201B'

export function Mark({ size = 21 }: { size?: number }): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="1" y="15" width="5.5" height="8" rx="1.5" fill="#48929B" />
      <rect x="9.2" y="9" width="5.5" height="14" rx="1.5" fill="#01497C" />
      <path d="M17.4 1h4.1a1.5 1.5 0 0 1 1.5 1.5V23h-5.5V7.5h-3.2V2.5A1.5 1.5 0 0 1 15.8 1z" fill={INK} />
    </svg>
  )
}

/** The panel glyph. side 'left' is the sidebar control, 'right' the side panel control. */
export function PanelGlyph({ side, colour = GREY }: { side: 'left' | 'right'; colour?: string }): ReactElement {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
      <rect x="2.5" y="3.5" width="15" height="13" rx="2" fill="none" stroke={colour} strokeWidth="1.5" />
      <path d={side === 'left' ? 'M7.5 3.5v13' : 'M12.5 3.5v13'} stroke={colour} strokeWidth="1.5" />
    </svg>
  )
}

export function Plus({ size = 16, colour = INK, weight = 1.8 }: { size?: number; colour?: string; weight?: number }): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
      <path d="M10 4v12M4 10h12" stroke={colour} strokeWidth={weight} strokeLinecap="round" />
    </svg>
  )
}

export function SmallPlus({ size = 16, colour = SOFT, weight = 1.7 }: { size?: number; colour?: string; weight?: number }): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 3.5v9M3.5 8h9" stroke={colour} strokeWidth={weight} strokeLinecap="round" />
    </svg>
  )
}

export function Search(): ReactElement {
  return (
    <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="9" cy="9" r="5.6" fill="none" stroke={GREY} strokeWidth="1.6" />
      <path d="M13.2 13.2 17 17" stroke={GREY} strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

export function Folder(): ReactElement {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M1.6 4.2h4.2l1.3 1.6h7.3v7.4H1.6z" fill="none" stroke={GREY} strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  )
}

export function FileGlyph(): ReactElement {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M3.6 1.6h5.2l3.6 3.6v9.2H3.6z" fill="none" stroke={GREY} strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M8.8 1.6v3.6h3.6" fill="none" stroke={GREY} strokeWidth="1.3" strokeLinejoin="round" />
    </svg>
  )
}

export function Settings(): ReactElement {
  return (
    <svg width="17" height="17" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="2.2" fill="none" stroke={SOFT} strokeWidth="1.4" />
      <path
        d="M12.9 9.7a1.1 1.1 0 0 0 .22 1.21l.04.04a1.33 1.33 0 1 1-1.88 1.88l-.04-.04a1.1 1.1 0 0 0-1.21-.22 1.1 1.1 0 0 0-.67 1v.11a1.33 1.33 0 1 1-2.66 0v-.06a1.1 1.1 0 0 0-.72-1 1.1 1.1 0 0 0-1.21.22l-.04.04a1.33 1.33 0 1 1-1.88-1.88l.04-.04a1.1 1.1 0 0 0 .22-1.21 1.1 1.1 0 0 0-1-.67h-.11a1.33 1.33 0 1 1 0-2.66h.06a1.1 1.1 0 0 0 1-.72 1.1 1.1 0 0 0-.22-1.21l-.04-.04a1.33 1.33 0 1 1 1.88-1.88l.04.04a1.1 1.1 0 0 0 1.21.22h.05a1.1 1.1 0 0 0 .67-1v-.11a1.33 1.33 0 1 1 2.66 0v.06a1.1 1.1 0 0 0 .67 1 1.1 1.1 0 0 0 1.21-.22l.04-.04a1.33 1.33 0 1 1 1.88 1.88l-.04.04a1.1 1.1 0 0 0-.22 1.21v.05a1.1 1.1 0 0 0 1 .67h.11a1.33 1.33 0 1 1 0 2.66h-.06a1.1 1.1 0 0 0-1 .67z"
        fill="none"
        stroke={SOFT}
        strokeWidth="1.15"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function Globe(): ReactElement {
  return (
    <svg width="17" height="17" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="6.3" fill="none" stroke={SOFT} strokeWidth="1.3" />
      <path d="M1.8 8h12.4M8 1.7c1.7 1.9 2.6 4 2.6 6.3S9.7 12.4 8 14.3M8 1.7C6.3 3.6 5.4 5.7 5.4 8s.9 4.4 2.6 6.3" fill="none" stroke={SOFT} strokeWidth="1.3" />
    </svg>
  )
}

export function Person(): ReactElement {
  return (
    <svg width="17" height="17" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="5.4" r="2.6" fill="none" stroke={SOFT} strokeWidth="1.3" />
      <path d="M2.8 14c0-2.7 2.3-4.4 5.2-4.4s5.2 1.7 5.2 4.4" fill="none" stroke={SOFT} strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  )
}

export function DomainFiles(): ReactElement {
  return (
    <svg width="17" height="17" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="1.8" y="2.6" width="12.4" height="10.8" rx="1.8" fill="none" stroke={SOFT} strokeWidth="1.3" />
      <path d="M5.4 6.2h5.2M5.4 9.4h3.2" stroke={SOFT} strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  )
}

export function Help(): ReactElement {
  return (
    <svg width="17" height="17" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="6.2" fill="none" stroke={SOFT} strokeWidth="1.3" />
      <path d="M6.3 6.2a1.8 1.8 0 1 1 2.4 1.7c-.5.2-.7.6-.7 1.1v.3" fill="none" stroke={SOFT} strokeWidth="1.3" strokeLinecap="round" />
      <circle cx="8" cy="11.4" r="0.8" fill={SOFT} />
    </svg>
  )
}

export function LogOut(): ReactElement {
  return (
    <svg width="17" height="17" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M9.6 11.2v1.8a1.3 1.3 0 0 1-1.3 1.3H3.5a1.3 1.3 0 0 1-1.3-1.3V3a1.3 1.3 0 0 1 1.3-1.3h4.8A1.3 1.3 0 0 1 9.6 3v1.8M12 10.4 14.4 8 12 5.6M6.6 8h7.6"
        fill="none"
        stroke={SOFT}
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function Chevron({ dir, size = 15 }: { dir: 'up' | 'down'; size?: number }): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" style={{ flex: 'none' }}>
      <path
        d={dir === 'up' ? 'M4.5 10 8 6.5 11.5 10' : 'M4 6.5 8 10.5 12 6.5'}
        fill="none"
        stroke={GREY}
        strokeWidth={dir === 'up' ? 1.5 : 1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function Mic(): ReactElement {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="5.6" y="1.6" width="4.8" height="8" rx="2.4" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M3.2 7.4a4.8 4.8 0 0 0 9.6 0M8 12.2v2.2" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

export function Send(): ReactElement {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 13V3M4 6.5 8 2.6l4 3.9" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function Export(): ReactElement {
  return (
    <svg width="17" height="17" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M4.5 2.5h7l4 4v11h-11z" fill="none" stroke={GREY} strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M11.5 2.5v4h4M7 11h6M7 14h4" stroke={GREY} strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  )
}

export function Widen({ narrow = false }: { narrow?: boolean }): ReactElement {
  return (
    <svg width="17" height="17" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d={narrow ? 'M2.5 3.5 6.5 8l-4 4.5M13.5 3.5 9.5 8l4 4.5' : 'M6.5 3.5 2.5 8l4 4.5M9.5 3.5 13.5 8l-4 4.5'}
        fill="none"
        stroke={GREY}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function Close({ size = 17, colour = GREY }: { size?: number; colour?: string }): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <path d="M4 4l8 8M12 4l-8 8" stroke={colour} strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

export function TabClose({ colour }: { colour: string }): ReactElement {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" stroke={colour} strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

export function Hamburger(): ReactElement {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M3 5.5h14M3 10h14M3 14.5h9" stroke={INK} strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  )
}
