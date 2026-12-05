/**
 * Step texts in the inspector: a step text edit goes to `set-i18n-text` with a step target that
 * undo can replay. An unsaved layout has no catalog yet and a step text is a string or a message
 * reference, so it keeps the text in the editor's language as a plain string. A step moved while a
 * step text is still being written waits for it and moves the step on the page the server returned,
 * so the text is kept and lands on the step it was typed into. An edit made on the node while a
 * text is written stays on the page the text commit reads back, and that page is written again.
 */
import { describe, expect, it } from 'vitest'
import { executeI18nTextCommit } from '../metadata/effects/apply-i18n-text.ts'
import { patchNode } from '../metadata/effects/patch-node.ts'
import type { IDraftState } from '../metadata/stores/draft.ts'
import type { IPage } from '../metadata/types.ts'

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

/** Edit command result the fake server holds back until the test releases it. */
class PendingEdit {
  /** Result the edit resolves with. */
  readonly #result: unknown
  /** Resolver of `promise`, set by its executor. */
  #resolve: (result: unknown) => void = () => undefined
  /** True once released: the server then holds the edited page. */
  released = false
  /** Edit command response the effect awaits. */
  readonly promise: Promise<unknown>

  /** Creates the pending edit answering `result`. */
  constructor(result: unknown) {
    this.#result = result
    this.promise = new Promise((resolve) => {
      this.#resolve = resolve
    })
  }

