/**
 * Where the solver finds a state it has already solved. Two forms, same
 * behaviour: a map of state keys for any game, and an open addressing table
 * over typed arrays for games whose states are fixed width integer arrays
 * (Game.width). The second holds no string per state, which is what lets a
 * table of a million states fit in a browser tab.
 */
import type { Game, StateKey } from '../../types'

export interface StateIndex<S> {
  readonly size: number
  /** Index of s, or -1. */
  find(s: S): number
  /** Adds s, known to be absent, and returns its index. */
  insert(s: S): number
  key(i: number): StateKey
  findKey(key: StateKey): number
}

export function stateIndex<S>(game: Game<S>): StateIndex<S> {
  return game.width === undefined ? new KeyIndex(game) : (new ArrayIndex(game as unknown as Game<number[]>, game.width) as unknown as StateIndex<S>)
}

class KeyIndex<S> implements StateIndex<S> {
  private readonly map = new Map<StateKey, number>()
  private readonly keys: StateKey[] = []
  constructor(private readonly game: Game<S>) {}
  get size(): number { return this.keys.length }
  find(s: S): number { return this.map.get(this.game.key(s)) ?? -1 }
  insert(s: S): number {
    const k = this.game.key(s)
    const i = this.keys.length
    this.map.set(k, i)
    this.keys.push(k)
    return i
  }
  key(i: number): StateKey { return this.keys[i]! }
  findKey(key: StateKey): number { return this.map.get(key) ?? -1 }
}

const SPLIT = 4294967296

class ArrayIndex implements StateIndex<number[]> {
  private vals: Float64Array
  private slots: Int32Array
  private count = 0

  constructor(private readonly game: Game<number[]>, private readonly width: number) {
    this.vals = new Float64Array(1024 * width)
    this.slots = new Int32Array(2048).fill(-1)
  }

  get size(): number { return this.count }

  private hash(s: ArrayLike<number>, base = 0): number {
    let h = 0x811c9dc5 | 0
    for (let j = 0; j < this.width; j++) {
      const v = s[base + j]!
      h = Math.imul(h ^ (v | 0), 0x01000193)
      h = Math.imul(h ^ (Math.floor(v / SPLIT) | 0), 0x01000193)
    }
    h ^= h >>> 15
    h = Math.imul(h, 0x2c1b3c6d)
    h ^= h >>> 12
    return h
  }

  private same(i: number, s: readonly number[]): boolean {
    const base = i * this.width
    for (let j = 0; j < this.width; j++) if (this.vals[base + j] !== s[j]) return false
    return true
  }

  find(s: number[]): number {
    if (s.length !== this.width) throw new Error(`a state of width ${s.length} in a game of width ${this.width}`)
    const mask = this.slots.length - 1
    let p = this.hash(s) & mask
    for (;;) {
      const i = this.slots[p]!
      if (i < 0) return -1
      if (this.same(i, s)) return i
      p = (p + 1) & mask
    }
  }

  insert(s: number[]): number {
    if (s.length !== this.width) throw new Error(`a state of width ${s.length} in a game of width ${this.width}`)
    for (const v of s) if (!Number.isSafeInteger(v)) throw new Error('a state value is not a safe integer')
    if ((this.count + 1) * 2 > this.slots.length) this.grow()
    if ((this.count + 1) * this.width > this.vals.length) {
      const next = new Float64Array(this.vals.length * 2)
      next.set(this.vals)
      this.vals = next
    }
    const i = this.count++
    this.vals.set(s, i * this.width)
    this.place(i, this.hash(s))
    return i
  }

  private place(i: number, h: number): void {
    const mask = this.slots.length - 1
    let p = h & mask
    while (this.slots[p]! >= 0) p = (p + 1) & mask
    this.slots[p] = i
  }

  private grow(): void {
    this.slots = new Int32Array(this.slots.length * 2).fill(-1)
    for (let i = 0; i < this.count; i++) this.place(i, this.hash(this.vals, i * this.width))
  }

  state(i: number): number[] {
    return Array.from(this.vals.subarray(i * this.width, (i + 1) * this.width))
  }

  key(i: number): StateKey { return this.game.key(this.state(i)) }

  findKey(key: StateKey): number {
    let s: number[]
    try { s = this.game.decode(key) } catch { return -1 }
    if (s.length !== this.width || s.some((v) => !Number.isSafeInteger(v))) return -1
    // only the canonical spelling of a key names a state
    if (this.game.key(s) !== key) return -1
    return this.find(s)
  }
}
