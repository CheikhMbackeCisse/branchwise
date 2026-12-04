/** What the conversation column renders. Every figure inside comes from an engine Result. */
import type { Reading, Ref, Result } from '../../../engine/types'

export type GuaranteedResult = Extract<Result, { kind: 'guaranteed' }>
export type RefutedResult = Extract<Result, { kind: 'refuted' }>

/**
 * The answer to one question. proved is the engine's guarantee. yourPlan is
 * the strategy the user proposed: refuted inside the declared limits, and its
 * favourable reading (a projection) from a replay with no shock.
 */
export interface Answer {
  readonly proved: GuaranteedResult
  readonly yourPlan?: { readonly refuted: RefutedResult; readonly calm: Reading }
}

/** Model text. A Ref inside it is drawn from the result, never from the model. */
export type ProseSegment = string | { readonly ref: Ref }

export interface AnswerProse {
  /** 'template' when the guard rejected the model or the model was off. */
  readonly source: 'model' | 'template'
  readonly heading: string
  readonly body: readonly ProseSegment[]
  readonly note?: string
}

export type Turn =
  | { readonly kind: 'user'; readonly text: string; readonly short?: boolean }
  | { readonly kind: 'assistant'; readonly text: string }
  | { readonly kind: 'answer'; readonly answer: Answer; readonly prose: AnswerProse }
