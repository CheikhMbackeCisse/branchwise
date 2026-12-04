import type { LoadedDomain, Result } from '../../../engine/types'
import type { RawForm } from '../engine/protocol'

/** JSON with sorted keys, so the same result always exports the same bytes. */
export function stableStringify(v: unknown, indent = 2): string {
  const sort = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(sort)
    if (x !== null && typeof x === 'object') {
      return Object.fromEntries(Object.keys(x as object).sort().map((k) => [k, sort((x as Record<string, unknown>)[k])]))
    }
    return x
  }
  return JSON.stringify(sort(v), null, indent)
}

export function reportOf(domain: LoadedDomain, result: Result, seed: number, form: RawForm): string {
  return stableStringify({
    seed,
    domain: { id: domain.file.id, version: domain.file.version, digest: domain.digest },
    form,
    result,
  })
}

export function downloadReport(domain: LoadedDomain, result: Result, seed: number, form: RawForm): void {
  const blob = new Blob([reportOf(domain, result, seed, form)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${domain.file.id}-v${domain.file.version}-seed${seed}.json`
  a.click()
  URL.revokeObjectURL(url)
}
