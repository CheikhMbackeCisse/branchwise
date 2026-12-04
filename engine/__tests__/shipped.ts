/**
 * Files outside engine/ that the tests read: the shipped domain files and the
 * list of forbidden terms. Nothing here names a domain; the names are read
 * from those files at run time.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Engine, Model, Position } from '../types'

export const ROOT = fileURLToPath(new URL('../../', import.meta.url))
export const ENGINE_DIR = join(ROOT, 'engine')
export const DOMAINS_DIR = join(ROOT, 'domains')

export interface ShippedDomain {
  readonly file: string
  readonly text: string
}

export function shippedDomains(): ShippedDomain[] {
  return readdirSync(DOMAINS_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((file) => ({ file, text: readFileSync(join(DOMAINS_DIR, file), 'utf8') }))
}

export function forbiddenTerms(): string[] {
  const raw: unknown = JSON.parse(readFileSync(join(ROOT, 'config', 'forbidden-terms.json'), 'utf8'))
  if (!Array.isArray(raw) || !raw.every((x) => typeof x === 'string')) throw new Error('config/forbidden-terms.json must be an array of strings')
  return raw
}

export function filesUnder(dir: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) out.push(...filesUnder(p))
    else out.push(p)
  }
  return out.sort()
}

/**
 * The engine entry point (tasks.md 2.6). Loaded at run time so a test that
 * needs the loader and the compiler fails with a clear message while they do
 * not exist, and the other tests in the run still load.
 */
export async function engineEntry(): Promise<Engine> {
  const path = '../src/index.ts'
  let mod: Partial<Engine>
  try {
    mod = (await import(/* @vite-ignore */ path)) as Partial<Engine>
  } catch (e) {
    throw new Error(`engine/src/index.ts cannot be loaded; it needs the loader and the compiler (tasks.md 2.3 to 2.6): ${String(e)}`)
  }
  for (const name of ['loadDomain', 'parsePosition', 'defaultShocks', 'compile'] as const) {
    if (typeof mod[name] !== 'function') throw new Error(`engine/src/index.ts does not export ${name}`)
  }
  return mod as Engine
}

/** A list field whose item has a rate field and a money field that the accrual writes. Found by structure, never by name. */
export interface AccruedList {
  readonly list: string
  readonly money: string
  readonly rate: string
  /** The rule id the accrual's deltas carry. */
  readonly accrualRule: string
}

export function accruedList(engine: Engine, text: string, label: string): { domain: ReturnType<Engine['loadDomain']>; target: AccruedList } | null {
  const domain = engine.loadDomain(text, label)
  const accrual = domain.file.accrual
  if (accrual === undefined) return null
  for (const [list, spec] of Object.entries(domain.file.position_schema)) {
    if (spec.type !== 'list') continue
    const rate = Object.entries(spec.item).find(([, f]) => f.type === 'rate')?.[0]
    if (rate === undefined) continue
    for (const st of accrual.effect) {
      const m = /^\s*(?:add|set)\(\s*([A-Za-z_]\w*)\[\]\.([A-Za-z_]\w*)\s*,/.exec(st)
      if (m && m[1] === list && spec.item[m[2]!]?.type === 'money') {
        return { domain, target: { list, money: m[2]!, rate, accrualRule: accrual.rule } }
      }
    }
  }
  return null
}

export interface Paid {
  readonly paid: number
  readonly interest: number
  readonly principal: number
  readonly final: number
  readonly outcome: 'goal' | 'ruin' | 'horizon'
}

/**
 * Replays one held move on the exact game against a scripted adversary and
 * totals, over the items of the accrued list, what the accrual added
 * (interest) and what everything else removed (payments). Checks on the way
 * that every delta starts from the value the field holds.
 */
export function replayPaid<S>(model: Model<S>, position: Position, t: AccruedList, u: number, reading: 'favourable' | 'typical'): Paid {
  const items = position[t.list] as readonly Record<string, unknown>[]
  const values = new Map<string, number>()
  items.forEach((it, i) => values.set(`${t.list}[${i}].${t.money}`, it[t.money] as number))
  const principal = [...values.values()].reduce((a, b) => a + b, 0)
  let paid = 0
  let interest = 0
  const game = model.exact
  let s = game.initial
  for (;;) {
    if (game.isGoal(s)) return { paid, interest, principal, final: sum(values), outcome: 'goal' }
    if (game.step(s) >= game.horizon) return { paid, interest, principal, final: sum(values), outcome: 'horizon' }
    const a = game.scripted(reading, s)
    const { transition, deltas } = game.explain(s, u, a)[0]
    // A ruined step changes nothing: next is the state the step started from.
    if (transition.kind === 'ruin') return { paid, interest, principal, final: sum(values), outcome: 'ruin' }
    for (const d of deltas) {
      const current = values.get(d.path)
      if (current === undefined) continue
      if (d.from !== current) throw new Error(`delta on ${d.path} starts from ${d.from}, the field holds ${current}`)
      const change = d.to - d.from
      if (d.ref.rule === t.accrualRule) {
        if (change < 0) throw new Error(`accrual lowered ${d.path} by ${-change}`)
        interest += change
      } else if (change < 0) paid -= change
      else throw new Error(`${d.path} rose by ${change} under rule ${d.ref.rule}, which is not the accrual`)
      values.set(d.path, d.to)
    }
    if (transition.kind === 'goal') return { paid, interest, principal, final: sum(values), outcome: 'goal' }
    s = transition.next
  }
}

function sum(m: Map<string, number>): number {
  let s = 0
  for (const v of m.values()) s += v
  return s
}
