/**
 * The composer from the reference: an optional follow up question on top,
 * then the text field and the four controls (attach, stance, dictate, send),
 * then the lowercase disclaimer. It calls nothing itself; the workspace
 * decides what a send, an attachment or a dictation does.
 */
import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react'
import type { DomainFile, ReadingName } from '../../../engine/types'
import { READING_KIND, READING_NAMES } from '../../../engine/types'
import { useDismiss } from '../hooks'
import { Chevron, Close, Mic, Send, SmallPlus } from './Icons'

export interface FollowUp {
  readonly question: string
  readonly options: readonly string[]
}

export interface ComposerProps {
  readonly file: DomainFile
  readonly stance: ReadingName
  readonly onStance: (s: ReadingName) => void
  readonly onSend: (text: string, files: readonly File[]) => void
  /** True while a solve runs or the rules are loading: sending is held. */
  readonly busy: boolean
  readonly placeholder: string
  readonly dictating: boolean
  readonly onDictate: () => void
  readonly followUp?: FollowUp | undefined
  readonly onFollowUp?: (answer: string) => void
  /** One line above the field, for example why dictation is unavailable. */
  readonly note?: string | undefined
  /** Words from a voice note. Each new id is added to the field as editable text. */
  readonly heard?: { readonly id: number; readonly text: string } | null
}

export function Composer(p: ComposerProps): ReactElement {
  const [text, setText] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [own, setOwn] = useState('')
  const area = useRef<HTMLTextAreaElement>(null)
  const picker = useRef<HTMLInputElement>(null)

  const heardId = p.heard?.id
  useEffect(() => {
    const words = p.heard?.text
    if (words === undefined) return
    setText((t) => (t.trim() === '' ? words : `${t.trimEnd()} ${words}`))
    area.current?.focus()
    // Only a new voice note adds text.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [heardId])

  useEffect(() => {
    const el = area.current
    if (el === null) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`
  }, [text])

  const canSend = !p.busy && (text.trim() !== '' || files.length > 0)
  const send = () => {
    if (!canSend) return
    p.onSend(text.trim(), files)
    setText('')
    setFiles([])
  }

  return (
    <div className="composer">
      {p.followUp !== undefined && (
        <div className="followup">
          <p className="followup-q">{p.followUp.question}</p>
          <div className="followup-options">
            {p.followUp.options.map((o) => (
              <button key={o} type="button" className="btn btn-chip" onClick={() => p.onFollowUp?.(o)}>
                {o}
              </button>
            ))}
          </div>
          <input
            type="text"
            className="followup-own"
            placeholder="Or tell me yourself"
            aria-label="Or tell me yourself"
            value={own}
            onChange={(e) => setOwn(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && own.trim() !== '') {
                p.onFollowUp?.(own.trim())
                setOwn('')
              }
            }}
          />
        </div>
      )}

      <div className={`composer-box${p.followUp === undefined ? ' composer-box-alone' : ''}`}>
        {p.note !== undefined && <p className="composer-note">{p.note}</p>}
        {files.length > 0 && (
          <ul className="attachments" aria-label="Attached documents">
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`} className="attachment">
                <span className="attachment-name">{f.name}</span>
                <button
                  type="button"
                  className="ico"
                  aria-label={`Remove ${f.name}`}
                  onClick={() => setFiles((xs) => xs.filter((_, j) => j !== i))}
                >
                  <Close size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <textarea
          ref={area}
          className="composer-field"
          rows={1}
          placeholder={p.placeholder}
          aria-label="Message"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              send()
            }
          }}
        />
        <div className="composer-controls">
          <button type="button" className="ico ico-boxed" aria-label="Attach a document" onClick={() => picker.current?.click()}>
            <SmallPlus />
          </button>
          <input
            ref={picker}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              const picked = [...(e.target.files ?? [])]
              if (picked.length > 0) setFiles((xs) => [...xs, ...picked])
              e.target.value = ''
            }}
          />
          <StanceMenu file={p.file} stance={p.stance} onStance={p.onStance} />
          <div className="composer-right">
            <button
              type="button"
              className={`ico ico-boxed dictate${p.dictating ? ' dictate-on' : ''}`}
              aria-label={p.dictating ? 'Stop dictating' : 'Dictate'}
              aria-pressed={p.dictating}
              onClick={p.onDictate}
            >
              <Mic />
            </button>
            <button type="button" className="send" aria-label="Send" disabled={!canSend} onClick={send}>
              <Send />
            </button>
          </div>
        </div>
      </div>

      <p className="disclaimer">
        branchwise reads your words and writes the sentences. it can get those wrong. the figures come from the engine and the rules you can open.
      </p>
    </div>
  )
}

/** Which reading leads the answer. Only the guaranteed reading is a guarantee; the menu says so. */
function StanceMenu({ file, stance, onStance }: { file: DomainFile; stance: ReadingName; onStance: (s: ReadingName) => void }): ReactElement {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const close = useCallback(() => setOpen(false), [])
  const refs = useRef([button, menu]).current
  useDismiss(open, close, refs)
  useEffect(() => {
    if (open) menu.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus()
  }, [open])

  const order: readonly ReadingName[] = ['guaranteed', ...READING_NAMES.filter((n) => n !== 'guaranteed')]

  return (
    <div className="stance">
      <button
        ref={button}
        type="button"
        className="btn btn-chip"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="stance-prefix">Stance: </span>
        <span className="stance-name">{stance}</span>
        <Chevron dir="down" size={12} />
      </button>
      {open && (
        <div ref={menu} className="popover stance-menu" role="menu" aria-label="Stance">
          {order.map((name) => (
            <button
              key={name}
              type="button"
              role="menuitemradio"
              aria-checked={name === stance}
              className="menu stance-item"
              onClick={() => {
                onStance(name)
                setOpen(false)
              }}
            >
              <span className={`square ${READING_KIND[name] === 'guarantee' ? 'square-proved' : 'square-projection'}`} aria-hidden="true" />
              <span className="stance-text">
                <span className="stance-title">
                  {name}
                  {READING_KIND[name] === 'projection' && <span className="stance-kind"> projection</span>}
                </span>
                <span className="stance-desc">{file.readings[name].label}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
