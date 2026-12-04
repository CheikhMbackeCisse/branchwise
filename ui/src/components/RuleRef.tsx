/**
 * The dotted rule reference from the reference screen. The text is looked up
 * in the loaded domain's rules table, never taken from the model.
 */
import type { ReactElement, ReactNode } from 'react'
import type { LoadedDomain, Ref } from '../../../engine/types'

export function ruleTitle(domain: LoadedDomain, r: Ref): string {
  const text = domain.ruleById[r.rule]?.text ?? ''
  return `${r.domain} v${r.version}, line ${r.line}, ${r.rule}: ${text}`
}

export function RuleRef({ domain, r, children }: { domain: LoadedDomain; r: Ref; children?: ReactNode }): ReactElement {
  const title = ruleTitle(domain, r)
  return (
    <span className="ref" tabIndex={0} title={title} aria-label={title}>
      {children ?? `line ${r.line}`}
    </span>
  )
}

/** A figure that reveals its rule on hover and focus, without the dotted mark. */
export function Traced({ domain, r, className, children }: { domain: LoadedDomain; r: Ref | undefined; className?: string; children: ReactNode }): ReactElement {
  if (r === undefined) return <span className={className}>{children}</span>
  return (
    <span className={className} tabIndex={0} title={ruleTitle(domain, r)}>
      {children}
    </span>
  )
}
