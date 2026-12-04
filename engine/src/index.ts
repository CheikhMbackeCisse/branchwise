/** The engine's entry point. The interface and the worker import this file only. */
import type { Engine } from '../types'
import { loadDomain } from './domain/load'
import { defaultShocks, parsePosition, parseShocks } from './domain/position'
import { compileModel } from './model/compile'
import { loadTable, serialiseTable, solve, solveTable } from './solve/solve'

export { DomainError } from './domain/errors'
export { EngineError } from './numeric'
export { canonicalStringify } from './canonical'

export const engine: Engine = {
  loadDomain,
  parsePosition,
  defaultShocks,
  parseShocks,
  compile: compileModel,
  solveTable,
  solve,
  serialiseTable,
  loadTable,
}

export { loadDomain, parsePosition, defaultShocks, parseShocks, solveTable, solve, serialiseTable, loadTable }
export const compile = compileModel
