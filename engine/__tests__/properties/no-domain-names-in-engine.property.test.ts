/**
 * The boundary (architecture.md, testing.md). No file under engine/ may name
 * a domain. The names come from outside engine/: the id and the file stem of
 * every file in domains/, and the terms in config/forbidden-terms.json.
 * Matching ignores case and also finds a name inside a longer word.
 */
import { readFileSync } from 'node:fs'
import { relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ENGINE_DIR, ROOT, filesUnder, forbiddenTerms, shippedDomains } from '../shipped'

function domainNames(): string[] {
  const names = new Set<string>()
  for (const { file, text } of shippedDomains()) {
    const parsed = JSON.parse(text) as { id?: unknown }
    if (typeof parsed.id !== 'string' || parsed.id === '') throw new Error(`domains/${file} has no id`)
    names.add(parsed.id.toLowerCase())
    names.add(file.replace(/(\.v\d+)?\.json$/, '').toLowerCase())
  }
  for (const t of forbiddenTerms()) names.add(t.toLowerCase())
  return [...names]
}

describe('no domain names in engine', () => {
  it('finds at least one name to look for', () => {
    expect(domainNames().length).toBeGreaterThan(0)
  })

  it('no file under engine/ contains any of them', () => {
    const names = domainNames()
    const hits: string[] = []
    for (const path of filesUnder(ENGINE_DIR)) {
      const lines = readFileSync(path, 'utf8').toLowerCase().split('\n')
      lines.forEach((line, n) => {
        for (const name of names) if (line.includes(name)) hits.push(`${relative(ROOT, path)}:${n + 1}: ${name}`)
      })
    }
    expect(hits).toEqual([])
  })
})
