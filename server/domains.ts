/**
 * What the proxy needs from the domain files: the input schema, to recognise
 * and check a form request, and the reading labels and verdict templates, to
 * recognise a prose request. Read from domains/*.json, never written.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { DomainFile } from '../engine/types.ts'

export type DomainSpec = Pick<DomainFile, 'id' | 'version' | 'position_schema' | 'readings'>

export const DOMAINS_DIR = fileURLToPath(new URL('../domains/', import.meta.url))

/**
 * Every *.json file of the directory, in name order. A file that cannot be
 * read or lacks the two sections is skipped: the proxy then refuses requests
 * for it, and the engine's own loader reports the file.
 */
export function readDomainSpecs(dir: string = DOMAINS_DIR): DomainSpec[] {
  let names: string[]
  try {
    names = readdirSync(dir).filter((n) => n.endsWith('.json')).sort()
  } catch {
    return []
  }
  const out: DomainSpec[] = []
  for (const name of names) {
    try {
      const d = JSON.parse(readFileSync(join(dir, name), 'utf8')) as Partial<DomainFile>
      if (typeof d.id !== 'string' || typeof d.position_schema !== 'object' || typeof d.readings !== 'object' || d.position_schema === null || d.readings === null) continue
      out.push({ id: d.id, version: d.version ?? 0, position_schema: d.position_schema, readings: d.readings })
    } catch {
      continue
    }
  }
  return out
}
