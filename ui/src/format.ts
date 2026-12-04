/**
 * How the interface writes figures. Everything goes through formatFigure in
 * llm/figures.ts, so the text on screen and the text the guard allows come
 * from one function.
 */
import type { DomainFile, Int } from '../../engine/types'
import { formatFigure, type FormatOptions, type Numeric } from './llm/figures'

/**
 * West African CFA franc: no minor unit, so the smallest unit is one franc.
 * Grouped with a no-break space, as on the reference screen ("42 000 F").
 */
export const FMT: FormatOptions = { minorPerMajor: 1, currencyAfter: '\u00a0F', groupSeparator: '\u00a0' }

export const fig = (f: Numeric): string => formatFigure(f, FMT)
export const money = (value: Int): string => formatFigure({ value, unit: 'money' }, FMT)
/** A bare money amount with no currency sign, as in the inputs block. */
export const amount = (value: Int): string => formatFigure({ value, unit: 'money' }, { ...FMT, currencyAfter: '' })
export const rate = (value: Int): string => formatFigure({ value, unit: 'rate' }, FMT)

/** The step unit, singular or plural, from the domain file. */
export function stepUnit(file: DomainFile, n: Int): string {
  return n === 1 ? file.step.unit : file.readout.metric.label
}

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']

/** A small count as a word, for copy. Larger counts stay digits. */
export function countWord(n: Int): string {
  return WORDS[n] ?? String(n)
}

export function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export function lowerFirst(s: string): string {
  return s.charAt(0).toLowerCase() + s.slice(1)
}
