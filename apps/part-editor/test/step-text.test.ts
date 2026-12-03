/**
 * Step forms in the inspector: every event row carries the project's resources and message units
 * for the step argument controls, and a step text edit goes to `set-i18n-text` with a step target
 * that undo can replay. An unsaved layout has no catalog yet and a step text is a string or a
 * message reference, so it keeps the text in the editor's language as a plain string.
 */
import { describe, expect, it } from 'vitest'
import { computeSelection } from '../metadata/derives/selection.ts'
import { executeI18nTextCommit } from '../metadata/effects/apply-i18n-text.ts'
import type { IDraftState } from '../metadata/stores/draft.ts'
import type { IPage, IState } from '../metadata/types.ts'

/** Page whose `go` button handles `press` with `chain`. */
function pageWith(chain: unknown): IPage {
  return {
    id: 'orders',
    root: {
      id: 'root',
      part: 'shadcn:stack',
      children: [{ id: 'go', part: 'shadcn:button', on: { press: chain } }]
    }
  } as unknown as IPage
}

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

/** Edit command requests the fake dev server received. */
type IEditCall = { readonly command: string; readonly payload: Record<string, unknown> }

/** Effect context over `page` in editor locale `locale`, with a dev server that records edits. */
function fakeContext(page: IPage, calls: IEditCall[], locale: 'en' | 'zh' = 'en') {
  return {
    stores: {
      draft: new FakeStore({
        page,
        past: [],
        future: [],
        i18nPast: [],
        i18nFuture: [],
        selected: 'go'
      }),
      project: new FakeStore({ projectId: 'p', state: undefined }),
      ui: new FakeStore({ locale, writeStatus: { phase: 'idle' } })
    },
    resources: {
      'dev-server': {
        runEditCommand: async (req: IEditCall) => {
          calls.push(req)
          return { ok: true, messageKey: 'orders.go.on.press.title', previousValues: {} }
        },
        getState: async () => ({ units: [], pages: [page], storeShapes: {} }),
        getNodeCode: async () => ({ code: '' })
      }
    }
  }
}

describe('step text commit', () => {
  it('sends set-i18n-text with the step target and records it for undo', async () => {
    const calls: IEditCall[] = []
    const ctx = fakeContext(pageWith({ steps: [{ dialog: 'confirm' }] }), calls)
    await executeI18nTextCommit(ctx as never, {
      kind: 'step',
      name: 'title',
      event: 'press',
      path: ['steps', 0],
      zh: '确认',
      en: 'Confirm'
    })
    expect(calls).toEqual([
      {
        project: 'p',
        command: 'set-i18n-text',
        payload: {
          page: 'orders',
          nodeId: 'go',
          target: { kind: 'step', name: 'title', event: 'press', path: ['steps', 0] },
          values: { zh: '确认', en: 'Confirm' }
        }
      }
    ])
    /** Undo record of the edit. */
    const undo = (ctx.stores.draft.get() as unknown as IDraftState).i18nPast.at(-1)
    expect(undo?.target).toEqual({
      kind: 'step',
      name: 'title',
      event: 'press',
      path: ['steps', 0]
    })
  })

  it.each([
    ['zh', '确认'],
    ['en', 'Confirm']
  ] as const)(
    'writes the %s text as a plain string into the step of an unsaved layout',
    async (locale, text) => {
      const calls: IEditCall[] = []
      const layout = { ...pageWith({ steps: [{ dialog: 'confirm' }] }), id: 'layout:' }
      const ctx = fakeContext(layout as IPage, calls, locale)
      await executeI18nTextCommit(ctx as never, {
        kind: 'step',
        name: 'title',
        event: 'press',
        path: ['steps', 0],
        zh: '确认',
        en: 'Confirm'
      })
      expect(calls).toEqual([])
      /** Draft page after the edit. */
      const next = (ctx.stores.draft.get() as unknown as IDraftState).page
      expect(next?.root.children?.[0]?.on?.press).toEqual({
        steps: [{ dialog: 'confirm', title: text }]
      })
    }
  )
})

describe('event rows', () => {
  it('carry the resources and message units of the project', () => {
    /** Project with one unit of each kind a step form offers. */
    const state = {
      units: [
        { kind: 'effect', id: 'load', path: 'effects/load.ts', config: {} },
        { kind: 'store', id: 'filters', path: 'stores/filters.ts', config: {} },
        { kind: 'resource', id: 'api', path: 'resources/api.ts', config: {} },
        { kind: 'messages', id: 'orders', path: 'messages/orders.ts', config: {} },
        { kind: 'part', id: 'shadcn:button', path: 'x', config: { events: ['press'] } }
      ],
      storeShapes: {}
    } as unknown as IState
    const view = computeSelection({
      draft: { page: pageWith({ steps: [] }), selected: 'go' },
      project: { state },
      ui: { locale: 'en' }
    })
    const row = view.eventRows[0]
    expect(row?.resources?.map((u) => u.id)).toEqual(['api'])
    expect(row?.messageUnits?.map((u) => u.id)).toEqual(['orders'])
  })
})
