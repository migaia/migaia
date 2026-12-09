/**
 * The hosted editor shows who changed the project and takes back an agent change. The change list
 * is read again only when the catalog revision moved; local dev (no revision) is not asked. Undo
 * shows a refusal instead of a silent success and reads the list again after it lands. The graph
 * view lists each change with its author and offers undo only where it still applies.
 */
import { describe, expect, it } from 'vitest'
import { computeAgentMapView } from '../metadata/derives/agent-map-view.ts'
import { pullChanges } from '../metadata/effects/pull-changes.ts'
import { undoChange } from '../metadata/effects/undo-change.ts'

/** Minimal store holding `value`. */
class Box<T> {
  /** Current value. */
  value: T
  /** Creates a store holding `value`. */
  constructor(value: T) {
    this.value = value
  }
  /** Current value. */
  get(): T {
    return this.value
  }
  /** Replaces the value with `fn(value)`. */
  update(fn: (value: T) => T): void {
    this.value = fn(this.value)
  }
}

/** UI store fields the effects touch. */
type IUi = {
  changes: readonly unknown[]
  changesRev?: number
  writeStatus: { readonly phase: string; readonly error?: string }
}

/** One listed change as the catalog answers it. */
const AGENT_CHANGE = {
  rev: 2,
  authorKind: 'agent',
  actor: 'principal:bot',
  at: '2026-12-08T00:00:00.000Z',
  changed: ['pages/home.json'],
  deleted: [],
  undoable: true
}

describe('change list', () => {
  it('reads the list only when the revision moved', async () => {
    /** Times the list was read. */
    let reads = 0
    /** UI store. */
    const ui = new Box<IUi>({ changes: [], writeStatus: { phase: 'idle' } })
    /** Project store at revision 2. */
    const project = new Box({ projectId: 'acme/shop', state: { rev: 2 } as { rev?: number } })
    /** Effect context. */
    const ctx = {
      stores: { project, ui },
      resources: {
        'dev-server': { listChanges: async () => (reads++, { items: [AGENT_CHANGE] }) }
      }
    } as never
    await pullChanges(ctx)
    await pullChanges(ctx)
    expect(reads).toBe(1)
    expect(ui.value.changes).toEqual([AGENT_CHANGE])
    project.value = { ...project.value, state: { rev: 3 } }
    await pullChanges(ctx)
    expect(reads).toBe(2)
    project.value = { ...project.value, state: {} }
    await pullChanges(ctx)
    expect(reads).toBe(2)
  })

  it('shows a refused undo and reads the list again after one lands', async () => {
    /** Revisions sent. */
    const sent: unknown[] = []
    /** Answer the server gives next. */
    let answer: { ok: boolean; error?: string } = { ok: false, error: 'Changed again since' }
    /** UI store that already read the list at revision 2. */
    const ui = new Box<IUi>({
      changes: [AGENT_CHANGE],
      changesRev: 2,
      writeStatus: { phase: 'idle' }
    })
    /** Effect context. */
    const ctx = {
      detail: { rev: 2 },
      stores: { project: new Box({ projectId: 'acme/shop', state: { rev: 2 } }), ui },
      resources: {
        'dev-server': { undoChange: async (args: unknown) => (sent.push(args), answer) }
      }
    } as never
    await undoChange(ctx)
    expect(sent).toEqual([{ project: 'acme/shop', rev: 2 }])
    expect(ui.value.writeStatus).toEqual({ phase: 'error', error: 'Changed again since' })
    expect(ui.value.changesRev).toBe(2)
    answer = { ok: true }
    await undoChange(ctx)
    expect(ui.value.changesRev).toBeUndefined()
    expect((ui.value as { toast?: { tone: string } }).toast?.tone).toBe('ok')
  })

  it('lists each change with its author and offers undo where it applies', () => {
    /** View over one agent change and one person change that can no longer be undone. */
    const view = computeAgentMapView({
      ui: {
        agentFocus: [],
        agentActivity: [],
        changes: [
          AGENT_CHANGE,
          { ...AGENT_CHANGE, rev: 1, authorKind: 'human', actor: 'user:ann', undoable: false }
        ]
      }
    })
    expect(view.hasChanges).toBe(true)
    expect(view.changeRows).toEqual([
      {
        key: '2',
        rev: 2,
        agent: true,
        title: 'r2 principal:bot',
        files: 'pages/home.json',
        undoable: true
      },
      {
        key: '1',
        rev: 1,
        agent: false,
        title: 'r1 user:ann',
        files: 'pages/home.json',
        undoable: false
      }
    ])
  })
})
