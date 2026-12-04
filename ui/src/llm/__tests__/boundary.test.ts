/**
 * The architecture of the language model path, read from the files.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = join(__dirname, '..', '..', '..', '..')

function files(dir: string, keep: (p: string) => boolean): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    if (name === 'node_modules' || name === '.git') return []
    return statSync(p).isDirectory() ? files(p, keep) : keep(p) ? [p] : []
  })
}

const source = (p: string) => /\.(ts|tsx|js|jsx|html|css)$/.test(p) && !p.includes('__tests__')

describe('the key', () => {
  it('is never named, read or spelled in the browser code', () => {
    const hits: string[] = []
    for (const p of files(join(ROOT, 'ui'), source)) {
      readFileSync(p, 'utf8').split('\n').forEach((line, n) => {
        if (/GROQ|gsk_|api\.groq\.com|process\.env|import\.meta\.env/.test(line)) hits.push(`${relative(ROOT, p)}:${n + 1}: ${line.trim()}`)
      })
    }
    expect(hits).toEqual([])
  })

  it('is not carried by a variable that Vite would expose to the browser', () => {
    const everything = [...files(join(ROOT, 'server'), source), ...files(join(ROOT, 'ui'), source)]
    for (const p of everything) expect(readFileSync(p, 'utf8'), relative(ROOT, p)).not.toMatch(/VITE_[A-Z_]*(GROQ|KEY|LLM)/)
  })

  it('has a name and no value in .env.example', () => {
    const lines = readFileSync(join(ROOT, '.env.example'), 'utf8').split(/\r?\n/).filter((l) => !l.startsWith('#') && l.trim() !== '')
    expect(lines).toEqual(['GROQ_API_KEY='])
  })

  it('is ignored by git, with every other .env file but the example', () => {
    const ignore = readFileSync(join(ROOT, '.gitignore'), 'utf8').split('\n')
    expect(ignore).toEqual(expect.arrayContaining(['.env', '.env.*', '!.env.example']))
  })
})

describe('the network', () => {
  it('is touched by ui/src/llm and server only, never by the engine', () => {
    const hits: string[] = []
    for (const p of files(join(ROOT, 'engine'), (f) => f.endsWith('.ts') && !f.includes('__tests__'))) {
      readFileSync(p, 'utf8').split('\n').forEach((line, n) => {
        if (/api\/llm|\bfetch\b|XMLHttpRequest|WebSocket|from\s+['"](\.\.\/)+(ui|server)/.test(line)) hits.push(`${relative(ROOT, p)}:${n + 1}`)
      })
    }
    expect(hits).toEqual([])
  })

  it('has one provider and no second one', () => {
    const hosts = new Set<string>()
    for (const p of [...files(join(ROOT, 'server'), source), ...files(join(ROOT, 'ui'), source)]) {
      for (const m of readFileSync(p, 'utf8').matchAll(/https?:\/\/([a-z0-9.-]+)/gi)) hosts.add(m[1]!.toLowerCase())
    }
    // local is the base URL of tests and docs, groq is the one provider
    expect([...hosts].filter((h) => !/^(api\.groq\.com|local|localhost|127\.0\.0\.1)$/.test(h))).toEqual([])
  })

  it('does not log request bodies in the proxy', () => {
    const code = files(join(ROOT, 'server'), (p) => source(p) && !p.endsWith('standalone.ts')).map((p) => readFileSync(p, 'utf8')).join('\n')
    const logs = code.split('\n').filter((l) => /console\.|warn\(|logger/.test(l))
    for (const l of logs) expect(l, l).not.toMatch(/req\.body|\.body\b|\.user\b|\.system\b|prompt|transcript/)
  })
})
