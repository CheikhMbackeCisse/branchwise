/**
 * Strict JSON parser that remembers where every value starts, so the loader
 * can name a line in every error and compute the line of every rule.
 * Comments and trailing commas are rejected.
 */
import type { SourcePos } from '../../types'

export class SourceError extends Error {
  constructor(message: string, readonly pos: SourcePos) {
    super(message)
  }
}

export interface Parsed {
  readonly value: unknown
  /** JSON path ("moves[2].rule", "" for the root) to the position of its value. */
  readonly positions: ReadonlyMap<string, SourcePos>
}

export function parseSource(text: string): Parsed {
  let i = 0
  let line = 1
  let col = 1
  const positions = new Map<string, SourcePos>()

  const here = (): SourcePos => ({ line, column: col })
  const fail = (msg: string): never => { throw new SourceError(msg, here()) }
  const advance = () => {
    if (text[i] === '\n') { line++; col = 1 } else col++
    i++
  }
  const ws = () => {
    while (i < text.length) {
      const c = text[i]
      if (c === ' ' || c === '\t' || c === '\n' || c === '\r') advance()
      else if (c === '/' ) fail('comments are not allowed in a domain file')
      else break
    }
  }
  const expect = (c: string) => {
    if (text[i] !== c) fail(`expected '${c}'`)
    advance()
  }

  const str = (): string => {
    expect('"')
    let out = ''
    while (true) {
      if (i >= text.length) fail('unterminated string')
      const c = text[i]!
      if (c === '"') { advance(); return out }
      if (c === '\n') fail('line break inside a string')
      if (c === '\\') {
        advance()
        const e = text[i]
        const map: Record<string, string> = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' }
        if (e === 'u') {
          const hex = text.slice(i + 1, i + 5)
          if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail('bad unicode escape')
          out += String.fromCharCode(parseInt(hex, 16))
          for (let k = 0; k < 5; k++) advance()
        } else if (e !== undefined && map[e] !== undefined) {
          out += map[e]
          advance()
        } else fail('bad escape')
      } else {
        out += c
        advance()
      }
    }
  }

  const num = (): number => {
    const m = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(text.slice(i, i + 64))
    if (!m) fail('bad number')
    const raw = m![0]
    for (let k = 0; k < raw.length; k++) advance()
    return Number(raw)
  }

  const value = (path: string): unknown => {
    ws()
    positions.set(path, here())
    const c = text[i]
    if (c === '{') {
      advance()
      const obj: Record<string, unknown> = {}
      ws()
      if (text[i] === '}') { advance(); return obj }
      while (true) {
        ws()
        const key = str()
        if (Object.prototype.hasOwnProperty.call(obj, key)) fail(`duplicate key "${key}"`)
        ws()
        expect(':')
        obj[key] = value(path === '' ? key : `${path}.${key}`)
        ws()
        if (text[i] === ',') {
          advance()
          ws()
          if (text[i] === '}') fail('trailing comma')
          continue
        }
        expect('}')
        return obj
      }
    }
    if (c === '[') {
      advance()
      const arr: unknown[] = []
      ws()
      if (text[i] === ']') { advance(); return arr }
      while (true) {
        arr.push(value(`${path}[${arr.length}]`))
        ws()
        if (text[i] === ',') {
          advance()
          ws()
          if (text[i] === ']') fail('trailing comma')
          continue
        }
        expect(']')
        return arr
      }
    }
    if (c === '"') return str()
    if (c === 't' && text.startsWith('true', i)) { for (let k = 0; k < 4; k++) advance(); return true }
    if (c === 'f' && text.startsWith('false', i)) { for (let k = 0; k < 5; k++) advance(); return false }
    if (c === 'n' && text.startsWith('null', i)) { for (let k = 0; k < 4; k++) advance(); return null }
    if (c === '-' || (c !== undefined && c >= '0' && c <= '9')) return num()
    return fail('unexpected character')
  }

  if (text.charCodeAt(0) === 0xfeff) fail('the file starts with a byte order mark')
  const v = value('')
  ws()
  if (i < text.length) fail('text after the end of the document')
  return { value: v, positions }
}
