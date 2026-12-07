/**
 * A write the host refuses shows, in the editor's language, what failed, followed by the host's own
 * reason. The reason is the host's text (English, naming exact fields and ids); before this, a zh
 * editor showed only that English text.
 */
import { describe, expect, it } from 'vitest'
import { saveResourceRequest } from '../metadata/effects/save-resource-request.ts'
import { switchHttp } from '../metadata/effects/switch-http.ts'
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
        requestError: ''
      })
    },
    resources: {
      'dev-server': {
        runEditCommand: async () => ({ ok: false, error: REASON }),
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

  it('lead the controller switch error with what failed, then the host reason', async () => {
    /** Context under test. */
    const ctx = refusingContext({ http: 'xhr' })
    await switchHttp(ctx as never)
    expect(ctx.stores.project.get().storeMsg).toBe(`${studioMessages.zh.errSwitchHttp}：${REASON}`)
  })
})
