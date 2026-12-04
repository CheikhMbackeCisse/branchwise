/**
 * Requirement 8.3: a visitor who clicks a sample scenario gets a result with
 * no model call and no account, and costs nothing. This test fails if a sample
 * makes any network call, to the proxy or anywhere else, even one whose
 * failure is caught and hidden, and if it calls any of the model services,
 * even the offline stub.
 *
 * What a click runs, read from ui/ (owned by the interface):
 *   ui/src/samples/index.ts      SAMPLES, each with its domain file name, the
 *                                digest it was solved against and the result
 *   ui/src/domain/sources.ts     the domain files, bundled as text
 *   App.openSample               loads the named file, and shows the stored
 *                                result when the digest matches; otherwise it
 *                                asks the user to re-solve, which is not one click
 *
 * openSample itself is React state and is not run here. When ui/src/samples
 * exports answerSample(id, { transport }) returning { result }, the test calls
 * that instead, with the real HTTP transport to /api/llm, so that the click
 * code itself is checked.
 */
import http from 'node:http'
import { describe, expect, it } from 'vitest'
import type { Result } from '../../engine/types.ts'
import { explain } from '../../ui/src/llm/prose.ts'
import { createHttpTransport, type LlmTransport } from '../../ui/src/llm/transport.ts'
import { guaranteed } from './helpers.ts'
import { installTripwire, withoutNetwork } from './network-tripwire.ts'

interface SampleLike {
  readonly id: string
  readonly domainFile?: string
  readonly digest?: string | null
  readonly result?: Result | null
}

interface Loaded {
  readonly samples: {
    readonly SAMPLES: readonly SampleLike[]
    readonly answerSample?: (id: string, deps: { readonly transport?: LlmTransport }) => { result: Result } | Promise<{ result: Result }>
  }
  readonly sources: { readonly DOMAIN_SOURCES: readonly { readonly label: string; readonly text: string }[] }
  readonly engine: typeof import('../../engine/src/index.ts')
  readonly model: { readonly model: Record<string, unknown> }
}

const RESULT_KINDS = ['guaranteed', 'not_guaranteed', 'refuted']
const MODEL_SERVICES = ['parseToForm', 'explainResult', 'transcribe']

// Paths in variables: a missing file is a failing test with a message, not a file that will not load.
const SAMPLES_ENTRY = '../../ui/src/samples/index.ts'
const SOURCES_ENTRY = '../../ui/src/domain/sources.ts'
const MODEL_ENTRY = '../../ui/src/services/model.ts'

/** Even loading the samples, the bundled domain files and the engine must not reach the network. */
const loaded = await withoutNetwork(
  async (): Promise<Loaded> => ({
    samples: await import(/* @vite-ignore */ SAMPLES_ENTRY),
    sources: await import(/* @vite-ignore */ SOURCES_ENTRY),
    engine: await import('../../engine/src/index.ts'),
    model: await import(/* @vite-ignore */ MODEL_ENTRY),
  }),
)
const samples = loaded.value?.samples.SAMPLES ?? []

/** Replaces every model service with a trap that records the call, for the length of fn. */
async function withoutModel<T>(fn: () => Promise<T>): Promise<{ result: T; modelCalls: string[] }> {
  const services = loaded.value!.model.model
  const modelCalls: string[] = []
  const saved = MODEL_SERVICES.map((k) => [k, services[k]] as const)
  for (const k of MODEL_SERVICES) {
    services[k] = async () => {
      modelCalls.push(k)
      throw new Error(`model service ${k} called during a sample scenario`)
    }
  }
  try {
    return { result: await fn(), modelCalls }
  } finally {
    for (const [k, v] of saved) services[k] = v
  }
}

/** One click on a sample, as far as it can be run without React. */
async function click(sample: SampleLike): Promise<Result | null | undefined> {
  const { samples: mod, sources, engine } = loaded.value!
  if (typeof mod.answerSample === 'function') return (await mod.answerSample(sample.id, { transport: createHttpTransport() })).result
  const source = sources.DOMAIN_SOURCES.find((d) => d.label === sample.domainFile)
  if (source === undefined) throw new Error(`${sample.id} names ${String(sample.domainFile)}, which is not a shipped domain file`)
  const domain = engine.loadDomain(source.text, source.label)
  if (sample.digest !== domain.digest) {
    throw new Error(`${sample.id} was solved against another version of ${source.label}, so a click asks for a new solve instead of answering`)
  }
  return sample.result
}

describe('the sample scenarios', () => {
  it('are shipped, at least three of them, and load with no network call', () => {
    expect(loaded.error, 'the samples, the domain sources or the model services failed to load').toBeUndefined()
    expect(loaded.calls, 'loading reached the network').toEqual([])
    expect(samples.length, 'requirement 8.3 asks for at least three sample scenarios').toBeGreaterThanOrEqual(3)
    expect(new Set(samples.map((s) => s.id)).size, 'sample ids must be distinct').toBe(samples.length)
  })

  for (const sample of samples) {
    it(`${sample.id} reaches a result in one click, with no network call and no model call`, async () => {
      const run = await withoutNetwork(() => withoutModel(() => click(sample)))
      expect(run.calls, `${sample.id} reached the network`).toEqual([])
      expect(run.error, `${sample.id} threw`).toBeUndefined()
      expect(run.value!.modelCalls, `${sample.id} called the model`).toEqual([])
      expect(RESULT_KINDS, `${sample.id} did not reach a result`).toContain(run.value!.result?.kind)
    })
  }
})

describe('the traps this test relies on', () => {
  it('catch a sample that asks the model for prose, even though the template hides the failure', async () => {
    const run = await withoutNetwork(() => explain(guaranteed(), { transport: createHttpTransport() }))
    expect(run.error).toBeUndefined()
    expect(run.value!.source).toBe('template')
    expect(run.calls).toEqual(['fetch /api/llm'])
  })

  it('catch a call to a model service, even the offline stub that never reaches the network', async () => {
    const services = loaded.value!.model.model as Record<string, (...a: unknown[]) => Promise<unknown>>
    const run = await withoutNetwork(() => withoutModel(() => services.explainResult!(guaranteed()).catch(() => null)))
    expect(run.calls).toEqual([])
    expect(run.value!.modelCalls).toEqual(['explainResult'])
  })

  it('catch a static fetch, a Node request and a socket, even when the error is swallowed', async () => {
    const run = await withoutNetwork(async () => {
      for (const attempt of [() => fetch('/samples/one.json'), () => http.get('http://localhost:9/'), () => new WebSocket('ws://localhost:9/')]) {
        try {
          await attempt()
        } catch {
          // swallowed on purpose: the attempt is still recorded
        }
      }
    })
    expect(run.calls).toEqual(['fetch /samples/one.json', 'http.get http://localhost:9/', 'WebSocket ws://localhost:9/'])
  })

  it('put everything back afterwards', async () => {
    const before = [globalThis.fetch, http.request, http.get]
    installTripwire().restore()
    expect([globalThis.fetch, http.request, http.get]).toEqual(before)
    const services = loaded.value!.model.model
    const savedServices = MODEL_SERVICES.map((k) => services[k])
    await withoutModel(async () => null)
    expect(MODEL_SERVICES.map((k) => services[k])).toEqual(savedServices)
  })
})
