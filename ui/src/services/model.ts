/**
 * The language model contract, as the interface uses it. The model is reached
 * through these three calls only. All three are async, none of them throws,
 * and each falls back inside itself.
 *
 * Today they are served by the stub below, which is the template path: it
 * fills nothing, writes nothing and hears nothing, and says so through
 * `source`. The real implementation lives in ui/src/llm and replaces the
 * `model` export at the bottom of this file.
 */
import type { PositionSchema, Result } from '../../../engine/types'

export interface FormReply {
  /** Values by field path, for example "income" or "debts[0].balance". Never a guess. */
  readonly fields: Readonly<Record<string, unknown>>
  /** The paths the model filled. */
  readonly filled: readonly string[]
  /** The paths it left empty. */
  readonly empty: readonly string[]
}

export interface ExplainReply {
  readonly prose: string
  /** 'template' means the interface shows its own plain rendering and `prose` is ignored. */
  readonly source: 'model' | 'template'
  /** Sentences the guard dropped because they held a figure the result does not hold. */
  readonly rejected: readonly string[]
}

export interface ModelServices {
  parseToForm(text: string, schema: PositionSchema): Promise<FormReply>
  explainResult(result: Result): Promise<ExplainReply>
  transcribe(blob: Blob): Promise<{ readonly text: string }>
}

export function schemaPaths(schema: PositionSchema): string[] {
  const out: string[] = []
  for (const [name, spec] of Object.entries(schema)) {
    if (spec.type === 'list') out.push(...Object.keys(spec.item).map((k) => `${name}[].${k}`))
    else out.push(name)
  }
  return out
}

const stub: ModelServices = {
  async parseToForm(_text, schema) {
    return { fields: {}, filled: [], empty: schemaPaths(schema) }
  },
  async explainResult() {
    return { prose: '', source: 'template', rejected: [] }
  },
  async transcribe() {
    return { text: '' }
  },
}

export const model: ModelServices = stub
