import type { DomainErrorShape, DomainIssue, SourcePos } from '../../types'

/** Every problem found in a domain file or a position, reported together. */
export class DomainError extends Error implements DomainErrorShape {
  override readonly name = 'DomainError' as const
  constructor(readonly issues: readonly DomainIssue[]) {
    super(issues.map((i) => `line ${i.pos.line}: ${i.path === '' ? '' : i.path + ': '}${i.message}`).join('\n'))
  }
}

export class Issues {
  readonly list: DomainIssue[] = []
  constructor(private readonly positions: ReadonlyMap<string, SourcePos> = new Map()) {}

  /** Position of path, or of its nearest parent that has one. */
  pos(path: string): SourcePos {
    let p = path
    for (;;) {
      const found = this.positions.get(p)
      if (found !== undefined) return found
      if (p === '') return { line: 1, column: 1 }
      const cut = Math.max(p.lastIndexOf('.'), p.lastIndexOf('['))
      p = cut <= 0 ? '' : p.slice(0, cut)
    }
  }

  add(path: string, message: string, pos?: SourcePos): void {
    this.list.push({ path, pos: pos ?? this.pos(path), message })
  }

  throwIfAny(): void {
    if (this.list.length > 0) throw new DomainError(this.list)
  }
}
