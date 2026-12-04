/**
 * Canonical serialisation: sorted keys, integers only, undefined fields left
 * out. Two equal results give byte identical text.
 */
export function canonicalStringify(value: unknown): string {
  if (value === null) return 'null'
  switch (typeof value) {
    case 'number':
      if (!Number.isSafeInteger(value)) throw new Error(`canonical form holds integers only, got ${value}`)
      return String(value)
    case 'string':
      return JSON.stringify(value)
    case 'boolean':
      return value ? 'true' : 'false'
    case 'object': {
      if (Array.isArray(value)) return '[' + value.map((v) => (v === undefined ? 'null' : canonicalStringify(v))).join(',') + ']'
      const obj = value as Record<string, unknown>
      const keys = Object.keys(obj).filter((k) => obj[k] !== undefined && typeof obj[k] !== 'function').sort()
      return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalStringify(obj[k])).join(',') + '}'
    }
    default:
      throw new Error(`canonical form cannot hold a ${typeof value}`)
  }
}
