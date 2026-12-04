/**
 * The language model contract, as the interface uses it. The model is reached
 * through these calls only. All are async, none of them throws, and each
 * falls back inside itself and says so in one line.
 *
 * The implementation is ui/src/llm through the /api/llm proxy. The stub at the
 * bottom stays reachable behind a flag, so the offline path can be run on
 * purpose:
 *   - the URL query ?model=off, or
 *   - VITE_BRANCHWISE_MODEL=off at build time.
 * With the flag off and no key on the server, the real path runs and the
 * proxy answers 503: that is the no-key path, and it falls back the same way.
 *
 * A stored sample never comes here. It is answered with renderTemplate.
 */
import type { PositionSchema, Result } from '../../../engine/types'
import { FMT } from '../format'
import { createHttpTransport, explainResult as llmExplain, parseToForm as llmParse, transcribe as llmTranscribe, voiceAvailable, type LlmTransport } from '../llm'

export interface FormReply {
  /** Values by field path, for example "income" or "debts[0].balance", in the units parsePosition reads. Never a guess. */
  readonly fields: Readonly<Record<string, unknown>>
  /** The paths the model filled. */
  readonly filled: readonly string[]
  /** The paths it left empty. */
  readonly empty: readonly string[]
  /** One line for the screen when the model was not used or gave nothing. */
  readonly note?: string
}

export interface ExplainReply {
  readonly prose: string
  /** 'template' means the interface shows its own plain rendering and `prose` is ignored. */
  readonly source: 'model' | 'template'
  /** Figures the guard found in the model's prose that the result does not hold. */
  readonly rejected: readonly string[]
  /** One line for the screen when the template stands in for the model. */
  readonly note?: string
}

export interface ModelServices {
  /** 'live' calls the proxy; 'off' is the stub, by the flag. */
  readonly mode: 'live' | 'off'
  parseToForm(text: string, schema: PositionSchema): Promise<FormReply>
  explainResult(result: Result, tightPointLabel?: string): Promise<ExplainReply>
  /** Whether a voice note can be taken and transcribed here. */
  voiceAvailable(): Promise<boolean>
  transcribe(blob: Blob): Promise<{ readonly text: string; readonly note?: string }>
}

export function schemaPaths(schema: PositionSchema): string[] {
  const out: string[] = []
  for (const [name, spec] of Object.entries(schema)) {
    if (spec.type === 'list') out.push(...Object.keys(spec.item).map((k) => `${name}[].${k}`))
    else out.push(name)
  }
  return out
}

/** { debts: [{ balance: 1 }] } as { "debts[0].balance": 1 }, the shape applyFields reads. */
function flatten(values: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(values)) {
    if (Array.isArray(v)) {
      v.forEach((item, i) => {
        for (const [f, x] of Object.entries(item as Record<string, unknown>)) out[`${k}[${i}].${f}`] = x
      })
    } else out[k] = v
  }
  return out
}

function live(transport: LlmTransport): ModelServices {
  return {
    mode: 'live',
    async parseToForm(text, schema) {
      const fill = await llmParse(schema, text, transport)
      return {
        fields: flatten(fill.values),
        filled: fill.fields.filter((f) => f.status === 'filled').map((f) => f.path),
        empty: fill.fields.filter((f) => f.status === 'empty').map((f) => f.path),
        ...(fill.note === undefined ? {} : { note: fill.note }),
      }
    },
    async explainResult(result, tightPointLabel) {
      const e = await llmExplain(result, { ...FMT, transport, ...(tightPointLabel === undefined ? {} : { tightPointLabel }) })
      return {
        prose: e.source === 'model' ? e.text : '',
        source: e.source,
        rejected: e.rejection?.offending ?? [],
        ...(e.note === undefined ? {} : { note: e.note }),
      }
    },
    voiceAvailable: () => voiceAvailable(transport),
    async transcribe(blob) {
      const t = await llmTranscribe(blob, transport)
      return t.ok ? { text: t.text } : { text: '', note: t.note }
    },
  }
}

const OFF_NOTE = 'The model is switched off here. Fill the form by hand.'

const stub: ModelServices = {
  mode: 'off',
  async parseToForm(_text, schema) {
    return { fields: {}, filled: [], empty: schemaPaths(schema), note: OFF_NOTE }
  },
  async explainResult() {
    return { prose: '', source: 'template', rejected: [] }
  },
  async voiceAvailable() {
    return false
  },
  async transcribe() {
    return { text: '', note: 'The model is switched off here. Type it instead.' }
  },
}

function flagOff(): boolean {
  if (import.meta.env['VITE_BRANCHWISE_MODEL'] === 'off') return true
  if (typeof location === 'undefined') return false
  return new URLSearchParams(location.search).get('model') === 'off'
}

export const model: ModelServices = flagOff() ? stub : live(createHttpTransport())
