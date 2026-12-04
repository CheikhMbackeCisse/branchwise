/**
 * How a figure is written, and the one canonical spelling of a number that the
 * guard compares. The interface should format figures with formatFigure so the
 * text on screen and the text the guard allows come from one function.
 *
 * Money is an integer in the smallest unit. Rates are basis points. Nothing
 * here uses a float.
 */
import type { Figure } from '../../../engine/types'

export interface FormatOptions {
  /** Smallest units in one whole unit. A power of ten. Default 100. */
  readonly minorPerMajor?: number
  /** Written before a money figure, for example "€". Default none. */
  readonly currency?: string
  /** Written after a money figure, for example "\u00a0F". Default none. */
  readonly currencyAfter?: string
  /** Thousands separator. Default ",". The guard reads ",", " ", "\u00a0" and "\u202f" alike. */
  readonly groupSeparator?: string
}

export type Numeric = Pick<Figure, 'value' | 'unit'>

function decimalsOf(minorPerMajor: number): number {
  const digits = String(minorPerMajor)
  if (!/^10*$/.test(digits)) throw new RangeError('minorPerMajor must be a power of ten')
  return digits.length - 1
}

function split(value: number, decimals: number): { negative: boolean; whole: string; fraction: string } {
  const text = String(Math.abs(value)).padStart(decimals + 1, '0')
  return { negative: value < 0, whole: text.slice(0, text.length - decimals), fraction: text.slice(text.length - decimals) }
}

function group(whole: string, separator = ','): string {
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, separator)
}

/** Strips leading zeros of the whole part and trailing zeros of the fraction. */
export function canonicalDecimal(whole: string, fraction: string): string {
  const w = whole.replace(/^0+(?=\d)/, '') || '0'
  const f = fraction.replace(/0+$/, '')
  return f === '' ? w : `${w}.${f}`
}

/** "19.90" and "19.9" are one number. Spelling in, spelling out. */
export function canonicalText(text: string): string {
  const [whole = '0', fraction = ''] = text.split('.')
  return canonicalDecimal(whole, fraction)
}

export function formatFigure(figure: Numeric, options: FormatOptions = {}): string {
  switch (figure.unit) {
    case 'money': {
      const { negative, whole, fraction } = split(figure.value, decimalsOf(options.minorPerMajor ?? 100))
      const grouped = group(whole, options.groupSeparator)
      const body = /^0*$/.test(fraction) ? grouped : `${grouped}.${fraction}`
      return `${negative ? '-' : ''}${options.currency ?? ''}${body}${options.currencyAfter ?? ''}`
    }
    case 'rate': {
      const { negative, whole, fraction } = split(figure.value, 2)
      return `${negative ? '-' : ''}${canonicalDecimal(whole, fraction)}%`
    }
    case 'steps':
    case 'count':
    case 'score':
      return String(figure.value)
  }
}

/** The canonical number behind formatFigure's text. */
export function canonicalFigure(figure: Numeric, options: FormatOptions = {}): string {
  switch (figure.unit) {
    case 'money': {
      const { whole, fraction } = split(figure.value, decimalsOf(options.minorPerMajor ?? 100))
      return canonicalDecimal(whole, fraction)
    }
    case 'rate': {
      const { whole, fraction } = split(figure.value, 2)
      return canonicalDecimal(whole, fraction)
    }
    case 'steps':
    case 'count':
    case 'score':
      return canonicalDecimal(String(Math.abs(figure.value)), '')
  }
}
