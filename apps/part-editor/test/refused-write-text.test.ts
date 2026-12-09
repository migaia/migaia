/**
 * A write the host refuses shows, in the editor's language, what failed, followed by the host's own
 * reason. The reason is the host's text (English, naming exact fields and ids); before this, a zh
 * editor showed only that English text.
 */
import { describe, expect, it } from 'vitest'
import { createUnit } from '../metadata/effects/create-unit.ts'
import { saveResourceRequest } from '../metadata/effects/save-resource-request.ts'
import { saveUnitConfig } from '../metadata/effects/save-unit-config.ts'
import { switchHttp } from '../metadata/effects/switch-http.ts'
import { switchRouter } from '../metadata/effects/switch-router.ts'
import { studioMessages } from '../metadata/messages/studio.ts'

/** Reason the fake host gives for every refused write. */
const REASON = 'edit command "set-resource-request": operation "list" was written by hand'

/** Small store: `get` and `update` over one value. */
class FakeStore<T> {
  /** Current value. */
  #value: T
  /** Store holding `value`. */
  constructor(value: T) {
    this.#value = value
  }
  /** Current value. */
  get(): T {
    return this.#value
  }
  /** Replaces the value with `next(value)`. */
  update(next: (value: T) => T): void {
    this.#value = next(this.#value)
  }
}

/** Effect context of a zh editor whose host refuses every edit command with `REASON`. */
function refusingContext(detail: unknown) {
  return {
    detail,
    stores: {
      project: new FakeStore<Record<string, unknown>>({
        projectId: 'storefront/shop-spa',
        state: { http: 'fetch', resources: [], pages: [] },
        storeMsg: ''
      }),
      ui: new FakeStore<Record<string, unknown>>({
        locale: 'zh',
        requestResource: 'orders-api',
        requestOp: 'list',
        requestMethod: 'GET',
        requestPath: '/api/orders',
        requestParams: '',
        requestRead: false,
        requestError: '',
        unitDraftKind: 'store',
        unitDraftId: 'orders-state',
        unitDraftSource: '',
        unitDraftError: '',
        writeStatus: { phase: 'idle' }
      })
    },
    resources: {
      'dev-server': {
        runEditCommand: async () => ({ ok: false, error: REASON }),
        createUnit: async () => ({ ok: false, error: REASON }),
        getState: async () => ({})
      }
    }
  }
}

describe('refused writes in a zh editor', () => {
  it('lead the request form error with what failed, then the host reason', async () => {
    /** Context under test. */
    const ctx = refusingContext({ save: true })
    await saveResourceRequest(ctx as never)
    expect(ctx.stores.ui.get().requestError).toBe(`${studioMessages.zh.errSaveRequest}：${REASON}`)
  })

  it('show a refused controller switch in the top bar, where the switch is', async () => {
    /** Context under test. */
    const ctx = refusingContext({ http: 'xhr' })
    await switchHttp(ctx as never)
    expect(ctx.stores.ui.get().writeStatus).toEqual({
      phase: 'error',
      error: `${studioMessages.zh.errSwitchHttp}：${REASON}`
    })
    expect(ctx.stores.project.get().storeMsg).toBe('')
  })

  it('show a refused router switch in the top bar, where the switch is', async () => {
    /** Context under test. */
    const ctx = refusingContext({ router: 'tanstack' })
    await switchRouter(ctx as never)
    expect(ctx.stores.ui.get().writeStatus).toEqual({
      phase: 'error',
      error: `${studioMessages.zh.errSwitchRouter}：${REASON}`
    })
    expect(ctx.stores.project.get().storeMsg).toBe('')
  })

  it('show a refused unit creation next to the create form, with one separator, keeping the id', async () => {
    /** Context under test. */
    const ctx = refusingContext(undefined)
    await createUnit(ctx as never)
    expect(ctx.stores.ui.get().unitDraftError).toBe(`${studioMessages.zh.errCreateUnit}：${REASON}`)
    expect(ctx.stores.project.get().storeMsg).toBe('')
    expect(ctx.stores.ui.get().unitDraftId).toBe('orders-state')
  })

  it('show a non-kebab unit id next to the create form, keeping it to correct', async () => {
    /** Context under test. */
    const ctx = refusingContext(undefined)
    ctx.stores.ui.update((u) => ({ ...u, unitDraftId: 'Orders' }))
    await createUnit(ctx as never)
    expect(ctx.stores.ui.get().unitDraftError).toBe(studioMessages.zh.errIdKebab)
    expect(ctx.stores.ui.get().unitDraftId).toBe('Orders')
  })

  it('lead a refused unit config save with what failed and one separator, beside the config editor only', async () => {
    /** Context under test. */
    const ctx = refusingContext({ kind: 'derive', id: 'visible-orders', config: {} })
    await saveUnitConfig(ctx as never)
    expect(ctx.stores.ui.get().unitConfigMsg).toEqual({
      kind: 'derive',
      id: 'visible-orders',
      text: `${studioMessages.zh.errSaveUnit}：${REASON}`
    })
    expect(ctx.stores.project.get().storeMsg).toBe('')
  })
})
