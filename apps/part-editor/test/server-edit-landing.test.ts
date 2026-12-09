/**
 * Effects that change a page through a server edit command (columns from a source, page settings, a
 * fragment parameter, an interaction state, a layer) used to send the command while an earlier page
 * write was still waiting, so that write landed after the command and dropped its change; and the
 * effects that read the page back replaced the draft with it, so an edit the user made while the
 * command ran was lost. A pending write is now saved first, and the page read back keeps the nodes
 * edited meanwhile and writes them again.
 */
import { describe, expect, it } from 'vitest'
import { applyState } from '../metadata/effects/apply-state.ts'
import { dataGenerate } from '../metadata/effects/data-generate.ts'
import { landedPage } from '../metadata/helpers/landed-page.ts'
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

/** Page with a stack holding a table and a button. */
const BASE = {
  id: 'orders',
  title: 'Orders',
  root: {
    id: 'root',
    part: 'shadcn:stack',
    children: [
      { id: 'table', part: 'shadcn:table', props: { rows: [] } },
      { id: 'go', part: 'shadcn:button', props: { label: 'Go' } }
    ]
  }
} as unknown as IPage

/** `BASE` after the server wrote columns on the table. */
const STORED = {
  ...BASE,
  root: {
    ...BASE.root,
    children: [
      { id: 'table', part: 'shadcn:table', props: { rows: [], columns: [{ field: 'id' }] } },
      { id: 'go', part: 'shadcn:button', props: { label: 'Go' } }
    ]
  }
} as unknown as IPage

/** `BASE` after the user relabelled the button. */
const EDITED = {
  ...BASE,
  root: {
    ...BASE.root,
    children: [
      { id: 'table', part: 'shadcn:table', props: { rows: [] } },
      { id: 'go', part: 'shadcn:button', props: { label: 'Next' } }
    ]
  }
} as unknown as IPage

/** Props of node `id` on `page`. */
function propsOf(page: IPage | undefined, id: string): unknown {
  return page?.root.children?.find((n) => n.id === id)?.props
}

describe('page read back after a server edit', () => {
  it('is the stored page when the draft did not change meanwhile', () => {
    expect(landedPage(BASE, BASE, STORED)).toBe(STORED)
  })

  it('keeps a node the user edited meanwhile and takes the rest from the stored page', () => {
    /** Page shown after the read-back. */
    const landed = landedPage(BASE, EDITED, STORED)
    expect(propsOf(landed, 'go')).toEqual({ label: 'Next' })
    expect(propsOf(landed, 'table')).toEqual({ rows: [], columns: [{ field: 'id' }] })
  })

  it('keeps page fields the user changed meanwhile', () => {
    /** Draft whose on-mount effect changed. */
    const remounted: IPage = { ...BASE, onMount: 'load-orders' }
    expect(landedPage(BASE, remounted, STORED).onMount).toBe('load-orders')
  })

  it('leaves a draft showing another page as it is', () => {
    /** Draft of another page. */
    const other = { ...BASE, id: 'other' } as unknown as IPage
    expect(landedPage(BASE, other, STORED)).toBe(other)
  })
})

/** Server calls in order, and the context of an effect on `table` of `BASE`. */
function contextOf(detail: unknown, pending: boolean, calls: string[], written: IPage[]) {
  /** Draft store, also edited by the test while the command runs. */
  const draft = new FakeStore({
    page: BASE,
    past: [],
    future: [],
    i18nPast: [],
    i18nFuture: [],
    selected: 'table'
  })
  return {
    detail,
    stores: {
      draft,
      project: new FakeStore({ projectId: 'p', projects: [], state: { pages: [BASE] } }),
      ui: new FakeStore({ ...uiInitial, writeStatus: { phase: 'idle' } })
    },
    resources: {
      'dev-server': {
        isWriting: async () => pending,
        writePage: async (args: { readonly page: IPage }) => {
          calls.push('writePage')
          written.push(args.page)
          return { ok: true }
        },
        runEditCommand: async (args: { readonly command: string }) => {
          calls.push(args.command)
          // The user relabels the button while the command runs.
          draft.update((d) => ({ ...d, page: EDITED }))
          return { ok: true }
        },
        getState: async () => ({ pages: [STORED], units: [] }) as unknown as IState,
        getNodeCode: async () => ({ code: '' })
      }
    }
  }
}

describe('server edit effects', () => {
  it('save a waiting page write before the columns command, and keep an edit made meanwhile', async () => {
    /** Server calls in order. */
    const calls: string[] = []
    /** Pages written. */
    const written: IPage[] = []
    /** Context of "columns from source" on the table. */
    const ctx = contextOf({ op: 'columns' }, true, calls, written)
    await dataGenerate(ctx as never)
    expect(calls).toEqual(['writePage', 'columns-from-source', 'writePage'])
    /** Page the draft shows after the command. */
    const page = ctx.stores.draft.get().page
    expect(propsOf(page, 'go')).toEqual({ label: 'Next' })
    expect(propsOf(page, 'table')).toEqual({ rows: [], columns: [{ field: 'id' }] })
    expect(propsOf(written.at(-1), 'go')).toEqual({ label: 'Next' })
  })

  it('save a waiting page write before an interaction state command', async () => {
    /** Server calls in order. */
    const calls: string[] = []
    /** Context of a hover opacity on the table. */
    const ctx = contextOf({ state: 'hover', tokens: { opacity: '0.8' } }, true, calls, [])
    await applyState(ctx as never)
    expect(calls[0]).toBe('writePage')
    expect(calls[1]).toBe('set-layer')
  })
})
