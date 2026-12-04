/**
 * The language model path, client side. Three jobs and nothing else:
 *   parseToForm   free text into a form the user confirms, before a solve
 *   explainResult a result object into prose, after a solve, behind the guard
 *   transcribe    a voice note into text for the composer
 *
 * The model never runs during a solve and never produces a number the engine
 * reads. See .kiro/steering/llm.md.
 */
export { createHttpTransport, offlineNote, OFF } from './transport'
export type { Availability, HttpTransportOptions, LlmFailure, LlmReply, LlmTransport, TextJob } from './transport'

export { fillForm as parseToForm, emptyForm, validateFormReply, buildFormPrompt, MAX_TEXT_CHARS } from './form'
export type { FieldState, FormFill } from './form'

export { explain as explainResult, renderTemplate, buildReadout, buildProseMessages, judgeProse, PROSE_SYSTEM } from './prose'
export type { ExplainOptions, Explanation, Readout, ReadoutReading, Rejection } from './prose'

export { checkProse, extractNumbers, numbersIn, readingsOfToken } from './guard'
export type { GuardVerdict } from './guard'

export { formatFigure, canonicalFigure } from './figures'
export type { FormatOptions } from './figures'

export { voiceAvailable, recordingSupported, startRecording, transcribe, MAX_RECORDING_MS } from './voice'
export type { Recording, Transcript } from './voice'
