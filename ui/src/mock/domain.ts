/**
 * MOCK. A stand in for engine.loadDomain until the interface is wired to the
 * engine. It reads the shipped domain file as text and builds the parts of
 * LoadedDomain the panels read: the file, the rules table with each rule's
 * line, and a Ref per rule id. No digest is computed here.
 */
import type { DomainFile, LoadedDomain, LoadedRule, Ref } from '../../../engine/types'
import text from '../../../domains/debt-and-solvency.v1.json?raw'

const file = JSON.parse(text) as DomainFile
const lines = text.split('\n')

function lineOf(ruleId: string): number {
  const needle = `"id": "${ruleId}", "text"`
  const i = lines.findIndex((l) => l.includes(needle))
  return i + 1
}

const rules: LoadedRule[] = file.rules.map((r) => ({ id: r.id, text: r.text, line: lineOf(r.id) }))
const ruleById: Record<string, LoadedRule> = Object.fromEntries(rules.map((r) => [r.id, r]))

export const mockDomain: LoadedDomain = {
  file,
  text,
  digest: 'mock',
  rules,
  ruleById,
  refs: {},
  lines: {},
}

/** The Ref of a rule id, as the engine would attach it to a figure. */
export function ref(rule: string): Ref {
  const r = ruleById[rule]
  if (r === undefined) throw new Error(`mock: unknown rule ${rule}`)
  return { domain: file.id, version: file.version, rule: r.id, line: r.line }
}
