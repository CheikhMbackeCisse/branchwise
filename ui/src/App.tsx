/**
 * The workspace: sidebar, conversation, side panel.
 *
 * The flow is the plumbing's: a message becomes a form (filled by the model
 * when it is on, by hand otherwise), the user confirms it, the worker solves
 * it, and the result object is rendered. A sample answers from its stored
 * result with renderTemplate and never reaches the network.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { LoadedDomain, ReadingName, Result, Strategy, UserMove } from '../../engine/types'
import { RefutationView } from './components/RefutationView'
import { moveLabel } from './domain/view'
import { AnswerView, type AnswerProse } from './components/AnswerView'
import { Composer } from './components/Composer'
import { FormCard } from './components/FormCard'
import { Hamburger, PanelGlyph } from './components/Icons'
import { RulesTab } from './components/PanelTabs'
import { PlanTab } from './components/PlanTab'
import { SidePanel, type TabKind } from './components/SidePanel'
import { Sidebar } from './components/Sidebar'
import { SolvingCard } from './components/SolvingCard'
import { StrategiesTab } from './components/StrategiesTab'
import { DOMAIN_SOURCES } from './domain/sources'
import { EngineClient } from './engine/client'
import type { RawForm } from './engine/protocol'
import { capitalise, count, countWord } from './format'
import { PHONE_QUERY, useMediaQuery } from './hooks'
import { SAMPLES, type Sample } from './samples'
import { startRecording, type Recording } from './llm'
import { model } from './services/model'
import { downloadReport } from './state/exportReport'
import { applyFields, fromRaw, initialForm, issueMap, toRaw, type FormState } from './state/formState'
import type { Message, Thread } from './state/types'

const SEED = 4417
const PANEL_DEFAULT = 440
const PANEL_WIDE = 680
const PANEL_MIN = 360
const CHAT_MIN = 420
const SIDEBAR_W = 252

type PanelTab = 'plan' | 'strategies' | 'region' | 'rules'
const TAB_ORDER: readonly PanelTab[] = ['plan', 'strategies', 'region', 'rules']

const PROFILE = { initials: 'CC', name: 'Cheikh Cissé', plan: 'Free plan', language: 'Français' }

type ResultMessage = Extract<Message, { kind: 'result' }>
type FormMessage = Extract<Message, { kind: 'form' }>

function proseOf(m: ResultMessage): AnswerProse {
  if (m.explain === null || m.explain.source === 'template') {
    return { source: 'template', text: '', note: m.explain?.note }
  }
  return { source: 'model', text: m.explain.prose }
}

export function App() {
  const phone = useMediaQuery(PHONE_QUERY)
  const client = useRef<EngineClient | null>(null)
  if (client.current === null) client.current = new EngineClient()
  const ids = useRef(1)
  const nextId = () => ids.current++

  // ---- data -----------------------------------------------------------------
  const [entries, setEntries] = useState<readonly { label: string; domain: LoadedDomain }[]>([])
  const [loadNote, setLoadNote] = useState('')
  const [threads, setThreads] = useState<readonly Thread[]>([])
  const [activeId, setActiveId] = useState<number | null>(null)
  const [pendingDomain, setPendingDomain] = useState<string | null>(null)
  const [stance, setStance] = useState<ReadingName>('guaranteed')
  const [composerNote, setComposerNote] = useState<string | undefined>(undefined)
  const [recording, setRecording] = useState<Recording | null>(null)
  const [heard, setHeard] = useState<{ id: number; text: string } | null>(null)

  /** First press records, second press stops and puts the words in the composer as editable text. */
  const onDictate = async () => {
    if (recording !== null) {
      setRecording(null)
      setComposerNote('Writing down what you said.')
      const audio = await recording.stop()
      const t = await model.transcribe(audio)
      if (t.text !== '') {
        setHeard({ id: nextId(), text: t.text })
        setComposerNote('Check the words before you send them.')
      } else setComposerNote(t.note ?? 'Nothing was heard. Type it instead.')
      return
    }
    if (!(await model.voiceAvailable())) {
      setComposerNote('Dictation needs the language model and a microphone, and one of them is not available here. Type instead.')
      return
    }
    try {
      setRecording(await startRecording())
      setComposerNote('Listening. Press the microphone again to stop.')
    } catch {
      setComposerNote('The microphone could not be opened. Type instead.')
    }
  }

  // ---- layout ---------------------------------------------------------------
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [chatOpen, setChatOpen] = useState(true)
  const [panelOpen, setPanelOpen] = useState(false)
  const [panelWidth, setPanelWidth] = useState(PANEL_DEFAULT)
  const [dragging, setDragging] = useState(false)
  const [openTabs, setOpenTabs] = useState<readonly PanelTab[]>(['plan', 'strategies', 'region'])
  const [tab, setTab] = useState<PanelTab | null>('plan')
  const [ruleLine, setRuleLine] = useState<number | null>(null)
  const scroller = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    let live = true
    void client.current!.load(DOMAIN_SOURCES).then(({ domains, failures }) => {
      if (!live) return
      setEntries(domains)
      const f = failures[0]
      if (f !== undefined) setLoadNote(`The domain file ${f.label} could not be loaded: line ${f.issues[0]?.pos.line ?? 1}, ${f.issues[0]?.message ?? ''}`)
    })
    return () => {
      live = false
    }
  }, [])

  const domains = useMemo(() => entries.map((e) => e.domain), [entries])
  const domainById = useMemo(() => Object.fromEntries(domains.map((d) => [d.file.id, d])) as Record<string, LoadedDomain>, [domains])

  const thread = threads.find((t) => t.id === activeId) ?? null
  const activeDomain: LoadedDomain | undefined =
    (thread !== null ? domainById[thread.domainId] : undefined) ?? (pendingDomain !== null ? domainById[pendingDomain] : undefined) ?? domains[0]

  const lastResult = useMemo((): ResultMessage | null => {
    if (thread === null) return null
    for (let i = thread.messages.length - 1; i >= 0; i--) {
      const m = thread.messages[i]!
      if (m.kind === 'result') return m
    }
    return null
  }, [thread])
  const resultDomain = lastResult === null ? undefined : domainById[lastResult.domainId]
  const solving = thread?.messages.some((m) => m.kind === 'solving' || m.kind === 'replaying') ?? false

  useEffect(() => {
    const el = scroller.current
    if (el !== null) el.scrollTop = el.scrollHeight
  }, [thread?.messages.length])

  // Crossing 900px: the drawer and the full screen panel belong to the narrow
  // layout only. A panel opened beside the conversation does not come back as
  // a screen that hides it.
  useEffect(() => {
    if (phone) setPanelOpen(false)
    else setDrawerOpen(false)
  }, [phone])

  useEffect(() => {
    if (!drawerOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [drawerOpen])

  // ---- thread helpers -------------------------------------------------------
  const patchThread = useCallback((id: number, fn: (t: Thread) => Thread) => {
    setThreads((all) => all.map((t) => (t.id === id ? fn(t) : t)))
  }, [])
  const patchMessage = useCallback(
    (tid: number, mid: number, fn: (m: Message) => Message) => patchThread(tid, (t) => ({ ...t, messages: t.messages.map((m) => (m.id === mid ? fn(m) : m)) })),
    [patchThread],
  )
  const newThread = (domainId: string, title: string, messages: Message[]): Thread => {
    const t: Thread = { id: nextId(), title, domainId, messages }
    setThreads((all) => [...all, t])
    setActiveId(t.id)
    return t
  }
  const formMessage = (domain: LoadedDomain, form: FormState, filled: number, empty: number): FormMessage => ({
    kind: 'form',
    id: nextId(),
    domainId: domain.file.id,
    form,
    filled,
    empty,
    status: 'open',
    issues: {},
    issueNote: '',
  })
  const closeForms = (ms: readonly Message[]): Message[] => ms.map((m) => (m.kind === 'form' && m.status === 'open' ? { ...m, status: 'closed' as const } : m))

  const openPanelAt = useCallback(
    (t: PanelTab) => {
      setOpenTabs((x) => (x.includes(t) ? x : TAB_ORDER.filter((a) => a === t || x.includes(a))))
      setTab(t)
      setPanelOpen(true)
      if (phone) setDrawerOpen(false)
    },
    [phone],
  )

  /** A solved result arrives. Only a live solve asks the model for prose; a sample never does. */
  const showResult = (tid: number, mid: number, result: Result, domain: LoadedDomain, fromSample: boolean) => {
    if (!fromSample) {
      // The same label and figure options as the template in AnswerView, so the guard and the screen agree.
      const label = capitalise(domain.file.readout.tight_point.label)
      void model.explainResult(result, label).then((explain) => patchMessage(tid, mid, (m) => (m.kind === 'result' ? { ...m, explain } : m)))
    }
    if (!phone) {
      setPanelOpen(true)
      setTab((t) => t ?? 'plan')
    }
  }

  // ---- flows ----------------------------------------------------------------
  const onSend = async (text: string, files: readonly File[]) => {
    setComposerNote(files.length > 0 ? 'Reading documents is not built yet. The file stayed on your device.' : undefined)
    if (text === '' || activeDomain === undefined) return
    const user: Message = { kind: 'user', id: nextId(), text }
    const domain = thread !== null ? (domainById[thread.domainId] ?? activeDomain) : activeDomain
    let tid = thread?.id ?? null
    if (tid === null) tid = newThread(domain.file.id, text.length > 40 ? `${text.slice(0, 40).trimEnd()}...` : text, [user]).id
    else patchThread(tid, (t) => ({ ...t, messages: [...closeForms(t.messages), user] }))
    const reply = await model.parseToForm(text, domain.file.position_schema)
    // A follow up starts from the form the user last confirmed, as they typed it.
    // Only when there is none (a stored sample) is it rebuilt from the raw values.
    const typed = [...(thread?.messages ?? [])].reverse().find((m): m is FormMessage => m.kind === 'form' && m.domainId === domain.file.id)
    const prior = lastResult !== null && lastResult.domainId === domain.file.id ? lastResult : null
    const base = typed !== undefined ? typed.form : prior !== null ? fromRaw(domain, prior.raw) : initialForm(domain)
    const form = applyFields(domain, base, reply.fields)
    const lead =
      reply.filled.length > 0
        ? 'The language model read your message into the form below. It fills fields and never solves. Check every field, then confirm.'
        : `${reply.note ?? 'The model found nothing to fill. Fill the form by hand.'} Nothing is solved until you confirm.`
    const say: Message = { kind: 'text', id: nextId(), text: lead }
    const fm = formMessage(domain, form, reply.filled.length, reply.filled.length === 0 ? 0 : reply.empty.length)
    patchThread(tid, (t) => ({ ...t, messages: [...t.messages, say, fm] }))
  }

  const onSample = (sampleId: string) => {
    const s: Sample | undefined = SAMPLES.find((x) => x.id === sampleId)
    if (s === undefined) return
    const entry = entries.find((e) => e.label === s.domainFile)
    if (entry === undefined) {
      setLoadNote(`The domain file ${s.domainFile} is not loaded.`)
      return
    }
    const domain = entry.domain
    const user: Message = { kind: 'user', id: nextId(), text: s.question }
    if (s.result !== null && s.digest === domain.digest) {
      const rm: ResultMessage = { kind: 'result', id: nextId(), domainId: domain.file.id, raw: s.form, result: s.result, seed: s.seed, fromSample: true, explain: null }
      const t = newThread(domain.file.id, s.title, [user, rm])
      showResult(t.id, rm.id, s.result, domain, true)
    } else {
      const say: Message = {
        kind: 'text',
        id: nextId(),
        text: 'The domain file changed since this example was solved, so the stored answer is not used. Confirm to solve it again here.',
      }
      newThread(domain.file.id, s.title, [user, say, formMessage(domain, fromRaw(domain, s.form), 0, 0)])
    }
    setDrawerOpen(false)
  }

  const onConfirm = (tid: number, fm: FormMessage) => {
    const domain = domainById[fm.domainId]
    if (domain === undefined) return
    const raw: RawForm = toRaw(domain, fm.form)
    const solvingId = nextId()
    patchThread(tid, (t) => ({
      ...t,
      messages: [
        ...t.messages.map((m) => (m.id === fm.id && m.kind === 'form' ? { ...m, status: 'solving' as const, issues: {}, issueNote: '' } : m)),
        { kind: 'solving', id: solvingId, states: 0, step: 0, startedAt: performance.now() },
      ],
    }))
    const drop = (t: Thread, then: (ms: readonly Message[]) => readonly Message[]): Thread => ({ ...t, messages: then(t.messages.filter((m) => m.id !== solvingId)) })
    void client.current!
      .solve(fm.domainId, raw, SEED, {
        onProgress: (p) => patchMessage(tid, solvingId, (m) => (m.kind === 'solving' ? { ...m, states: p.states, step: p.step } : m)),
      })
      .then((out) => {
        if (out.kind === 'result') {
          const mid = nextId()
          patchThread(tid, (t) =>
            drop(t, (ms) => [
              ...ms.map((m) => (m.id === fm.id && m.kind === 'form' ? { ...m, status: 'closed' as const } : m)),
              { kind: 'result', id: mid, domainId: fm.domainId, raw, result: out.result, seed: SEED, fromSample: false, explain: null },
            ]),
          )
          showResult(tid, mid, out.result, domain, false)
        } else if (out.kind === 'issues') {
          patchThread(tid, (t) =>
            drop(t, (ms) =>
              ms.map((m) =>
                m.id === fm.id && m.kind === 'form'
                  ? { ...m, status: 'open' as const, issues: issueMap(out.issues), issueNote: out.issues.length === 1 ? 'One field needs attention before this can be solved.' : 'Some fields need attention before this can be solved.' }
                  : m,
              ),
            ),
          )
        } else {
          const note = out.kind === 'failed' ? `The solve stopped: ${out.message}` : 'The solve was cancelled.'
          patchThread(tid, (t) =>
            drop(t, (ms) => [...ms.map((m) => (m.id === fm.id && m.kind === 'form' ? { ...m, status: 'open' as const } : m)), { kind: 'text', id: nextId(), text: note }]),
          )
        }
      })
  }

  /** The user's own strategy, held every step, replayed by the engine against the last confirmed position. */
  const onTestStrategy = (move: UserMove) => {
    if (thread === null || lastResult === null) return
    const domain = domainById[lastResult.domainId]
    if (domain === undefined) return
    const tid = thread.id
    const raw = lastResult.raw
    const strategy: Strategy = { kind: 'hold', move }
    const label = moveLabel(domain, move)
    const waitId = nextId()
    patchThread(tid, (t) => ({
      ...t,
      messages: [...closeForms(t.messages), { kind: 'user', id: nextId(), text: `Test my plan: ${label}.` }, { kind: 'replaying', id: waitId, label }],
    }))
    if (phone) setPanelOpen(false)
    void client.current!.refute(lastResult.domainId, raw, lastResult.seed, strategy).then((out) => {
      patchThread(tid, (t) => {
        const ms = t.messages.filter((m) => m.id !== waitId)
        if (out.kind === 'replay') {
          return { ...t, messages: [...ms, { kind: 'refutation', id: nextId(), domainId: domain.file.id, raw, strategy, replay: out.replay, seed: lastResult.seed }] }
        }
        const say = out.kind === 'failed' ? `The replay stopped: ${out.message}` : out.kind === 'issues' ? 'The position needs attention before it can be replayed.' : 'The replay was cancelled.'
        return { ...t, messages: [...ms, { kind: 'text', id: nextId(), text: say }] }
      })
    })
  }

  const onNewQuestion = () => {
    setActiveId(null)
    setDrawerOpen(false)
  }

  // ---- layout controls ------------------------------------------------------
  const clampPanel = useCallback(
    (w: number) => Math.max(PANEL_MIN, Math.min(w, window.innerWidth - (sidebarOpen ? SIDEBAR_W : 0) - CHAT_MIN)),
    [sidebarOpen],
  )
  const onHandleDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    setDragging(true)
  }
  const onHandleMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragging) setPanelWidth(clampPanel(window.innerWidth - e.clientX - 4))
  }
  const closePanel = () => {
    setPanelOpen(false)
    setChatOpen(true)
  }

  // ---- panel content --------------------------------------------------------
  const strategies = lastResult !== null && lastResult.result.kind !== 'error' ? lastResult.result.assumptions.userMoves.length : null
  const kinds: TabKind[] = [
    { id: 'plan', label: 'The plan' },
    { id: 'strategies', label: strategies === null ? 'Strategies' : `${capitalise(countWord(strategies))} strategies` },
    { id: 'region', label: 'Proved region' },
    { id: 'rules', label: 'Domain file' },
  ]

  const panelBody = (() => {
    if (tab === 'rules') return <RulesTab domain={resultDomain ?? activeDomain} line={ruleLine} />
    if (lastResult === null || resultDomain === undefined) return <p className="panel-empty">Nothing is solved yet. The plan appears here once a position is solved.</p>
    const r = lastResult.result
    if (tab === 'plan') {
      if (r.kind === 'guaranteed' || r.kind === 'not_guaranteed') return <PlanTab domain={resultDomain} result={r} />
      return <p className="panel-empty">This answer has no plan to show. The reason is in the conversation.</p>
    }
    if (tab === 'strategies') return <StrategiesTab domain={resultDomain} result={r} onTest={onTestStrategy} busy={solving} />
    return <p className="panel-empty">The proved region is drawn in a later pass.</p>
  })()

  const panel = (
    <SidePanel
      kinds={kinds}
      open={openTabs}
      active={tab}
      onActivate={(id) => setTab(id as PanelTab)}
      onCloseTab={(id) => {
        const left = openTabs.filter((t) => t !== id)
        setOpenTabs(left)
        if (tab === id) setTab(left[0] ?? null)
      }}
      onOpenTab={(id) => openPanelAt(id as PanelTab)}
      onExport={lastResult !== null && resultDomain !== undefined ? () => downloadReport(resultDomain, lastResult.result, lastResult.seed, lastResult.raw) : undefined}
      onClose={closePanel}
      widen={
        phone
          ? undefined
          : !chatOpen
            ? { on: true, label: 'Show the conversation', toggle: () => setChatOpen(true) }
            : { on: panelWidth >= PANEL_WIDE, label: panelWidth >= PANEL_WIDE ? 'Narrow this panel' : 'Widen this panel', toggle: () => setPanelWidth((w) => (w >= PANEL_WIDE ? PANEL_DEFAULT : clampPanel(PANEL_WIDE))) }
      }
    >
      {panelBody}
    </SidePanel>
  )

  // ---- render ---------------------------------------------------------------
  const title = thread?.title ?? 'New question'
  const metaDomain = resultDomain ?? activeDomain
  const seed = lastResult?.seed ?? SEED

  const sidebar = (
    <Sidebar
      samples={SAMPLES.map((s) => ({ id: s.id, title: s.title }))}
      threads={threads.map((t) => ({ id: String(t.id), title: t.title }))}
      activeId={activeId === null ? null : String(activeId)}
      profile={PROFILE}
      onSample={onSample}
      onThread={(id) => {
        setActiveId(Number(id))
        setDrawerOpen(false)
      }}
      onNewQuestion={onNewQuestion}
      onDomainFiles={() => {
        setRuleLine(null)
        openPanelAt('rules')
      }}
      onCollapse={() => (phone ? setDrawerOpen(false) : setSidebarOpen(false))}
      collapseLabel={phone ? 'Close the menu' : 'Hide sidebar'}
    />
  )

  const messages = thread?.messages ?? []

  return (
    <div className={`app${phone ? ' app-phone' : ''}`}>
      {phone ? (
        drawerOpen && (
          <div className="drawer" role="dialog" aria-modal="true" aria-label="Conversations">
            <button type="button" className="drawer-back" aria-label="Close the menu" onClick={() => setDrawerOpen(false)} />
            {sidebar}
          </div>
        )
      ) : (
        sidebarOpen && sidebar
      )}

      {chatOpen || phone ? (
        <main className="chat" aria-label="Conversation" inert={phone && (drawerOpen || panelOpen)}>
          {phone ? (
            <div className="topbar">
              <button type="button" className="ico" aria-label="Conversations" onClick={() => setDrawerOpen(true)}>
                <Hamburger />
              </button>
              <div className="topbar-text">
                <div className="topbar-title">{title}</div>
                {metaDomain !== undefined && (
                  <div className="topbar-meta mono">
                    {metaDomain.file.id} v{metaDomain.file.version}, seed {count(seed)}
                  </div>
                )}
              </div>
              <button type="button" className="ico" aria-label="Open the panel" onClick={() => openPanelAt(tab ?? 'plan')}>
                <PanelGlyph side="right" colour="#15201B" />
              </button>
            </div>
          ) : (
            <div className="chat-head">
              {!sidebarOpen && (
                <button type="button" className="ico" aria-label="Show sidebar" title="Show sidebar" onClick={() => setSidebarOpen(true)}>
                  <PanelGlyph side="left" />
                </button>
              )}
              <span className="chat-title">{title}</span>
              {metaDomain !== undefined && (
                <span className="chat-meta">
                  {metaDomain.file.title} <span className="mono chat-version">v{metaDomain.file.version}</span>
                </span>
              )}
              <span className="mono chat-seed">seed {count(seed)}</span>
              {panelOpen ? (
                <button type="button" className="ico chat-collapse" aria-label="Hide the conversation" title="Hide the conversation" onClick={() => setChatOpen(false)}>
                  <PanelGlyph side="right" />
                </button>
              ) : (
                <button type="button" className="ico chat-collapse" aria-label="Open the panel" title="Open the panel" onClick={() => setPanelOpen(true)}>
                  <PanelGlyph side="right" />
                </button>
              )}
            </div>
          )}

          <div className="scroll chat-body" ref={scroller}>
            <div className="chat-col" role="log" aria-live="polite">
              {loadNote !== '' && <p className="note">{loadNote}</p>}
              {thread === null ? (
                <Start
                  ready={entries.length > 0}
                  domain={activeDomain}
                  domains={domains}
                  onPick={(id) => setPendingDomain(id)}
                  onSample={onSample}
                />
              ) : (
                messages.map((m) => {
                  if (m.kind === 'user')
                    return (
                      <div key={m.id} className={`bubble${m.text.length < 60 ? ' bubble-short' : ''}`}>
                        <p>{m.text}</p>
                      </div>
                    )
                  if (m.kind === 'text') return <p key={m.id} className="body-text">{m.text}</p>
                  if (m.kind === 'solving') return <SolvingCard key={m.id} states={m.states} startedAt={m.startedAt} onCancel={() => client.current!.cancel()} />
                  if (m.kind === 'replaying')
                    return (
                      <p key={m.id} className="body-text" role="status">
                        Replaying your plan in your browser against every line your limits allow.
                      </p>
                    )
                  if (m.kind === 'refutation') {
                    const d = domainById[m.domainId]
                    return d === undefined ? null : <RefutationView key={m.id} domain={d} strategy={m.strategy} replay={m.replay} />
                  }
                  if (m.kind === 'form') {
                    const d = domainById[m.domainId]
                    if (d === undefined || m.status === 'closed') return null
                    return (
                      <FormCard
                        key={m.id}
                        domain={d}
                        domains={domains}
                        form={m.form}
                        filled={m.filled}
                        empty={m.empty}
                        issues={m.issues}
                        issueNote={m.issueNote}
                        status={m.status}
                        canSwitchDomain={!thread.messages.some((x) => x.kind === 'result')}
                        onChange={(form) => patchMessage(thread.id, m.id, (x) => (x.kind === 'form' ? { ...x, form } : x))}
                        onDomain={(id) => {
                          const nd = domainById[id]
                          if (nd === undefined) return
                          patchThread(thread.id, (t) => ({
                            ...t,
                            domainId: id,
                            messages: t.messages.map((x) => (x.id === m.id && x.kind === 'form' ? { ...x, domainId: id, form: initialForm(nd), issues: {}, issueNote: '' } : x)),
                          }))
                        }}
                        onConfirm={() => onConfirm(thread.id, m)}
                        onReset={() => patchMessage(thread.id, m.id, (x) => (x.kind === 'form' ? { ...x, form: initialForm(d), issues: {}, issueNote: '' } : x))}
                      />
                    )
                  }
                  const d = domainById[m.domainId]
                  if (d === undefined) return null
                  return (
                    <AnswerView
                      key={m.id}
                      domain={d}
                      result={m.result}
                      stance={stance}
                      prose={proseOf(m)}
                      fromSample={m.fromSample}
                      shortcuts={phone ? kinds.filter((k) => k.id !== 'rules').map((k) => ({ id: k.id, label: k.label })) : undefined}
                      onShortcut={(id) => openPanelAt(id as PanelTab)}
                    />
                  )
                })
              )}
            </div>
          </div>

          <div className="composer-wrap">
            {activeDomain !== undefined && (
              <Composer
                file={activeDomain.file}
                stance={stance}
                onStance={setStance}
                busy={solving || entries.length === 0}
                placeholder={thread === null ? 'Describe your situation in your own words' : 'Change a number, or ask what happens if'}
                onSend={(t, f) => void onSend(t, f)}
                dictating={recording !== null}
                onDictate={() => void onDictate()}
                heard={heard}
                note={composerNote}
              />
            )}
          </div>
        </main>
      ) : (
        <div className="chat-rail">
          <button type="button" className="ico" aria-label="Show the conversation" title="Show the conversation" onClick={() => setChatOpen(true)}>
            <PanelGlyph side="right" />
          </button>
        </div>
      )}

      {panelOpen && !phone && chatOpen && (
        <div
          className={`handle${dragging ? ' handle-drag' : ''}`}
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize the panel"
          aria-valuenow={panelWidth}
          aria-valuemin={PANEL_MIN}
          tabIndex={0}
          onPointerDown={onHandleDown}
          onPointerMove={onHandleMove}
          onPointerUp={() => setDragging(false)}
          onPointerCancel={() => setDragging(false)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') setPanelWidth((w) => clampPanel(w + 16))
            if (e.key === 'ArrowRight') setPanelWidth((w) => clampPanel(w - 16))
          }}
        >
          <span />
        </div>
      )}

      {panelOpen && (
        <div className={`panel-wrap${phone ? ' panel-full' : chatOpen ? '' : ' panel-grow'}`} style={!phone && chatOpen ? { width: panelWidth } : undefined}>
          {panel}
        </div>
      )}
    </div>
  )
}

