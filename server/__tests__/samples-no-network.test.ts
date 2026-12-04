/**
 * Requirement 8.3: a visitor who clicks a sample scenario gets a result with
 * no model call and no account, and costs nothing. This test fails if a sample
 * makes any network call, to the proxy or anywhere else, even one whose
 * failure is caught and hidden.
 *
 * The contract it reads, in ui/src/samples/index.ts (owned by the interface):
 *
 *   export const SAMPLES: readonly { readonly id: string }[]       at least three
 *   export function answerSample(
 *     id: string,
 *     deps: { readonly transport?: LlmTransport },
 *   ): { result: Result } | Promise<{ result: Result }>
 *
 * answerSample is what one click runs: from the shipped artefact to the
 * result and the text on screen. It is given the real HTTP transport to
 * /api/llm, the one the rest of the app uses, so that a sample which reaches
 * for the model is caught here. It must run in Node: no DOM, no Worker.
 */
import { existsSync } from 'node:fs'
import http from 'node:http'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import type { Result } from '../../engine/types.ts'
import { explain } from '../../ui/src/llm/prose.ts'
import { createHttpTransport, type LlmTransport } from '../../ui/src/llm/transport.ts'
import { guaranteed } from './helpers.ts'
import { installTripwire, withoutNetwork } from './network-tripwire.ts'

interface SamplesModule {
  readonly SAMPLES: readonly { readonly id: string }[]
  answerSample(id: string, deps: { readonly transport?: LlmTransport }): { result: Result } | Promise<{ result: Result }>
}

const ENTRY = '../../ui/src/samples/index.ts'
const ENTRY_PATH = fileURLToPath(new URL(ENTRY, import.meta.url))
const MISSING =
  'ui/src/samples/index.ts does not exist yet. Requirement 8.3 needs at least three sample scenarios, each answered with no network call. ' +
  'Export SAMPLES (each with an id) and answerSample(id, { transport }) returning { result }; see the header of this test.'

const RESULT_KINDS = ['guaranteed', 'not_guaranteed', 'refuted']

/** Even loading the samples must not reach the network. */
const loaded = existsSync(ENTRY_PATH) ? await withoutNetwork(() => import(/* @vite-ignore */ ENTRY) as Promise<SamplesModule>) : null
const samples = loaded?.value?.SAMPLES ?? []

describe('the sample scenarios', () => {
  it('are shipped, at least three of them, and load with no network call', () => {
    expect(loaded, MISSING).not.toBeNull()
    expect(loaded!.error, 'ui/src/samples/index.ts failed to load').toBeUndefined()
    expect(loaded!.calls, 'loading the samples reached the network').toEqual([])
    expect(typeof loaded!.value!.answerSample, 'ui/src/samples/index.ts must export answerSample').toBe('function')
    expect(samples.length, 'requirement 8.3 asks for at least three sample scenarios').toBeGreaterThanOrEqual(3)
    expect(new Set(samples.map((s) => s.id)).size, 'sample ids must be distinct').toBe(samples.length)
  })

  for (const sample of samples) {
    it(`${sample.id} reaches a result with no network call`, async () => {
      const run = await withoutNetwork(() => loaded!.value!.answerSample(sample.id, { transport: createHttpTransport() }))
      expect(run.calls, `${sample.id} reached the network`).toEqual([])
      expect(run.error, `${sample.id} threw`).toBeUndefined()
      expect(RESULT_KINDS, `${sample.id} did not reach a result`).toContain(run.value?.result?.kind)
    })
  }
})

describe('the tripwire this test relies on', () => {
  it('catches a sample that asks the model for prose, even though the failure is hidden by the template', async () => {
    const run = await withoutNetwork(async () => ({ result: guaranteed(), text: await explain(guaranteed(), { transport: createHttpTransport() }) }))
    expect(run.error).toBeUndefined()
    expect(run.value!.text.source).toBe('template')
    expect(run.calls).toEqual(['fetch /api/llm'])
  })

  it('catches a static fetch, a socket and a lookup from Node', async () => {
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

  it('puts everything back afterwards', () => {
    const before = [globalThis.fetch, http.request, http.get]
    installTripwire().restore()
    expect([globalThis.fetch, http.request, http.get]).toEqual(before)
  })

  it('does not get in the way of loading code', async () => {
    const run = await withoutNetwork(() => import('../../engine/src/index.ts'))
    expect(run.error).toBeUndefined()
    expect(typeof run.value!.solve).toBe('function')
    expect(run.calls).toEqual([])
  })
})
