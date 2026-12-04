import type { LoadedDomain, Result } from '../../../engine/types'
import type { RawForm } from '../engine/protocol'
import type { ExplainReply } from '../services/model'
import type { FormState } from './formState'

export type Message =
  | { readonly kind: 'user'; readonly id: number; readonly text: string }
  | { readonly kind: 'text'; readonly id: number; readonly text: string }
  | {
      readonly kind: 'form'
      readonly id: number
      readonly domainId: string
      readonly form: FormState
      /** Paths the model filled, shown next to the form. Empty when the form is filled by hand. */
      readonly filled: number
      readonly empty: number
      readonly status: 'open' | 'solving' | 'closed'
      /** Messages by field path, from the parsers. */
      readonly issues: Readonly<Record<string, string>>
      readonly issueNote: string
    }
  | { readonly kind: 'solving'; readonly id: number; readonly states: number; readonly step: number; readonly startedAt: number }
  | {
      readonly kind: 'result'
      readonly id: number
      readonly domainId: string
      readonly raw: RawForm
      readonly result: Result
      readonly seed: number
      readonly fromSample: boolean
      readonly explain: ExplainReply | null
    }

export interface Thread {
  readonly id: number
  readonly title: string
  readonly domainId: string
  readonly messages: readonly Message[]
}

export type DomainMap = Readonly<Record<string, LoadedDomain>>

export type TabId = 'plan' | 'readings' | 'assumptions' | 'rules'
export const TAB_LABELS: Readonly<Record<TabId, string>> = {
  plan: 'The plan',
  readings: 'Readings',
  assumptions: 'Assumptions',
  rules: 'Rules',
}
export const ALL_TABS: readonly TabId[] = ['plan', 'readings', 'assumptions', 'rules']
