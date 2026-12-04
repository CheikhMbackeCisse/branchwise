/**
 * Voice note into text, through the same proxy.
 *
 * Record, send, and hand the transcript back as a string. The interface puts
 * that string in the composer as editable text. It is never parsed or solved
 * here, and the user can change it before it goes to the form step.
 *
 * With no key, no proxy, no microphone or no MediaRecorder, voice is reported
 * unavailable and the interface hides the control. It is not shown broken.
 */
import { offlineNote, OFF, type Availability, type LlmFailure, type LlmTransport } from './transport'

export const MAX_RECORDING_MS = 60_000

export interface Recording {
  /** Ends the recording and resolves with the audio. */
  stop(): Promise<Blob>
  /** Ends the recording and drops the audio. */
  cancel(): void
}

export interface RecorderEnvironment {
  readonly mediaDevices?: Pick<MediaDevices, 'getUserMedia'> | undefined
  readonly MediaRecorder?: typeof MediaRecorder | undefined
}

function browserEnvironment(): RecorderEnvironment {
  return {
    mediaDevices: typeof navigator === 'undefined' ? undefined : navigator.mediaDevices,
    MediaRecorder: typeof MediaRecorder === 'undefined' ? undefined : MediaRecorder,
  }
}

export function recordingSupported(env: RecorderEnvironment = browserEnvironment()): boolean {
  return env.mediaDevices !== undefined && typeof env.mediaDevices.getUserMedia === 'function' && env.MediaRecorder !== undefined
}

/** Voice is offered only when the proxy has a key and this browser can record. */
export async function voiceAvailable(transport: LlmTransport | undefined, env?: RecorderEnvironment): Promise<boolean> {
  if (transport === undefined || !recordingSupported(env)) return false
  const availability: Availability = await transport.probe().catch(() => OFF)
  return availability.voice
}

const PREFERRED_TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']

/** Asks for the microphone and starts recording. Rejects if the user refuses. */
export async function startRecording(env: RecorderEnvironment = browserEnvironment()): Promise<Recording> {
  if (!recordingSupported(env)) throw new Error('recording is not supported here')
  const stream = await env.mediaDevices!.getUserMedia({ audio: true })
  const Ctor = env.MediaRecorder!
  const mimeType = PREFERRED_TYPES.find((t) => Ctor.isTypeSupported?.(t))
  const recorder = new Ctor(stream, { ...(mimeType === undefined ? {} : { mimeType }), audioBitsPerSecond: 32_000 })
  const chunks: Blob[] = []
  recorder.ondataavailable = (e: BlobEvent) => {
    if (e.data.size > 0) chunks.push(e.data)
  }
  const release = (): void => stream.getTracks().forEach((t) => t.stop())
  const finished = new Promise<Blob>((resolve) => {
    recorder.onstop = () => {
      release()
      resolve(new Blob(chunks, { type: recorder.mimeType || mimeType || 'audio/webm' }))
    }
  })
  const timer = setTimeout(() => {
    if (recorder.state !== 'inactive') recorder.stop()
  }, MAX_RECORDING_MS)
  recorder.start()
  return {
    stop() {
      clearTimeout(timer)
      if (recorder.state !== 'inactive') recorder.stop()
      return finished
    },
    cancel() {
      clearTimeout(timer)
      chunks.length = 0
      recorder.ondataavailable = null
      if (recorder.state !== 'inactive') recorder.stop()
      else release()
    },
  }
}

export type Transcript =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly reason: LlmFailure; readonly note: string }

/** Sends the audio and returns the words. The result is a draft for the composer, nothing more. */
export async function transcribe(audio: Blob, transport: LlmTransport): Promise<Transcript> {
  const reply = await transport.voice(audio)
  if (!reply.ok) return { ok: false, reason: reply.reason, note: offlineNote(reply.reason, 'Type it instead.') }
  const text = reply.text.trim()
  if (text === '') return { ok: false, reason: 'failed', note: 'Nothing was heard. Type it instead.' }
  return { ok: true, text }
}
