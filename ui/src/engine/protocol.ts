import type { DomainIssue, Figure, LoadedDomain, Reading, Result, Strategy } from '../../../engine/types'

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
  /** The user's own strategy, replayed against every line the declared limits allow. */
  | { readonly type: 'refute'; readonly id: number; readonly domainId: string; readonly form: RawForm; readonly seed: number; readonly strategy: Strategy }

/**
 * A replay of the user's own strategy.
 *
 * result is engine.solve in replay mode against the declared shocks: refuted,
 * with the first step some allowed line defeats it, or guaranteed when no
 * allowed line does.
 *
 * calm is the strategy's favourable reading: the same strategy replayed by the
 * engine with every shock's budget at zero. Its kind is 'projection' and the
 * interface never calls it anything else. It is null when the strategy fails
 * even with nothing going wrong; calmFailsAt then holds that step.
 */
export interface Replay {
  readonly result: Result
  readonly calm: Reading | null
  readonly calmFailsAt: Figure | null
}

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
  | { readonly type: 'replayed'; readonly id: number; readonly replay: Replay }
  | { readonly type: 'issues'; readonly id: number; readonly where: 'position' | 'shocks'; readonly issues: readonly DomainIssue[] }
  | { readonly type: 'failed'; readonly id: number; readonly message: string }

