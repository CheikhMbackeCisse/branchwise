/**
 * Money as a person writes it, and money as the engine reads it.
 *
 * The form holds what the user typed: "15000", "15 000", "15,000.50",
 * "15 000,50". The engine reads an integer in the smallest unit. The
 * conversion works on the digits as written, with no float arithmetic, and
 * refuses anything it cannot read exactly: it never rounds.
 *
 * Reading the separators:
 *   - spaces, no-break spaces, apostrophes and underscores only group digits;
 *   - when both "." and "," appear, the last one is the decimal mark;
 *   - one "." or "," followed by exactly three digits, after a group that does
 *     not start with 0, groups thousands ("15,000" and "15.000" are 15000);
 *   - any other single "." or "," is the decimal mark ("1,5" and "1.5");
 *   - every group after the first holds exactly three digits.
 */

const GROUPING = /[\s\u00a0\u202f'\u2019_]/g

/** The text as the smallest unit, or null when it is not an exact amount at this many places. */
export function moneyTextToMinor(text: string, places: number): number | null {
  let t = text.normalize('NFKC').trim()
  let negative = false
  if (t.startsWith('-')) {
    negative = true
    t = t.slice(1).trimStart()
  }
  if (t === '' || !/^[\d.,\s\u00a0\u202f'\u2019_]+$/.test(t) || !/\d/.test(t)) return null

  const marks = [...t.matchAll(/[.,]/g)].map((m) => ({ c: m[0], i: m.index }))
  let decimalAt: number | null = null
  if (marks.length > 0) {
    const last = marks[marks.length - 1]!
    const kinds = new Set(marks.map((m) => m.c))
    if (kinds.size === 2) {
      if (marks.slice(0, -1).some((m) => m.c === last.c)) return null
      decimalAt = last.i
    } else if (marks.length === 1) {
      const before = t.slice(0, last.i).replace(GROUPING, '')
      const after = t.slice(last.i + 1)
      const thousands = /^\d{3}$/.test(after) && /^[1-9]\d{0,2}$/.test(before)
      decimalAt = thousands ? null : last.i
    }
  }

  let whole = decimalAt === null ? t : t.slice(0, decimalAt)
  const fraction = decimalAt === null ? '' : t.slice(decimalAt + 1)
  if (decimalAt !== null && !/^\d+$/.test(fraction)) return null

  if (/[^\d]/.test(whole)) {
    // Grouped: one separator character throughout, groups of three after the first.
    const seps = new Set(whole.match(/[^\d]/g))
    if (seps.size !== 1) return null
    const sep = [...seps][0]!
    const groups = whole.split(sep)
    if (!/^\d{1,3}$/.test(groups[0]!) || groups.slice(1).some((g) => !/^\d{3}$/.test(g))) return null
    whole = groups.join('')
  }
  if (whole === '') whole = '0'
  if (fraction.length > places) return null

  const digits = (whole + fraction.padEnd(places, '0')).replace(/^0+(?=\d)/, '')
  const n = Number(digits)
  if (!Number.isSafeInteger(n)) return null
  return negative && n !== 0 ? -n : n
}

/**
 * The smallest unit back as text a person writes: no grouping, a point as the
 * decimal mark, and the full fraction only when it is not zero. 1500000 at two
 * places is "15000"; 1500050 is "15000.50".
 */
export function minorToMoneyText(n: number, places: number): string {
  const s = String(Math.abs(n)).padStart(places + 1, '0')
  const whole = s.slice(0, s.length - places)
  const fraction = s.slice(s.length - places)
  const body = places === 0 || /^0*$/.test(fraction) ? whole : `${whole}.${fraction}`
  return `${n < 0 ? '-' : ''}${body}`
}
