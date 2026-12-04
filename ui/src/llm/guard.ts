/**
 * The guard. It checks prose the model wrote against the figures of the result
 * object. It never calls the network and needs no key.
 *
 * Every digit sequence in the prose is read as a number, whatever separators,
 * currency symbols or percent signs surround it, and must be in the allowed
 * set. A number that is not there means the model invented a figure.
 */
import { canonicalText } from './figures'

export type GuardVerdict =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: 'empty' | 'invented' | 'foreign-digits'; readonly offending: readonly string[] }

// A grouped number (1,234 or 1 234 567 or 1.234,56) first, then a plain one.
const NUMBER = /\d{1,3}(?:[ \u00a0\u202f,.'\u2019]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)?/g
const GROUPED = /^(\d{1,3}(?:[ \u00a0\u202f,.'\u2019]\d{3})+)([.,]\d+)?$/

/**
 * The numbers a written token can stand for. A single comma or point followed
 * by three digits ("1.234", "1,234") is a thousands separator in some
 * countries and a decimal mark in others, so the token yields both readings
 * and passes if either one is an allowed figure. Every other shape has one
 * reading.
 */
export function readingsOfToken(token: string): string[] {
  const grouped = GROUPED.exec(token)
  if (grouped === null) return [canonicalText(token.replace(',', '.'))]
  const groups = grouped[1]!
  const decimal = grouped[2]
  const out: string[] = []
  if (!groups.startsWith('0')) {
    out.push(canonicalText(groups.replace(/\D/g, '') + (decimal === undefined ? '' : `.${decimal.slice(1)}`)))
  }
  if (decimal === undefined && /^\d{1,3}[.,]\d{3}$/.test(groups)) out.push(canonicalText(groups.replace(',', '.')))
  return out
}

/** Every digit sequence of a text, as the raw token and the numbers it can stand for. */
export function extractNumbers(text: string): { token: string; readings: string[] }[] {
  const flat = text.normalize('NFKC')
  return [...flat.matchAll(NUMBER)].map((m) => ({ token: m[0], readings: readingsOfToken(m[0]) }))
}

/** Every reading of every number found in a text. Used to admit the digits of strings the model was handed. */
export function numbersIn(text: string): string[] {
  return extractNumbers(text).flatMap((n) => n.readings)
}

export function checkProse(prose: string, allowed: ReadonlySet<string>): GuardVerdict {
  if (prose.trim() === '') return { ok: false, reason: 'empty', offending: [] }
  const flat = prose.normalize('NFKC')
  // Digits of other scripts would slip past a pattern written for 0 to 9.
  const foreign = [...flat.matchAll(/\p{Nd}/gu)].map((m) => m[0]).filter((d) => !/[0-9]/.test(d))
  if (foreign.length > 0) return { ok: false, reason: 'foreign-digits', offending: foreign }
  const offending = extractNumbers(flat)
    .filter((n) => !n.readings.some((r) => allowed.has(r)))
    .map((n) => n.token)
  return offending.length === 0 ? { ok: true } : { ok: false, reason: 'invented', offending }
}
