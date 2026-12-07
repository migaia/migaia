/**
 * The hosted editor follows its agent and hands it a target. On each remote check it reads the
 * agent's calls after its cursor and shows them on the graph (trail, pulse on edited addresses,
 * recent activity), advancing the cursor; local dev (no catalog revision) is not asked. Pointing
 * the agent at an address that the server refuses shows the refusal instead of a silent success.
 * The page and nodes the person has open reach the agent once per change.
 */
import { describe, expect, it } from 'vitest'
import { graphClearFocus } from '../metadata/effects/graph-clear-focus.ts'
import { graphPointAgent } from '../metadata/effects/graph-point-agent.ts'
import { pullAgentActivity } from '../metadata/effects/pull-agent-activity.ts'
import { reportViewing } from '../metadata/effects/report-viewing.ts'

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
  agentCursor?: number
  viewingSent?: string
  agentTrail: readonly string[]
  agentPulse: readonly string[]
  agentFocus: readonly string[]
  agentActivity: readonly { readonly tool: string }[]
  writeStatus: { readonly phase: string; readonly error?: string }
}

/** Fresh UI store. */
function ui(): Box<IUi> {
  return new Box<IUi>({
    agentTrail: [],
    agentPulse: [],
    agentFocus: [],
    agentActivity: [],
    writeStatus: { phase: 'idle' }
  })
}

describe('agent activity pull', () => {
  it('shows calls after the cursor and advances it', async () => {
    /** Cursors asked. */
    const asked: number[] = []
    /** UI store. */
    const store = ui()
    store.value.agentCursor = 1
    /** Dev-server stub. */
    const devServer = {
      agentActivity: async (args: { readonly after: number }) => (
        asked.push(args.after),
        {
          cursor: 3,
          items: [
            { seq: 2, type: 'read', tool: 'graph_node', addresses: ['node:home/a'], ts: 1 },
            {
              seq: 3,
              type: 'edit',
              tool: 'edit_node',
              addresses: ['node:home/b'],
              edited: ['node:home/b'],
              ts: 2
            }
          ]
        }
      )
    }
    /** Effect context. */
    const ctx = {
      stores: { project: new Box({ projectId: 'acme/shop', state: { rev: 4 } }), ui: store },
      resources: { 'dev-server': devServer }
    } as never
    await pullAgentActivity(ctx)
    expect(store.value.agentCursor).toBe(3)
    expect(store.value.agentPulse).toEqual(['node:home/b'])
    expect(store.value.agentTrail).toEqual(['node:home/b'])
    expect(store.value.agentActivity.map((item) => item.tool)).toEqual(['edit_node', 'graph_node'])
    await pullAgentActivity(ctx)
    expect(asked).toEqual([1, 3])
  })

  it('lists earlier calls on first read without pulsing them as new', async () => {
    /** UI store that has not read the feed yet. */
    const store = ui()
    await pullAgentActivity({
      stores: { project: new Box({ projectId: 'acme/shop', state: { rev: 4 } }), ui: store },
      resources: {
        'dev-server': {
          agentActivity: async () => ({
            cursor: 1,
            items: [{ seq: 1, type: 'edit', tool: 'edit_node', addresses: ['node:home/b'], ts: 1 }]
          })
        }
      }
    } as never)
    expect(store.value.agentCursor).toBe(1)
    expect(store.value.agentActivity.map((item) => item.tool)).toEqual(['edit_node'])
    expect(store.value.agentPulse).toEqual([])
  })

  it('does not ask in local dev', async () => {
    /** Cursors asked. */
    const asked: number[] = []
    await pullAgentActivity({
      stores: { project: new Box({ projectId: 'acme/shop', state: {} }), ui: ui() },
      resources: { 'dev-server': { agentActivity: async () => (asked.push(0), {}) } }
    } as never)
    expect(asked).toEqual([])
  })
})

describe('point agent here', () => {
  it('shows a refusal instead of a silent success', async () => {
    /** UI store. */
    const store = ui()
    await graphPointAgent({
      detail: { address: 'node:home/a' },
      stores: { project: new Box({ projectId: 'acme/shop', state: { rev: 1 } }), ui: store },
      resources: {
        'dev-server': { pointAgent: async () => ({ ok: false, error: 'forbidden' }) }
      }
    } as never)
    expect(store.value.writeStatus).toEqual({ phase: 'error', error: 'forbidden' })
  })

  it('marks the focus once the server keeps it', async () => {
    /** Addresses sent. */
    const sent: unknown[] = []
    /** UI store. */
    const store = ui()
    await graphPointAgent({
      detail: { address: 'node:home/a' },
      stores: { project: new Box({ projectId: 'acme/shop', state: { rev: 1 } }), ui: store },
      resources: {
        'dev-server': { pointAgent: async (args: unknown) => (sent.push(args), { ok: true }) }
      }
    } as never)
    expect(sent).toEqual([{ project: 'acme/shop', address: 'node:home/a' }])
    expect(store.value.agentFocus).toEqual(['node:home/a'])
  })

  it('shows a refused clear instead of a silent success', async () => {
    /** Addresses sent. */
    const sent: unknown[] = []
    /** UI store with a focus. */
    const store = ui()
    store.value.agentFocus = ['node:home/a']
    await graphClearFocus({
      stores: { project: new Box({ projectId: 'acme/shop', state: { rev: 1 } }), ui: store },
      resources: {
        'dev-server': {
          pointAgent: async (args: unknown) => (sent.push(args), { ok: false, error: 'forbidden' })
        }
      }
    } as never)
    expect(sent).toEqual([{ project: 'acme/shop', address: '' }])
    expect(store.value.writeStatus).toEqual({ phase: 'error', error: 'forbidden' })
    expect(store.value.agentFocus).toEqual(['node:home/a'])
  })
})

describe('what the person views', () => {
  it('tells the agent the open page and selection once per change', async () => {
    /** Views sent. */
    const sent: unknown[] = []
    /** Answer the server gives next. */
    let ok = true
    /** UI store. */
    const store = ui()
    /** Draft store. */
    const draft = new Box({
      page: { id: 'home' },
      selected: 'hero' as string | undefined,
      multiSelectMode: false,
      selectedIds: [] as readonly string[]
    })
    /** Effect context. */
    const ctx = {
      stores: { project: new Box({ projectId: 'acme/shop', state: {} }), ui: store, draft },
      resources: {
        'dev-server': { reportViewing: async (args: unknown) => (sent.push(args), { ok }) }
      }
    } as never
    await reportViewing(ctx)
    await reportViewing(ctx)
    expect(sent).toEqual([{ project: 'acme/shop', pageId: 'home', selected: ['node:home/hero'] }])

    // A refused report is sent again on the next check.
    draft.value = { ...draft.value, multiSelectMode: true, selectedIds: ['a', 'b'] }
    ok = false
    await reportViewing(ctx)
    ok = true
    await reportViewing(ctx)
    expect(sent.slice(1)).toEqual([
      { project: 'acme/shop', pageId: 'home', selected: ['node:home/a', 'node:home/b'] },
      { project: 'acme/shop', pageId: 'home', selected: ['node:home/a', 'node:home/b'] }
    ])
  })
})
