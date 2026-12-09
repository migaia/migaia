/**
 * Dropping a part on an outline slot row inserts it into that named slot of the owner node: the
 * `add-node` command carries `slot` and the owner as parent, with no sibling index.
 */
import { describe, expect, it } from 'vitest'
import { insertNode } from '../metadata/effects/insert-node.ts'
import type { IPage, IState } from '../metadata/types.ts'

/** In-memory store with the `get`/`update` shape effects use. */
class FakeStore<T> {
  /** Current value. */
  #value: T
  /** Creates the store with `value`. */
  constructor(value: T) {
    this.#value = value
  }
  /** Current value. */
  get(): T {
    return this.#value
  }
  /** Replaces the value with `fn(value)`. */
  update(fn: (value: T) => T): void {
    this.#value = fn(this.#value)
  }
}

/** Page holding an empty dialog. */
const PAGE = {
  id: 'orders',
  root: {
    id: 'layout',
    part: 'shadcn:stack',
    children: [{ id: 'confirm', part: 'shadcn:dialog', children: [] }]
  }
} as unknown as IPage

/** Project state with the dialog and button parts. */
const STATE = {
  graph: { nodes: [], edges: [] },
  pages: [PAGE],
  units: [
    {
      kind: 'part',
      id: 'shadcn:dialog',
      config: { props: { open: 'boolean' }, slots: ['trigger'], container: true }
    },
    { kind: 'part', id: 'shadcn:button', config: { props: { label: 'string' } } }
  ],
  storeShapes: {}
} as unknown as IState

describe('insert into a slot', () => {
  it('sends add-node with the slot and the owner as parent', async () => {
    /** Commands the fake dev server received. */
    const commands: Record<string, unknown>[] = []
    const ctx = {
      detail: { partId: 'shadcn:button', parentId: 'confirm', slot: 'trigger' },
      stores: {
        draft: new FakeStore({
          page: PAGE,
          selected: undefined,
          selectedIds: [],
          past: [],
          future: [],
          i18nPast: [],
          i18nFuture: []
        }),
        project: new FakeStore({ projectId: 'p', state: STATE }),
        ui: new FakeStore({ locale: 'zh', writeStatus: { phase: 'idle' } })
      },
      resources: {
        'dev-server': {
          isWriting: async () => false,
          runEditCommand: async (args: Record<string, unknown>) => {
            commands.push(args)
            return { ok: true }
          },
          getState: async () => STATE,
          getNodeCode: async () => ({ code: '' }),
          writePage: async () => ({ ok: true })
        }
      }
    }
    await insertNode(ctx as never)
    expect(commands).toHaveLength(1)
    /** Payload of the add-node command. */
    const payload = commands[0]?.payload as Record<string, unknown>
    expect(commands[0]?.command).toBe('add-node')
    expect(payload.parentId).toBe('confirm')
    expect(payload.slot).toBe('trigger')
    expect(payload.index).toBeUndefined()
    expect((payload.node as { part?: string }).part).toBe('shadcn:button')
  })
})
