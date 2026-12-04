/**
 * Parser for the closed expression language (types.ts section 2).
 *
 *   expr    := IDENT '=>' expr | or
 *   or      := and ('or' and)*
 *   and     := not ('and' not)*
 *   not     := 'not' not | cmp
 *   cmp     := add (('=='|'!='|'<'|'<='|'>'|'>=') add)?
 *   add     := mul (('+'|'-') mul)*
 *   mul     := unary (('*'|'/') unary)*
 *   unary   := '-' unary | primary
 *   primary := NUMBER | '(' expr ')' | IDENT '(' args? ')' | path
 *   path    := IDENT ('.' IDENT | '[' ']')*
 */

export type BinOp = '+' | '-' | '*' | '/' | '==' | '!=' | '<' | '<=' | '>' | '>=' | 'and' | 'or'

export type Ast =
  | { readonly k: 'num'; readonly text: string; readonly at: number }
  | { readonly k: 'path'; readonly segs: readonly string[]; readonly at: number }
  | { readonly k: 'call'; readonly fn: string; readonly args: readonly Ast[]; readonly at: number }
  | { readonly k: 'lambda'; readonly param: string; readonly body: Ast; readonly at: number }
  | { readonly k: 'bin'; readonly op: BinOp; readonly a: Ast; readonly b: Ast; readonly at: number }
  | { readonly k: 'neg'; readonly a: Ast; readonly at: number }
  | { readonly k: 'not'; readonly a: Ast; readonly at: number }

export class ParseError extends Error {
  constructor(message: string, readonly at: number) {
    super(message)
  }
}

type Tok = { t: 'num' | 'id' | 'op' | 'end'; v: string; at: number }

const OPS = ['=>', '==', '!=', '<=', '>=', '<', '>', '+', '-', '*', '/', '(', ')', ',', '.', '[', ']']
const KEYWORDS = new Set(['and', 'or', 'not'])

function lex(src: string): Tok[] {
  const out: Tok[] = []
  let i = 0
  while (i < src.length) {
    const c = src[i]!
    if (c === ' ' || c === '\t') { i++; continue }
    if (c >= '0' && c <= '9') {
      const m = /^\d+(\.\d+)?/.exec(src.slice(i))!
      out.push({ t: 'num', v: m[0], at: i })
      i += m[0].length
      continue
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i))!
      out.push({ t: 'id', v: m[0], at: i })
      i += m[0].length
      continue
    }
    const op = OPS.find((o) => src.startsWith(o, i))
    if (!op) throw new ParseError(`unexpected character '${c}'`, i)
    out.push({ t: 'op', v: op, at: i })
    i += op.length
  }
  out.push({ t: 'end', v: '', at: src.length })
  return out
}

export function parseExpr(src: string): Ast {
  const toks = lex(src)
  let p = 0
  const peek = () => toks[p]!
  const next = () => toks[p++]!
  const isOp = (v: string) => peek().t === 'op' && peek().v === v
  const isKw = (v: string) => peek().t === 'id' && peek().v === v
  const expectOp = (v: string) => {
    if (!isOp(v)) throw new ParseError(`expected '${v}'`, peek().at)
    next()
  }

  const expr = (): Ast => {
    const t = peek()
    if (t.t === 'id' && !KEYWORDS.has(t.v) && toks[p + 1]?.t === 'op' && toks[p + 1]?.v === '=>') {
      next(); next()
      return { k: 'lambda', param: t.v, body: expr(), at: t.at }
    }
    return or()
  }
  const or = (): Ast => {
    let a = and()
    while (isKw('or')) { const at = next().at; a = { k: 'bin', op: 'or', a, b: and(), at } }
    return a
  }
  const and = (): Ast => {
    let a = not()
    while (isKw('and')) { const at = next().at; a = { k: 'bin', op: 'and', a, b: not(), at } }
    return a
  }
  const not = (): Ast => {
    if (isKw('not')) { const at = next().at; return { k: 'not', a: not(), at } }
    return cmp()
  }
  const cmp = (): Ast => {
    const a = add()
    const t = peek()
    if (t.t === 'op' && ['==', '!=', '<', '<=', '>', '>='].includes(t.v)) {
      next()
      return { k: 'bin', op: t.v as BinOp, a, b: add(), at: t.at }
    }
    return a
  }
  const add = (): Ast => {
    let a = mul()
    while (isOp('+') || isOp('-')) { const t = next(); a = { k: 'bin', op: t.v as BinOp, a, b: mul(), at: t.at } }
    return a
  }
  const mul = (): Ast => {
    let a = unary()
    while (isOp('*') || isOp('/')) { const t = next(); a = { k: 'bin', op: t.v as BinOp, a, b: unary(), at: t.at } }
    return a
  }
  const unary = (): Ast => {
    if (isOp('-')) { const at = next().at; return { k: 'neg', a: unary(), at } }
    return primary()
  }
  const primary = (): Ast => {
    const t = peek()
    if (t.t === 'num') { next(); return { k: 'num', text: t.v, at: t.at } }
    if (isOp('(')) { next(); const e = expr(); expectOp(')'); return e }
    if (t.t === 'id' && !KEYWORDS.has(t.v)) {
      next()
      if (isOp('(')) {
        next()
        const args: Ast[] = []
        if (!isOp(')')) {
          args.push(expr())
          while (isOp(',')) { next(); args.push(expr()) }
        }
        expectOp(')')
        return { k: 'call', fn: t.v, args, at: t.at }
      }
      const segs = [t.v]
      while (true) {
        if (isOp('.')) {
          next()
          const f = next()
          if (f.t !== 'id') throw new ParseError('expected a field name after "."', f.at)
          segs.push(f.v)
        } else if (isOp('[')) {
          next()
          expectOp(']')
          segs.push('[]')
        } else break
      }
      return { k: 'path', segs, at: t.at }
    }
    throw new ParseError(t.t === 'end' ? 'unexpected end of expression' : `unexpected '${t.v}'`, t.at)
  }

  const e = expr()
  if (peek().t !== 'end') throw new ParseError(`unexpected '${peek().v}'`, peek().at)
  return e
}
