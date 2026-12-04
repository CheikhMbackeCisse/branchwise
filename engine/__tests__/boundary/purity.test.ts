/**
 * Architecture: the engine is pure. No clock, no random source, no network,
 * no timers anywhere under engine/src (requirement 6.3).
 */
import { readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ENGINE_DIR, ROOT, filesUnder } from '../shipped'

const FORBIDDEN = [/\bDate\b/, /\bMath\.random\b/, /\bcrypto\b/, /\bfetch\b/, /\bperformance\b/, /\bsetTimeout\b/, /\bsetInterval\b/, /\bXMLHttpRequest\b/, /\bWebSocket\b/, /\bprocess\./, /from\s+['"]node:/]

describe('engine purity', () => {
  it('no clock, random source, network or timer under engine/src', () => {
    const hits: string[] = []
    for (const path of filesUnder(join(ENGINE_DIR, 'src'))) {
      readFileSync(path, 'utf8').split('\n').forEach((line, n) => {
        for (const re of FORBIDDEN) if (re.test(line)) hits.push(`${relative(ROOT, path)}:${n + 1}: ${line.trim()}`)
      })
    }
    expect(hits).toEqual([])
  })
})
