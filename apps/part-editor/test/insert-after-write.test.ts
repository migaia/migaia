/**
 * A part dropped while an earlier edit's page write is still waiting (debounced or in flight) must
 * not overtake it. The drop is a server edit that reads the page back into the draft, so running it
 * first wrote the node into the old file and then replaced the draft with a page missing the
 * earlier edit (a step value typed just before the drop was lost). The drop now saves the pending
 * draft first, then adds the node.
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

/** Draft page holding an edit not yet on disk: a set step with value 0. */
const PAGE = {
  id: 'orders',
  root: {
    id: 'layout',
    part: 'shadcn:stack',
    children: [
      {
        id: 'filter',
        part: 'shadcn:button',
        on: { press: { steps: [{ set: { store: 'pager', select: 'page' }, value: 0 }] } }
      }
    ]
  }
} as unknown as IPage

/** Project state with the stack and button parts. */
const STATE = {
  graph: { nodes: [], edges: [] },
  pages: [PAGE],
  units: [
    { kind: 'part', id: 'shadcn:stack', config: { props: {}, container: true } },
    { kind: 'part', id: 'shadcn:button', config: { props: { label: 'string' } } }
  ],
  storeShapes: {}
} as unknown as IState

/** Runs a drop into the root while a page write is `pending`; returns the server calls in order. */
async function dropWhile(pending: boolean): Promise<string[]> {
  /** Server calls in the order they were made. */
  const calls: string[] = []
  const ctx = {
    detail: { partId: 'shadcn:button', parentId: 'layout' },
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
        isWriting: async () => pending,
        writePage: async (args: { readonly page: IPage; readonly immediate: boolean }) => {
          calls.push(`writePage:${args.page === PAGE}:${args.immediate}`)
          return { ok: true }
        },
        runEditCommand: async (args: { readonly command: string }) => {
          calls.push(args.command)
          return { ok: true }
        },
        getState: async () => STATE,
        getNodeCode: async () => ({ code: '' })
      }
    }
  }
  await insertNode(ctx as never)
  return calls
}

describe('drop during a pending page write', () => {
  it('saves the pending draft page before adding the node', async () => {
    expect(await dropWhile(true)).toEqual(['writePage:true:true', 'add-node'])
  })

  it('adds the node directly when no page write is pending', async () => {
    expect(await dropWhile(false)).toEqual(['add-node'])
  })
})
