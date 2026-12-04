import type { DomainSource } from '../engine/protocol'

/**
 * Every domain file in domains/, bundled as text. The interface does not name
 * any of them: adding a file to that folder adds it here.
 */
const raw = import.meta.glob('../../../domains/*.json', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

export const DOMAIN_SOURCES: readonly DomainSource[] = Object.keys(raw)
  .sort()
  .map((path) => ({ label: path.slice(path.lastIndexOf('/') + 1), text: raw[path] as string }))
