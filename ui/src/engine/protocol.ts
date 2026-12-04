import type { DomainIssue, LoadedDomain, Result } from '../../../engine/types'

/** Raw form values as the interface holds them. Rates and fractions are decimal text. */
export interface RawForm {
  readonly position: Record<string, unknown>
  readonly shocks: Record<string, unknown>
}

export interface DomainSource {
  readonly label: string
  readonly text: string
}

export type ToWorker =
  | { readonly type: 'load'; readonly id: number; readonly files: readonly DomainSource[] }
  | { readonly type: 'solve'; readonly id: number; readonly domainId: string; readonly form: RawForm; readonly seed: number }

export interface DomainEntry {
  readonly label: string
  readonly domain: LoadedDomain
}

export interface LoadFailure {
  readonly label: string
  readonly issues: readonly DomainIssue[]
}

export type FromWorker =
  | { readonly type: 'loaded'; readonly id: number; readonly domains: readonly DomainEntry[]; readonly failures: readonly LoadFailure[] }
  | { readonly type: 'progress'; readonly id: number; readonly step: number; readonly states: number }
  | { readonly type: 'done'; readonly id: number; readonly result: Result }
  | { readonly type: 'issues'; readonly id: number; readonly where: 'position' | 'shocks'; readonly issues: readonly DomainIssue[] }
  | { readonly type: 'failed'; readonly id: number; readonly message: string }

