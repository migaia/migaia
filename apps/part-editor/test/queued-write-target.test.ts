/**
 * A step edit or a text commit waits in the draft write order while an earlier write is still on
 * its way to the server. The user may select another node meanwhile (a part dropped next, a click
 * in the outline). The queued edit must still land on the node it was made on: it used to read the
 * selection only when it ran, so a slow text write sent a heading text to its parent and a store
 * picked on one button's step to whatever node was selected by then.
 */
import { describe, expect, it } from 'vitest'
import { patchNode } from '../metadata/effects/patch-node.ts'
import { draftWriteOrder } from '../metadata/helpers/draft-write-order.ts'
import { initial as uiInitial } from '../metadata/stores/ui.ts'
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

/** Page with a stack holding a button whose press chain has one empty set step. */
const PAGE = {
  id: 'orders',
  root: {
    id: 'root',
    part: 'shadcn:stack',
    children: [
      { id: 'go', part: 'shadcn:button', on: { press: { steps: [{ set: { store: '' } }] } } }
    ]
  }
} as unknown as IPage

/** Project state with the button part and one store. */
const STATE = {
  pages: [PAGE],
  units: [
    { kind: 'part', id: 'shadcn:button', path: 'x', config: { kind: 'part', events: ['press'] } },
    { kind: 'store', id: 'filters', path: 'stores/filters.ts', config: { kind: 'store' } }
  ],
  storeShapes: { filters: ['status', 'page'] }
} as unknown as IState

/** Edit commands sent to the server, with their payloads. */
type ISentCommand = {
  readonly command: string
  readonly payload: Readonly<Record<string, unknown>>
}

/** Effect context with `go` selected on `PAGE`; records the commands and the pages written. */
function contextOf(detail: unknown, sent: ISentCommand[], written: IPage[]) {
  return {
    detail,
    stores: {
      draft: new FakeStore({
        page: PAGE,
        past: [],
        future: [],
        i18nPast: [],
        i18nFuture: [],
        selected: 'go'
      }),
      project: new FakeStore({ projectId: 'p', projects: [], state: STATE }),
      ui: new FakeStore({ ...uiInitial, writeStatus: { phase: 'idle' } })
    },
    resources: {
      'dev-server': {
        writePage: async (args: { readonly page: IPage }) => {
          written.push(args.page)
          return { ok: true }
        },
        getState: async () => STATE,
        getNodeCode: async () => ({ code: '' }),
        runEditCommand: async (args: ISentCommand) => {
          sent.push(args)
          return { ok: true }
        }
      }
    }
  }
}

/** Holds the draft write order until the returned release function runs. */
function holdWriteOrder(): () => void {
  /** Gate the queued task waits on. */
  const gate = Promise.withResolvers<void>()
  void draftWriteOrder.run(() => gate.promise)
  return () => gate.resolve()
}

describe('queued draft writes', () => {
  it('send a text to the node it was typed on, after the selection moved on', async () => {
    /** Commands sent. */
    const sent: ISentCommand[] = []
    /** Context of a label commit on `go`. */
    const ctx = contextOf(
      { op: 'i18n-text', kind: 'prop', name: 'label', zh: '下一页', en: 'Next' },
      sent,
      []
    )
    /** Releases the write held before the commit. */
    const release = holdWriteOrder()
    /** The commit, queued behind the held write. */
    const commit = patchNode(ctx as never)
    ctx.stores.draft.update((d) => ({ ...d, selected: 'root' }))
    release()
    await commit
    expect(sent.map((c) => c.payload.nodeId)).toEqual(['go'])
  })

  it('write a step edit on the node it was made on, after the selection moved on', async () => {
    /** Pages written. */
    const written: IPage[] = []
    /** Context of picking store `filters` on the set step of `go`. */
    const ctx = contextOf(
      {
        op: 'step-arg',
        event: 'press',
        path: ['steps', 0],
        name: 'set.store',
        kind: 'store',
        raw: 'filters'
      },
      [],
      written
    )
    /** Releases the write held before the edit. */
    const release = holdWriteOrder()
    /** The edit, queued behind the held write. */
    const edit = patchNode(ctx as never)
    ctx.stores.draft.update((d) => ({ ...d, selected: 'root' }))
    release()
    await edit
    /** Page the edit left in the draft. */
    const page = ctx.stores.draft.get().page
    expect(page.root.on).toBeUndefined()
    expect(page.root.children?.[0]?.on?.press).toEqual({
      steps: [{ set: { store: 'filters' } }]
    })
    expect(written).toHaveLength(1)
  })
})