function Start({
  ready,
  domain,
  domains,
  onPick,
  onSample,
}: {
  ready: boolean
  domain: LoadedDomain | undefined
  domains: readonly LoadedDomain[]
  onPick: (id: string) => void
  onSample: (id: string) => void
}) {
  if (!ready) return <p className="body-text">Loading the rules.</p>
  return (
    <div className="start">
      <h2 className="answer-heading">{domain?.file.question ?? ''}</h2>
      <p className="body-text">
        Describe your situation below, or open an example. Branchwise looks for a plan that holds whatever happens inside the limits you set, and says so when there is none.
      </p>
      {domains.length > 1 && (
        <div className="start-group">
          <h3 className="start-title">Questions it can answer</h3>
          <div className="chips">
            {domains.map((d) => (
              <button key={d.file.id} type="button" className={`btn btn-chip${d.file.id === domain?.file.id ? ' btn-chip-on' : ''}`} aria-pressed={d.file.id === domain?.file.id} onClick={() => onPick(d.file.id)}>
                {d.file.title}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="start-group">
        <h3 className="start-title">Examples, answered instantly</h3>
        {SAMPLES.map((s) => (
          <button key={s.id} type="button" className="start-sample" data-sample={s.id} onClick={() => onSample(s.id)}>
            <span className="start-sample-title">{s.title}</span>
            <span className="start-sample-q">{s.question}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
