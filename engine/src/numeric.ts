/** Integer helpers. Every value the engine computes is an integer numerator at a known scale. */

export class EngineError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'EngineError'
  }
}

function overflow(): never {
  throw new EngineError('integer overflow: a value left the safe integer range')
}

export function add(a: number, b: number): number {
  const r = a + b
  if (!Number.isSafeInteger(r)) overflow()
  return r
}

export function sub(a: number, b: number): number {
  const r = a - b
  if (!Number.isSafeInteger(r)) overflow()
  return r
}

export function mul(a: number, b: number): number {
  const r = a * b
  if (!Number.isSafeInteger(r)) overflow()
  return r
}

/** Exact floor division of integers, d > 0. */
export function floorDiv(n: number, d: number): number {
  let q = Math.floor(n / d)
  let r = n - q * d
  if (r < 0) { q -= 1; r += d }
  if (r >= d) { q += 1 }
  return q
}

export function ceilDiv(n: number, d: number): number {
  return -floorDiv(-n, d)
}

/** n / d rounded half away from zero, d > 0. The one rounding rule of the engine. */
export function roundDiv(n: number, d: number): number {
  if (d === 1) return n
  const an = n < 0 ? -n : n
  let q = Math.floor(an / d)
  let r = an - q * d
  if (r < 0) { q -= 1; r += d }
  if (r >= d) { q += 1; r -= d }
  if (2 * r >= d) q += 1
  return n < 0 ? -q : q
}

export function gcd(a: number, b: number): number {
  a = Math.abs(a); b = Math.abs(b)
  while (b !== 0) { const t = a % b; a = b; b = t }
  return a
}

export function lcm(a: number, b: number): number {
  return mul(a / gcd(a, b), b)
}

/**
 * Reads a decimal written in text into an integer at the given scale.
 * '0.33' at 10000 is 3300. More places than the scale allows is an error.
 */
export function decimalToScaled(text: string, scale: number): number | null {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text)
  if (!m) return null
  const places = Math.round(Math.log10(scale))
  const frac = m[3] ?? ''
  if (frac.length > places) return null
  const digits = (m[2] ?? '0') + frac.padEnd(places, '0')
  const v = Number(digits)
  if (!Number.isSafeInteger(v)) return null
  return m[1] === '-' ? -v : v
}

/** A literal in an expression: numerator and the power of ten it is scaled by. */
export function literal(text: string): { num: number; scale: number } | null {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(text)
  if (!m) return null
  const frac = m[2] ?? ''
  const scale = 10 ** frac.length
  const num = Number((m[1] ?? '0') + frac)
  if (!Number.isSafeInteger(num) || !Number.isSafeInteger(scale)) return null
  return { num, scale }
}

/** Murmur3 finaliser. Used only to permute exploration order from a seed. */
export function mix32(a: number, b: number, c: number): number {
  let h = (a ^ Math.imul(b, 0x9e3779b1) ^ Math.imul(c, 0x85ebca6b)) >>> 0
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  h ^= h >>> 16
  return h >>> 0
}
