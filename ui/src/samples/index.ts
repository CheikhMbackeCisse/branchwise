import type { Result } from '../../../engine/types'
import type { RawForm } from '../engine/protocol'

/**
 * A sample is a position, its declared shocks and the result the shipped
 * engine produced for them, solved ahead of time by tools/precompute-samples.ts.
 * A click on a sample shows that result with no computation. The result is only
 * trusted when `digest` matches the digest of the domain file that was loaded.
 */
export interface Sample {
  readonly id: string
  readonly title: string
  readonly question: string
  readonly domainFile: string
  readonly seed: number
  readonly form: RawForm
  readonly digest: string | null
  readonly result: Result | null
}

const mods = import.meta.glob('./data/*.json', { eager: true, import: 'default' }) as Record<string, Sample>

export const SAMPLES: readonly Sample[] = Object.keys(mods)
  .sort()
  .map((k) => mods[k] as Sample)
