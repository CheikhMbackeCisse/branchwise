/**
 * Solves every sample in src/samples/data with the shipped engine and writes
 * the result back into the same file, with the digest of the domain file it
 * was solved against. Run with: npm run precompute (from ui/).
 *
 * The interface compares that digest with the digest of the domain file it
 * loaded. When they differ the stored result is not shown and the position is
 * solved again in the worker.
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { engine, canonicalStringify } from '../../engine/src/index'

const here = dirname(fileURLToPath(import.meta.url))
const dataDir = join(here, '..', 'src', 'samples', 'data')
const domainsDir = join(here, '..', '..', 'domains')
const only = process.argv[2]

for (const name of readdirSync(dataDir).filter((f) => f.endsWith('.json')).sort()) {
  if (only !== undefined && !name.startsWith(only)) continue
  const path = join(dataDir, name)
  const sample = JSON.parse(readFileSync(path, 'utf8')) as {
    domainFile: string
    form: { position: unknown; shocks: unknown }
    seed: number
    digest?: string
    result?: unknown
  }
  const text = readFileSync(join(domainsDir, sample.domainFile), 'utf8')
  const domain = engine.loadDomain(text, sample.domainFile)
  const position = engine.parsePosition(domain, sample.form.position)
  const shocks = engine.parseShocks(domain, sample.form.shocks)
  const t0 = performance.now()
  const result = engine.solve({ domain, position, shocks, seed: sample.seed, mode: 'guarantee' })
  const ms = Math.round(performance.now() - t0)
  const out = { ...sample, digest: domain.digest, result: JSON.parse(canonicalStringify(result)) }
  writeFileSync(path, JSON.stringify(out, null, 1) + '\n')
  console.log(`${name}: ${result.kind} in ${ms} ms`)
}
