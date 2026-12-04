/**
 * Number formatting that knows nothing about any domain. A figure is shown as
 * an integer with grouped digits, a rate or fraction as a percentage. The unit
 * words come from the domain file, never from here.
 */
import type { Figure, FieldType } from '../../../engine/types'

const GROUP = '\u00a0'

export function groupInt(n: number): string {
  const sign = n < 0 ? '-' : ''
  const digits = String(Math.abs(Math.trunc(n)))
  let out = ''
  for (let i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 === 0) out += GROUP
    out += digits[i]
  }
  return sign + out
}

/** Basis points as a percentage without float arithmetic: 1990 is "19.9". */
export function bpToPercent(bp: number): string {
  const sign = bp < 0 ? '-' : ''
  const abs = Math.abs(bp)
  const whole = Math.trunc(abs / 100)
  const rem = abs % 100
  const frac = rem === 0 ? '' : '.' + String(rem).padStart(2, '0').replace(/0$/, '')
  return `${sign}${whole}${frac}`
}

function trimNumber(s: string): string {
  let [i = '0', f = ''] = s.split('.')
  i = i.replace(/^0+(?=\d)/, '')
  f = f.replace(/0+$/, '')
  return f === '' ? i : `${i}.${f}`
}

/** A percentage typed by the user as decimal text: "19.9" becomes "0.199". Null when it is not a number. */
export function percentToDecimal(text: string): string | null {
  const t = text.trim().replace(',', '.').replace('%', '').trim()
  if (!/^\d+(\.\d+)?$/.test(t)) return null
  const [int = '', frac = ''] = t.split('.')
  const digits = int + frac
  const point = int.length - 2
  const shifted = point <= 0 ? '0.' + '0'.repeat(-point) + digits : digits.slice(0, point) + '.' + digits.slice(point)
  return trimNumber(shifted)
}

/** The reverse: a decimal from the file, 0.199, shown to the user as "19.9". */
export function decimalToPercent(value: number | string): string {
  const s = String(value)
  if (!/^\d+(\.\d+)?$/.test(s)) return String(Number(s) * 100)
  const [int = '0', frac = ''] = s.split('.')
  const padded = frac.padEnd(2, '0')
  return trimNumber(`${int}${padded.slice(0, 2)}.${padded.slice(2)}`)
}

export function formatByType(type: FieldType, value: unknown): string {
  switch (type) {
    case 'money':
    case 'int':
      return typeof value === 'number' ? groupInt(value) : String(value)
    case 'rate':
    case 'fraction':
      return typeof value === 'number' ? `${bpToPercent(value)}%` : String(value)
    case 'boolean':
      return value === true ? 'yes' : 'no'
    default:
      return String(value)
  }
}

/** A figure's value as text. Its unit word is added by the caller from the domain file. */
export function formatFigure(f: Figure): string {
  return f.unit === 'rate' ? `${bpToPercent(f.value)}%` : groupInt(f.value)
}
