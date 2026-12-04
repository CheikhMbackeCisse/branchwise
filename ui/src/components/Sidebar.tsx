import type { LoadedDomain } from '../../../engine/types'
import type { Sample } from '../samples'
import type { Thread } from '../state/types'
import { Doc, Folder, Logo, PanelIcon, Plus } from './Icons'

interface Props {
  readonly samples: readonly Sample[]
  readonly threads: readonly Thread[]
  readonly activeId: number | null
  readonly domains: readonly LoadedDomain[]
  readonly onNew: () => void
  readonly onSample: (s: Sample) => void
  readonly onThread: (id: number) => void
  readonly onHide: () => void
  readonly onOpenDomain: (id: string) => void
}

export function Sidebar(p: Props) {
  return (
    <aside className="sidebar" aria-label="Conversations">
      <div className="head">
        <div className="brand">
          <Logo />
          <span>Boundwise</span>
        </div>
        <button type="button" className="ico" aria-label="Hide sidebar" onClick={p.onHide}>
          <PanelIcon edge="left" />
        </button>
      </div>

      <button type="button" className="btn" style={{ width: '100%', justifyContent: 'flex-start', fontWeight: 600, marginBottom: 2 }} onClick={p.onNew}>
        <Plus />New question
      </button>

      <div className="scroll" style={{ overflow: 'auto', flex: 1, marginTop: 2 }}>
        <div className="sec" style={{ marginTop: 10 }}>Examples</div>
        {p.samples.map((s) => (
          <button key={s.id} type="button" className="side" title={s.question} onClick={() => p.onSample(s)}>
            <Doc /><span>{s.title}</span>
          </button>
        ))}

        {p.threads.length > 0 && (
          <>
            <div className="sec">This session</div>
            {p.threads.map((t) => (
              <button key={t.id} type="button" className={`side${t.id === p.activeId ? ' current' : ''}`} onClick={() => p.onThread(t.id)}>
                <span>{t.title}</span>
              </button>
            ))}
          </>
        )}

        <div className="sec">Domain files</div>
        {p.domains.map((d) => (
          <button key={d.file.id} type="button" className="side" onClick={() => p.onOpenDomain(d.file.id)}>
            <Folder /><span>{d.file.title}</span>
            <span className="mono" style={{ marginLeft: 'auto', fontSize: 12.5, color: '#8A948F' }}>v{d.file.version}</span>
          </button>
        ))}
      </div>

      <div className="foot">Solved in this browser. A position is never sent to a server to be solved.</div>
    </aside>
  )
}
