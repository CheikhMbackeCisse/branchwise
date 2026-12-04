/**
 * The browser's own model code (ui/src/llm) against the real proxy, in
 * process. If the browser's prompts and the proxy's idea of the two operations
 * drift apart, this fails. Only the provider's endpoint is scripted.
 */
import { describe, expect, it } from 'vitest'
import { emptyForm, fillForm, validateFormReply } from '../../ui/src/llm/form.ts'
import { explain, renderTemplate } from '../../ui/src/llm/prose.ts'
import { createHttpTransport } from '../../ui/src/llm/transport.ts'
import { createGroqProvider } from '../groq.ts'
import { createLlmHandler } from '../llm-handler.ts'
import { DOMAINS, FIRST, guaranteed, notGuaranteed, refuted, SECOND } from './helpers.ts'

/** The proxy behind a fetch the browser transport can use, with the provider answering `content`. */
function wired(content: string) {
  const upstream: string[] = []
  const handle = createLlmHandler({
    provider: createGroqProvider({
      getKey: () => 'gsk_contract',
      fetch: (async (_url: string, init: RequestInit) => {
        upstream.push(String(init.body))
        return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 })
      }) as unknown as typeof fetch,
    }),
    domains: () => DOMAINS,
    warn: () => {},
  })
  const browserFetch = (async (input: string, init: RequestInit = {}) => {
    const url = new URL(input, 'http://local')
    const body = init.body === undefined ? new Uint8Array() : new TextEncoder().encode(String(init.body))
    const r = await handle({ method: init.method ?? 'GET', query: url.searchParams, contentType: 'application/json', body })
    return new Response(r.body, { status: r.status, headers: r.headers })
  }) as unknown as typeof fetch
  return { transport: createHttpTransport({ fetch: browserFetch }), upstream }
}

describe('free text into a form, browser and proxy together', () => {
  it('fills the same fields the browser alone would accept, for every shipped domain', async () => {
    const answers: Record<string, unknown> = {
      [FIRST.id]: { income: 4000, charges: 3000, cash: 'unknown', debts: [{ name: 'Card', balance: 15000, rate: 19.9, minimum: 400, variable: true, extra: 1 }], other: 1 },
      [SECOND.id]: { days: 5, panel_wp: 3000, efficiency_pct: 400 },
    }
    for (const d of DOMAINS) {
      const raw = answers[d.id] ?? {}
      const { transport, upstream } = wired(JSON.stringify(raw))
      const filled = await fillForm(d.position_schema, 'My situation, in my words.', transport)
      expect(filled.source, d.id).toBe('model')
      expect(upstream, d.id).toHaveLength(1)
      // the proxy's filter does not change what the browser keeps
      expect(filled.values).toEqual(validateFormReply(d.position_schema, raw).values)
      expect(filled.fields).toEqual(validateFormReply(d.position_schema, raw).fields)
    }
  })

  it('falls back to the empty form with a note when the proxy has no key', async () => {
    const handle = createLlmHandler({ provider: createGroqProvider({ getKey: () => undefined }), domains: () => DOMAINS, warn: () => {} })
    const transport = createHttpTransport({
      fetch: (async () => {
        const r = await handle({ method: 'POST', query: new URLSearchParams(), contentType: 'application/json', body: new Uint8Array() })
        return new Response(r.body, { status: r.status, headers: r.headers })
      }) as unknown as typeof fetch,
    })
    const filled = await fillForm(FIRST.position_schema, 'I earn 4000.', transport)
    expect(filled).toEqual(emptyForm(FIRST.position_schema, 'The model is off. Fill the form by hand.'))
  })
})

describe('a result into prose, browser and proxy together', () => {
  it('passes prose that uses only figures of the result', async () => {
    for (const r of [guaranteed(FIRST), notGuaranteed(FIRST), refuted(FIRST), guaranteed(SECOND, 'count')]) {
      const prose = r.kind === 'refuted' ? 'The plan fails at step 7.' : 'At most 21 months whatever happens, or 17 and 14 in the projections.'
      const fits = r.kind !== 'not_guaranteed'
      const { transport } = wired(prose)
      const out = await explain(r, { transport })
      if (fits) expect(out, r.kind).toMatchObject({ source: 'model', text: prose })
      else expect(out.source, r.kind).toBe('template')
    }
  })

  it('shows the template when the model invents a figure, and the proxy refused it before the browser saw it', async () => {
    const { transport } = wired('Debt free in 20 months.')
    const r = guaranteed(FIRST)
    const out = await explain(r, { transport })
    expect(out.source).toBe('template')
    expect(out.text).toBe(renderTemplate(r))
  })
})
