/**
 * How the interface writes figures. Every figure on screen goes through
 * formatFigure in llm/figures.ts with these options, and the same options
 * are passed to renderTemplate and explainResult, so the text on screen and
 * the text the guard allows come from one function.
 */
import type { DomainFile, Int } from '../../engine/types'
import { formatFigure, type FormatOptions, type Numeric } from './llm/figures'

/**
 * Money is stored in hundredths (the shipped sample holds a 15,000 balance as
 * 1500000). No domain file declares a currency, so none is written.
 *
 * Digits are grouped with a comma, formatFigure's default. The reference
 * screen groups with a space, but the proxy rebuilds every prose request and
 * accepts a figure only as server/operations.ts FIGURE allows, which is comma
 * grouping. One setting for the screen, the template and the prose, so the
 * three always write a figure the same way. Change it only with that pattern.
 */
export const MINOR_PER_MAJOR = 100
export const FMT: FormatOptions = { minorPerMajor: MINOR_PER_MAJOR }
/** Decimal places of a money amount as a person writes it. */
export const MONEY_PLACES = String(MINOR_PER_MAJOR).length - 1

export const fig = (f: Numeric): string => formatFigure(f, FMT)
export const money = (value: Int): string => formatFigure({ value, unit: 'money' }, FMT)
export const rate = (value: Int): string => formatFigure({ value, unit: 'rate' }, FMT)
export const count = (value: Int): string => formatFigure({ value, unit: 'count' }, FMT)

/** The step unit, singular or plural, from the domain file. */
export function stepUnit(file: DomainFile, n: Int): string {
  return n === 1 ? file.step.unit : file.readout.metric.label
}

/** The word after a figure: the step unit for steps, nothing otherwise. */
export function unitAfter(file: DomainFile, f: Numeric): string {
  return f.unit === 'steps' ? stepUnit(file, f.value) : ''
}

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']

/** A count from the engine written as a word for copy. Larger counts stay digits. */
export function countWord(n: Int): string {
  return WORDS[n] ?? String(n)
}

export function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export function lowerFirst(s: string): string {
  return s.charAt(0).toLowerCase() + s.slice(1)
}