  /** Finishes the edit on the server and answers the waiting effect. */
  release(): void {
    this.released = true
    this.#resolve(this.#result)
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

describe('step move after a step text', () => {
  it('waits for the text commit and moves the step on the page the server returned', async () => {
    /** Step text as the server stores it once the edit has run. */
    const title = { $t: 'orders.go.on.press.title' }
    /** Set step that stays in the chain. */
    const set = { set: { store: 'filters', select: 'status' }, value: 'paid' }
    const before = pageWith({ steps: [set, { dialog: 'confirm' }] })
    const after = pageWith({ steps: [set, { dialog: 'confirm', title }] })
    /** Text edit the fake server holds until released. */
    const edit = new PendingEdit({ ok: true, messageKey: title.$t, previousValues: {} })
    /** Pages the fake dev server was asked to write. */
    const written: IPage[] = []
    const ctx = fakeContext(before, [])
    Object.assign(ctx.resources['dev-server'], {
      runEditCommand: () => edit.promise,
      getState: async () => ({
        units: [],
        pages: [edit.released ? after : before],
        storeShapes: {}
      }),
      writePage: async (args: { readonly page: IPage }) => {
        written.push(args.page)
        return { ok: true }
      }
    })
    /** Text commit still waiting for the server. */
    const text = executeI18nTextCommit(ctx as never, {
      kind: 'step',
      name: 'title',
      event: 'press',
      path: ['steps', 1],
      zh: '确认筛选',
      en: 'Confirm filter'
    })
    /** Move dropped while the text commit is pending. */
    const move = patchNode({
      ...ctx,
      detail: {
        op: 'event-step-move',
        event: 'press',
        path: ['steps'],
        from: 1,
        to: 0,
        immediate: true
      }
    } as never)
    await Promise.resolve()
    expect(written).toEqual([])
    edit.release()
    await Promise.all([text, move])
    expect(written.map((page) => page.root.children?.[0]?.on?.press)).toEqual([
      { steps: [{ dialog: 'confirm', title }, set] }
    ])
  })
})

describe('node edit while a text commit is pending', () => {
  it('keeps the edit made meanwhile and writes the page that holds both', async () => {
    /** Button label as the server stores it once the text edit has run. */
    const label = { $t: 'orders.go.label' }
    /** Binding of `disabled` made while the text is written. */
    const binding = { derive: 'paged-orders', select: 'isFirst' }
    /** Page with the button before and after the server stored the text. */
    const [before, after] = [{ label: 'Button' }, { label }].map(
      (props) =>
        ({
          id: 'orders',
          root: {
            id: 'root',
            part: 'shadcn:stack',
            children: [{ id: 'go', part: 'shadcn:button', props }]
          }
        }) as unknown as IPage
    )
    /** Text edit the fake server holds until released. */
    const edit = new PendingEdit({ ok: true, messageKey: label.$t, previousValues: {} })
    /** Pages the fake dev server was asked to write. */
    const written: IPage[] = []
    const ctx = fakeContext(before!, [])
    Object.assign(ctx.resources['dev-server'], {
      runEditCommand: () => edit.promise,
      getState: async () => ({
        units: [],
        pages: [edit.released ? after : before],
        storeShapes: {}
      }),
      writePage: async (args: { readonly page: IPage }) => {
        written.push(args.page)
        return { ok: true }
      }
    })
    /** Text commit still waiting for the server. */
    const text = executeI18nTextCommit(ctx as never, {
      kind: 'prop',
      name: 'label',
      zh: '上一页',
      en: 'Previous'
    })
    await patchNode({
      ...ctx,
      detail: { op: 'bind', name: 'disabled', binding, immediate: true }
    } as never)
    edit.release()
    await text
    /** Button as the edits leave it. */
    const button = {
      id: 'go',
      part: 'shadcn:button',
      props: { label },
      bind: { disabled: binding }
    }
    expect((ctx.stores.draft.get() as unknown as IDraftState).page?.root.children?.[0]).toEqual(
      button
    )
    expect(written.at(-1)?.root.children?.[0]).toEqual(button)
  })
})

describe('step texts queued behind a pending commit', () => {
  it('sends only the newest text of a step field that was committed twice meanwhile', async () => {
    /** Edit requests in the order the fake server received them. */
    const calls: IEditCall[] = []
    const ctx = fakeContext(pageWith({ steps: [{ dialog: 'confirm' }] }), calls)
    /** First edit, held by the server until released. */
    const held = new PendingEdit({
      ok: true,
      messageKey: 'orders.go.on.press.message',
      previousValues: {}
    })
    Object.assign(ctx.resources['dev-server'], {
      runEditCommand: (req: IEditCall) => {
        calls.push(req)
        return calls.length === 1
          ? held.promise
          : { ok: true, messageKey: 'orders.go.on.press.title', previousValues: {} }
      }
    })
    /** Target of the step title field. */
    const title = { kind: 'step', name: 'title', event: 'press', path: ['steps', 0] } as const
    /** Message commit the server is still running. */
    const message = executeI18nTextCommit(ctx as never, {
      kind: 'step',
      name: 'message',
      event: 'press',
      path: ['steps', 0],
      zh: '只看已支付订单？',
      en: ''
    })
    /** Title commit made when the zh field lost focus. */
    const first = executeI18nTextCommit(ctx as never, { ...title, zh: '确认筛选', en: '' })
    /** Title commit made when the en field lost focus; it carries both texts. */
    const second = executeI18nTextCommit(ctx as never, {
      ...title,
      zh: '确认筛选',
      en: 'Confirm filter'
    })
    held.release()
    await Promise.all([message, first, second])
    expect(calls.map((call) => call.payload.values)).toEqual([
      { zh: '只看已支付订单？', en: '' },
      { zh: '确认筛选', en: 'Confirm filter' }
    ])
  })

  it('keeps a text committed before a step move when the same field is committed after it', async () => {
    /** Edit requests in the order the fake server received them. */
    const calls: IEditCall[] = []
    /** Two dialog steps; the move swaps them. */
    const page = pageWith({ steps: [{ dialog: 'confirm' }, { dialog: 'confirm' }] })
    const ctx = fakeContext(page, calls)
    /** First edit, held by the server until released. */
    const held = new PendingEdit({
      ok: true,
      messageKey: 'orders.go.on.press.message',
      previousValues: {}
    })
    Object.assign(ctx.resources['dev-server'], {
      runEditCommand: (req: IEditCall) => {
        calls.push(req)
        return calls.length === 1
          ? held.promise
          : { ok: true, messageKey: 'orders.go.on.press.title', previousValues: {} }
      },
      writePage: async () => ({ ok: true })
    })
    /** Title field of the second step, before and after the move. */
    const title = { kind: 'step', name: 'title', event: 'press', path: ['steps', 1] } as const
    /** Commit the server is still running. */
    const message = executeI18nTextCommit(ctx as never, {
      ...title,
      name: 'message',
      zh: '甲',
      en: 'A'
    })
    /** Title typed into the second step before the move. */
    const before = executeI18nTextCommit(ctx as never, { ...title, zh: '第二', en: 'Second' })
    /** Move of the second step to the front. */
    const move = patchNode({
      ...ctx,
      detail: {
        op: 'event-step-move',
        event: 'press',
        path: ['steps'],
        from: 1,
        to: 0,
        immediate: true
      }
    } as never)
    /** Title typed into the step that is second after the move. */
    const after = executeI18nTextCommit(ctx as never, { ...title, zh: '第一', en: 'First' })
    held.release()
    await Promise.all([message, before, move, after])
    expect(calls.map((call) => call.payload.values)).toEqual([
      { zh: '甲', en: 'A' },
      { zh: '第二', en: 'Second' },
      { zh: '第一', en: 'First' }
    ])
  })
})
