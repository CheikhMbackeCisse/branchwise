import { describe, expect, it } from 'vitest'
import { buildProseMessages, buildReadout, explain, renderTemplate } from '../prose'
import { fakeTransport, GUARANTEED, NOT_GUARANTEED, UNRESOLVED } from './fixtures'

describe('what the model is given', () => {
  it('is the readout and nothing else', () => {
    const { readout } = buildReadout(GUARANTEED)!
    const { system, user } = buildProseMessages(readout)
    expect(system).not.toContain('4417')
    const sent = user
    expect(Object.keys(readout).sort()).toEqual(['kind', 'readings', 'scope'])
    // not the seed, the horizon, the table root, the position, the plan, a trace or a raw integer in the data
    for (const forbidden of ['4417', 'tableRootKey', 'firstMove', 'trace', 'position', 'horizon', 'domainDigest', '123456']) {
      expect(sent, forbidden).not.toContain(forbidden)
    }
    expect(user).toContain('1,234.56')
  })

  it('tells the model to write quantities that are not in the data as words', () => {
    expect(buildProseMessages(buildReadout(GUARANTEED)!.readout).system).toMatch(/as a word/)
  })

  it('has no readout for an unresolved position, so the model is not asked', async () => {
    expect(buildReadout(UNRESOLVED)).toBeNull()
    const t = fakeTransport({ text: { ok: true, text: 'anything' } })
    const e = await explain(UNRESOLVED, { transport: t })
    expect(t.calls).toHaveLength(0)
    expect(e.source).toBe('template')
    expect(e.text).toMatch(/neither a guarantee nor a defeat/)
    expect(e.text).not.toContain('9999999')
  })
})

describe('the plain template', () => {
  it('formats the result object directly and carries the scope next to the guarantee', () => {
    const text = renderTemplate(GUARANTEED, { currency: '€' })
    expect(text).toContain('Debt free in at most 21 months')
    expect(text).toContain('€1,234.56')
    expect(text).toContain('The proof holds for this model and these limits only.')
  })

  it('labels projections as projections and never calls them proved or guaranteed', () => {
    const lines = renderTemplate(GUARANTEED).split('\n').filter((l) => l.startsWith('Projection only.'))
    expect(lines).toHaveLength(2)
    for (const l of lines) expect(l).not.toMatch(/proved|guaranteed|certain/i)
  })

  it('presents no guarantee as a result', () => {
    expect(renderTemplate(NOT_GUARANTEED)).toMatch(/^No guarantee exists/)
  })

  it('has no em dash', () => {
    for (const r of [GUARANTEED, NOT_GUARANTEED, UNRESOLVED]) expect(renderTemplate(r)).not.toMatch(/[\u2014\u2013]/)
  })
})

describe('explain falls back without losing the result', () => {
  const cases: [string, Parameters<typeof fakeTransport>[0], RegExp][] = [
    ['no key', { text: { ok: false, reason: 'nokey' } }, /model is off/],
    ['no network', { text: { ok: false, reason: 'offline' } }, /model is off/],
    ['rate limit', { text: { ok: false, reason: 'busy', retryAfterSeconds: 3 } }, /model is busy/],
    ['a failed call', { text: { ok: false, reason: 'failed' } }, /did not answer/],
    ['the proxy guard dropped the prose', { text: { ok: false, reason: 'invented' } }, /figure that is not in the result/],
  ]
  for (const [name, script, note] of cases) {
    it(`${name}: template and one line`, async () => {
      const e = await explain(GUARANTEED, { transport: fakeTransport(script) })
      expect(e.source).toBe('template')
      expect(e.text).toBe(renderTemplate(GUARANTEED))
      expect(e.note).toMatch(note)
      expect(e.note).not.toContain('\n')
    })
  }

  it('asks nothing when there is no transport', async () => {
    const e = await explain(GUARANTEED)
    expect(e).toEqual({ text: renderTemplate(GUARANTEED), source: 'template' })
  })
})
