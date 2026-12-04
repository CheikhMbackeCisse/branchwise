/**
 * Milestone wiring: the chat column sends a position to the worker and renders
 * the result object. It uses the plain renderers in Plain.tsx. The styled
 * components replace them once their props are published; the full shell kept
 * for that step is in tools/parked/App.full.tsx.txt.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { LoadedDomain } from '../../engine/types'
import { PlainForm, PlainResult } from './Plain'
import { DOMAIN_SOURCES } from './domain/sources'
import { EngineClient } from './engine/client'
import { groupInt } from './domain/format'
import { SAMPLES } from './samples'
import type { Sample } from './samples'
import { model } from './services/model'
import { applyFields, fromRaw, initialForm, issueMap, toRaw } from './state/formState'
import type { Message } from './state/types'

const SEED = 4417

export function App() {
  const client = useRef<EngineClient | null>(null)
  if (client.current === null) client.current = new EngineClient()
  const ids = useRef(1)
  const nextId = () => ids.current++

  const [entries, setEntries] = useState<readonly { label: string; domain: LoadedDomain }[]>([])
  const [messages, setMessages] = useState<readonly Message[]>([])
  const [domainId, setDomainId] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [note, setNote] = useState('')

  useEffect(() => {
    let live = true
    void client.current!.load(DOMAIN_SOURCES).then(({ domains, failures }) => {
      if (!live) return
      setEntries(domains)
      setDomainId((d) => d ?? domains[0]?.domain.file.id ?? null)
      if (failures.length > 0) setNote(`${failures[0]!.label}, line ${failures[0]!.issues[0]?.pos.line ?? 1}: ${failures[0]!.issues[0]?.message ?? ''}`)
    })
    return () => { live = false }
  }, [])

  const byId = useMemo(() => Object.fromEntries(entries.map((e) => [e.domain.file.id, e.domain])) as Record<string, LoadedDomain>, [entries])
  const domain = domainId === null ? undefined : byId[domainId]
  const solving = messages.some((m) => m.kind === 'solving')

  const patch = (id: number, fn: (m: Message) => Message) => setMessages((all) => all.map((m) => (m.id === id ? fn(m) : m)))

  const send = async () => {
    const t = text.trim()
    if (t === '' || domain === undefined) return
    setText('')
    const reply = await model.parseToForm(t, domain.file.position_schema)
    const form = applyFields(domain, initialForm(domain), reply.fields)
    setMessages((all) => [
      ...all.map((m) => (m.kind === 'form' && m.status === 'open' ? { ...m, status: 'closed' as const } : m)),
      { kind: 'user', id: nextId(), text: t },
      { kind: 'form', id: nextId(), domainId: domain.file.id, form, filled: reply.filled.length, empty: reply.empty.length, status: 'open', issues: {}, issueNote: '' },
    ])
  }

  const confirm = (fm: Extract<Message, { kind: 'form' }>) => {
    const d = byId[fm.domainId]
    if (d === undefined) return
    const raw = toRaw(d, fm.form)
    const sid = nextId()
    setMessages((all) => [
      ...all.map((m) => (m.id === fm.id && m.kind === 'form' ? { ...m, status: 'solving' as const, issues: {}, issueNote: '' } : m)),
      { kind: 'solving', id: sid, states: 0, step: 0, startedAt: performance.now() },
    ])
    void client.current!
      .solve(fm.domainId, raw, SEED, { onProgress: (p) => patch(sid, (m) => (m.kind === 'solving' ? { ...m, states: p.states, step: p.step } : m)) })
      .then((out) => {
        setMessages((all) => {
          const rest = all.filter((m) => m.id !== sid)
          if (out.kind === 'result') {
            return [
              ...rest.map((m) => (m.id === fm.id && m.kind === 'form' ? { ...m, status: 'closed' as const } : m)),
              { kind: 'result', id: nextId(), domainId: fm.domainId, raw, result: out.result, seed: SEED, fromSample: false, explain: null },
            ]
          }
          if (out.kind === 'issues') {
            return rest.map((m) => (m.id === fm.id && m.kind === 'form' ? { ...m, status: 'open' as const, issues: issueMap(out.issues), issueNote: 'Some fields need attention.' } : m))
          }
          const say = out.kind === 'failed' ? `The solve stopped: ${out.message}` : 'The solve was cancelled.'
          return [...rest.map((m) => (m.id === fm.id && m.kind === 'form' ? { ...m, status: 'open' as const } : m)), { kind: 'text', id: nextId(), text: say }]
        })
      })
  }

  const openSample = (s: Sample) => {
    const entry = entries.find((e) => e.label === s.domainFile)
    if (entry === undefined) return
    const d = entry.domain
    const user: Message = { kind: 'user', id: nextId(), text: s.question }
    if (s.result !== null && s.digest === d.digest) {
      setMessages([user, { kind: 'result', id: nextId(), domainId: d.file.id, raw: s.form, result: s.result, seed: s.seed, fromSample: true, explain: null }])
    } else {
      setMessages([user, { kind: 'text', id: nextId(), text: 'The domain file changed since this example was solved. Confirm to solve it again.' }, { kind: 'form', id: nextId(), domainId: d.file.id, form: fromRaw(d, s.form), filled: 0, empty: 0, status: 'open', issues: {}, issueNote: '' }])
    }
    setDomainId(d.file.id)
  }

  return (
    <main aria-label="Conversation" style={{ maxWidth: 720, margin: '0 auto', padding: 24 }}>
      <h1>Boundwise</h1>
      {note !== '' && <p>{note}</p>}
      <p>
        {entries.length === 0 ? 'Loading the rules.' : 'Examples: '}
        {SAMPLES.map((s) => (
          <button key={s.id} type="button" data-sample={s.id} onClick={() => openSample(s)}>{s.title}</button>
        ))}
      </p>
      {entries.length > 1 && (
        <label>
          Question{' '}
          <select value={domainId ?? ''} onChange={(e) => setDomainId(e.target.value)} aria-label="Question">
            {entries.map((e) => <option key={e.domain.file.id} value={e.domain.file.id}>{e.domain.file.title}</option>)}
          </select>
        </label>
      )}
      {domain !== undefined && <p>{domain.file.question}</p>}

      <div role="log">
        {messages.map((m) => {
          if (m.kind === 'user') return <p key={m.id} data-msg="user"><strong>You:</strong> {m.text}</p>
          if (m.kind === 'text') return <p key={m.id}>{m.text}</p>
          if (m.kind === 'solving') {
            return (
              <p key={m.id} role="status" data-solving>
                Solving in your browser: <span className="mono" data-states={m.states}>{groupInt(m.states)}</span> states searched.{' '}
                <button type="button" onClick={() => client.current!.cancel()}>Cancel</button>
              </p>
            )
          }
          if (m.kind === 'form') {
            const d = byId[m.domainId]
            if (d === undefined || m.status === 'closed') return null
            return (
              <PlainForm
                key={m.id}
                domain={d}
                form={m.form}
                issues={m.issues}
                disabled={m.status !== 'open'}
                onChange={(form) => patch(m.id, (x) => (x.kind === 'form' ? { ...x, form } : x))}
                onConfirm={() => confirm(m)}
              />
            )
          }
          const d = byId[m.domainId]
          return d === undefined ? null : <PlainResult key={m.id} result={m.result} domain={d} />
        })}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          void send()
        }}
      >
        <textarea aria-label="Your message" value={text} onChange={(e) => setText(e.target.value)} placeholder="Describe your situation in your own words" rows={2} style={{ width: '100%' }} />
        <button type="submit" disabled={solving || text.trim() === '' || domain === undefined}>Send</button>
      </form>
    </main>
  )
}
