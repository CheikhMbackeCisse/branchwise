/** Icons lifted from ui-reference/workspace-desktop.html. Stroke colours are the grey token. */
const G = '#5B6B64'
const INK = '#15201B'

type P = { size?: number }

export function Logo({ size = 21 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" role="img" aria-label="Boundwise">
      <rect x="1" y="15" width="5.5" height="8" rx="1.5" fill="#48929B" />
      <rect x="9.2" y="9" width="5.5" height="14" rx="1.5" fill="#01497C" />
      <path d="M17.4 1h4.1a1.5 1.5 0 0 1 1.5 1.5V23h-5.5V7.5h-3.2V2.5A1.5 1.5 0 0 1 15.8 1z" fill="#15201B" />
    </svg>
  )
}

/** A framed window with one edge marked: left for the sidebar, right for a side panel. */
export function PanelIcon({ edge, size = 18 }: P & { edge: 'left' | 'right' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
      <rect x="2.5" y="3.5" width="15" height="13" rx="2" fill="none" stroke={G} strokeWidth="1.5" />
      <path d={edge === 'left' ? 'M7.5 3.5v13' : 'M12.5 3.5v13'} stroke={G} strokeWidth="1.5" />
    </svg>
  )
}

export function Menu({ size = 20 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
      <path d="M3 5.5h14M3 10h14M3 14.5h9" stroke={INK} strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  )
}

export function Plus({ size = 16, color = INK, width = 1.8 }: P & { color?: string; width?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
      <path d="M10 4v12M4 10h12" stroke={color} strokeWidth={width} strokeLinecap="round" />
    </svg>
  )
}

export function Close({ size = 17, color = G }: P & { color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <path d="M4 4l8 8M12 4l-8 8" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

export function Export({ size = 17 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
      <path d="M4.5 2.5h7l4 4v11h-11z" fill="none" stroke={G} strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M11.5 2.5v4h4M7 11h6M7 14h4" stroke={G} strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  )
}

export function Widen({ size = 17 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <path d="M6.5 3.5 2.5 8l4 4.5M9.5 3.5 13.5 8l-4 4.5" fill="none" stroke={G} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function Chevron({ size = 12 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <path d="M4 6.5 8 10.5 12 6.5" fill="none" stroke={G} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function Mic({ size = 16 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <rect x="5.6" y="1.6" width="4.8" height="8" rx="2.4" fill="none" stroke="#283630" strokeWidth="1.5" />
      <path d="M3.2 7.4a4.8 4.8 0 0 0 9.6 0M8 12.2v2.2" fill="none" stroke="#283630" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

export function Send({ size = 16 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 13V3M4 6.5 8 2.6l4 3.9" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function Folder({ size = 16 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <path d="M1.6 4.2h4.2l1.3 1.6h7.3v7.4H1.6z" fill="none" stroke={G} strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  )
}

export function Doc({ size = 16 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <path d="M3.6 1.6h5.2l3.6 3.6v9.2H3.6z" fill="none" stroke={G} strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M8.8 1.6v3.6h3.6" fill="none" stroke={G} strokeWidth="1.3" strokeLinejoin="round" />
    </svg>
  )
}
