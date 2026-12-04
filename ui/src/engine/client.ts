import type { DomainIssue, Result, Strategy } from '../../../engine/types'
import type { DomainEntry, DomainSource, FromWorker, LoadFailure, RawForm, Replay, ToWorker } from './protocol'

export type RefuteOutcome =
  | { readonly kind: 'replay'; readonly replay: Replay }
  | { readonly kind: 'issues'; readonly where: 'position' | 'shocks'; readonly issues: readonly DomainIssue[] }
  | { readonly kind: 'failed'; readonly message: string }
  | { readonly kind: 'cancelled' }

export interface SolveHandlers {
  onProgress(p: { step: number; states: number }): void
}

export type SolveOutcome =
  | { readonly kind: 'result'; readonly result: Result }
  | { readonly kind: 'issues'; readonly where: 'position' | 'shocks'; readonly issues: readonly DomainIssue[] }
  | { readonly kind: 'failed'; readonly message: string }
  | { readonly kind: 'cancelled' }

/**
 * One module Web Worker behind promises. Cancelling terminates the worker and
 * starts a fresh one, since a solve in progress cannot be interrupted.
 */
export class EngineClient {
  private worker: Worker
  private next = 1
  private files: readonly DomainSource[] = []
  private pending = new Map<number, (m: FromWorker) => void>()
  private cancelActive: (() => void) | null = null

  constructor() {
    this.worker = this.spawn()
  }

  private spawn(): Worker {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (ev: MessageEvent<FromWorker>) => {
      const h = this.pending.get(ev.data.id)
      if (h !== undefined) h(ev.data)
    }
    return w
  }

  private post(m: ToWorker): void {
    this.worker.postMessage(m)
  }

  load(files: readonly DomainSource[]): Promise<{ domains: readonly DomainEntry[]; failures: readonly LoadFailure[] }> {
    this.files = files
    const id = this.next++
    return new Promise((resolve) => {
      this.pending.set(id, (m) => {
        if (m.type !== 'loaded') return
        this.pending.delete(id)
        resolve({ domains: m.domains, failures: m.failures })
      })
      this.post({ type: 'load', id, files })
    })
  }

  solve(domainId: string, form: RawForm, seed: number, handlers: SolveHandlers): Promise<SolveOutcome> {
    const id = this.next++
    return new Promise((resolve) => {
      const finish = (o: SolveOutcome) => {
        this.pending.delete(id)
        this.cancelActive = null
        resolve(o)
      }
      this.cancelActive = () => finish({ kind: 'cancelled' })
      this.pending.set(id, (m) => {
        if (m.type === 'progress') handlers.onProgress({ step: m.step, states: m.states })
        else if (m.type === 'done') finish({ kind: 'result', result: m.result })
        else if (m.type === 'issues') finish({ kind: 'issues', where: m.where, issues: m.issues })
        else if (m.type === 'failed') finish({ kind: 'failed', message: m.message })
      })
      this.post({ type: 'solve', id, domainId, form, seed })
    })
  }

  /** Replays the user's own strategy. See Replay in protocol.ts for what comes back. */
  refute(domainId: string, form: RawForm, seed: number, strategy: Strategy): Promise<RefuteOutcome> {
    const id = this.next++
    return new Promise((resolve) => {
      const finish = (o: RefuteOutcome) => {
        this.pending.delete(id)
        this.cancelActive = null
        resolve(o)
      }
      this.cancelActive = () => finish({ kind: 'cancelled' })
      this.pending.set(id, (m) => {
        if (m.type === 'replayed') finish({ kind: 'replay', replay: m.replay })
        else if (m.type === 'issues') finish({ kind: 'issues', where: m.where, issues: m.issues })
        else if (m.type === 'failed') finish({ kind: 'failed', message: m.message })
      })
      this.post({ type: 'refute', id, domainId, form, seed, strategy })
    })
  }
  /** Stops the running solve. The worker is replaced and the domains are loaded into it again. */
  cancel(): void {
    if (this.cancelActive === null) return
    const done = this.cancelActive
    this.worker.terminate()
    this.pending.clear()
    this.worker = this.spawn()
    done()
    void this.load(this.files)
  }
}

