/**
 * Helpers the generated step code calls. Generated code holds numeric
 * literals, array indices and calls to these, nothing else.
 */
import { EngineError, add, mul, roundDiv, sub } from '../numeric'

export interface Choices {
  /** Records a write when tracing, null otherwise. */
  t: ((slot: number, from: number, to: number, ref: number) => void) | null
  /** Picks one of k open alternatives. The caller enumerates every sequence of picks. */
  choose(k: number): number
}

/** Enumerates every sequence of picks a run of the rules asks for. */
export class ChoiceScript implements Choices {
  t: ((slot: number, from: number, to: number, ref: number) => void) | null = null
  private picks: number[] = []
  private arity: number[] = []
  private pos = 0

  reset(): void {
    if (this.picks.length !== 0) {
      this.picks = []
      this.arity = []
    }
    this.pos = 0
  }

  choose(k: number): number {
    if (this.pos < this.picks.length) return this.picks[this.pos++]!
    this.picks.push(0)
    this.arity.push(k)
    this.pos++
    return 0
  }

  /** True when the last run asked for at least one pick. */
  get open(): boolean {
    return this.picks.length > 0
  }

  /** Moves to the next sequence of picks. False when every sequence has been run. */
  advance(): boolean {
    for (let j = this.picks.length - 1; j >= 0; j--) {
      if (this.picks[j]! + 1 < this.arity[j]!) {
        this.picks[j]!++
        this.picks.length = j + 1
        this.arity.length = j + 1
        this.pos = 0
        return true
      }
    }
    return false
  }
}

const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320]

function permute<T>(xs: T[], index: number): T[] {
  const pool = [...xs]
  const out: T[] = []
  for (let k = pool.length; k > 0; k--) {
    const f = FACT[k - 1]!
    const q = Math.floor(index / f)
    index %= f
    out.push(pool.splice(q, 1)[0]!)
  }
  return out
}

/** Index of the item with the smallest (sign 1) or largest (sign -1) key. Ties: list order, or a pick. */
function am(keys: number[], sign: number, X: Choices, adversarial: number): number {
  let best = 0
  for (let i = 1; i < keys.length; i++) if (sign * keys[i]! < sign * keys[best]!) best = i
  if (adversarial === 0) return best
  const tied: number[] = []
  for (let i = 0; i < keys.length; i++) if (keys[i] === keys[best]) tied.push(i)
  return tied.length > 1 ? tied[X.choose(tied.length)]! : best
}

/**
 * Moves amt out of s[from] into the items s[slots[i]], highest key first.
 * Each item absorbs at most its current value. What no item absorbs stays.
 */
function tr(s: number[], X: Choices, amt: number, from: number, slots: number[], keys: number[], adversarial: number, ref: number): void {
  if (amt <= 0) return
  const n = slots.length
  if (adversarial === 0 && n <= 30) {
    // Same order as below without allocating: highest key first, ties in list order.
    let rem = amt
    let used = 0
    for (let r = 0; r < n && rem > 0; r++) {
      let q = -1
      for (let i = 0; i < n; i++) if (((used >> i) & 1) === 0 && (q < 0 || keys[i]! > keys[q]!)) q = i
      used |= 1 << q
      const slot = slots[q]!
      const v = s[slot]!
      const take = v > 0 ? (rem < v ? rem : v) : 0
      if (take <= 0) continue
      s[slot] = v - take
      if (X.t !== null) X.t(slot, v, v - take, ref)
      const f = s[from]!
      s[from] = sub(f, take)
      if (X.t !== null) X.t(from, f, f - take, ref)
      rem -= take
    }
    return
  }
  // stable insertion sort, highest key first: lists are short
  const order: number[] = []
  for (let i = 0; i < n; i++) {
    let j = order.length
    while (j > 0 && keys[order[j - 1]!]! < keys[i]!) j--
    order.splice(j, 0, i)
  }
  if (adversarial !== 0) {
    let rem = amt
    let i = 0
    while (i < n && rem > 0) {
      let j = i
      while (j + 1 < n && keys[order[j + 1]!] === keys[order[i]!]) j++
      const group = order.slice(i, j + 1)
      const open = group.filter((q) => s[slots[q]!]! > 0)
      const cap = open.reduce((acc, q) => acc + s[slots[q]!]!, 0)
      if (open.length > 1 && rem < cap) {
        const picked = permute(open, X.choose(FACT[open.length]!))
        const rest = group.filter((q) => s[slots[q]!]! <= 0)
        ;[...picked, ...rest].forEach((q, k) => { order[i + k] = q })
      }
      rem -= Math.min(rem, cap)
      i = j + 1
    }
  }
  let rem = amt
  for (const q of order) {
    if (rem <= 0) break
    const slot = slots[q]!
    const v = s[slot]!
    const take = Math.min(rem, v > 0 ? v : 0)
    if (take <= 0) continue
    s[slot] = v - take
    if (X.t !== null) X.t(slot, v, v - take, ref)
    const f = s[from]!
    s[from] = sub(f, take)
    if (X.t !== null) X.t(from, f, f - take, ref)
    rem -= take
  }
}

function overflow(): never {
  throw new EngineError('integer overflow: a value left the safe integer range')
}

export const H = { A: add, S: sub, M: mul, R: roundDiv, O: overflow, am, tr }
export type Helpers = typeof H
