import { describe, expect, it, vi } from 'vitest'
import {
  applyStatePatch,
  debounce,
  I18nRuntime,
  keyFilter,
  once,
  ResourceRead,
  Store,
  throttle,
  waitSchedule,
  type IStoreEngine
} from '../src/index.ts'

describe('@migaia/part-runtime', () => {
  it('supports built-in Store, patch, reset, and external IStoreEngine adapters', () => {
    /** Built-in store. */
    const store = new Store({ count: 0, nested: { label: 'a' }, items: [1] })
    /** Subscriber spy. */
    const spy = vi.fn()
    /** Unsubscribe disposer. */
    const off = store.subscribe(spy)
    store.setField('count', 1)
    store.setField('count', 1) // Object.is no-op
    expect(spy).toHaveBeenCalledTimes(1)

    store.patch([
      { op: 'set', path: ['nested', 'label'], value: 'b' },
      { op: 'push', path: ['items'], item: 2 }
    ])
    expect(store.get()).toEqual({ count: 1, nested: { label: 'b' }, items: [1, 2] })
    store.reset()
    expect(store.get()).toEqual({ count: 0, nested: { label: 'a' }, items: [1] })
    off()

    /** External engine backing state. */
    let extState = { theme: 'light' }
    /** External engine listener set. */
    const extListeners = new Set<() => void>()
    /** External store adapter (Zustand/Jotai/Redux contract). */
    const engine: IStoreEngine<{ theme: string }> = {
      get: () => extState,
      set: (next) => {
        extState = next
        for (const l of extListeners) l()
      },
      subscribe: (l) => {
        extListeners.add(l)
        return () => extListeners.delete(l)
      }
    }
    /** Store backed by external engine. */
    const wrapped = new Store({ theme: 'light' }, { engine })
    /** External spy. */
    const extSpy = vi.fn()
    wrapped.subscribe(extSpy)
    wrapped.setField('theme', 'dark')
    expect(extState.theme).toBe('dark')
    expect(extSpy).toHaveBeenCalledTimes(1)
  })

  it('preserves structural sharing in applyStatePatch', () => {
    /** Original object with two subtrees. */
    const orig = { a: { x: 1 }, b: { y: 2 } }
    /** Patched object. */
    const next = applyStatePatch(orig, [{ op: 'set', path: ['a', 'x'], value: 9 }])
    expect(next.a.x).toBe(9)
    expect(next.b).toBe(orig.b)
  })

  it('keeps data visible without redundant loading notifications during ResourceRead.refetch', async () => {
    /** Call counter. */
    let n = 0
    /** Resource read under test. */
    const read = new ResourceRead(async () => ++n)
    /** Recorded statuses. */
    const statuses: string[] = []
    read.subscribe(() => statuses.push(read.get().status))
    await vi.waitFor(() => expect(read.get()).toEqual({ status: 'ready', data: 1 }))
    statuses.length = 0
    await read.refetch()
    expect(read.get()).toEqual({ status: 'ready', data: 2 })
    expect(statuses).toEqual(['ready'])
  })

  it('resolves i18n fallback chains and interpolation reactively', () => {
    /** I18n runtime instance. */
    const i18n = new I18nRuntime('en', 'en')
    i18n.register('studio', {
      en: { hello: 'Hello {name}', onlyEn: 'Fallback' },
      zh: { hello: '你好 {name}' }
    })
    expect(i18n.t('studio:hello', { name: 'Agent' })).toBe('Hello Agent')
    /** Locale change spy. */
    const spy = vi.fn()
    i18n.subscribe(spy)
    i18n.setLocale('zh-CN')
    expect(spy).toHaveBeenCalledTimes(1)
    expect(i18n.t('studio:hello', { name: 'Agent' })).toBe('你好 Agent')
    expect(i18n.t('studio:onlyEn')).toBe('Fallback')
  })

  it('executes event modifiers and waitSchedule turns', async () => {
    /** Once spy. */
    const onceSpy = vi.fn()
    /** Wrapped once handler. */
    const runOnce = once(onceSpy)
    runOnce()
    runOnce()
    expect(onceSpy).toHaveBeenCalledTimes(1)

    /** Key filter spy. */
    const keySpy = vi.fn()
    /** Enter-only handler. */
    const onEnter = keyFilter(keySpy, 'Enter')
    onEnter({ key: 'Escape' })
    onEnter({ key: 'Enter' })
    expect(keySpy).toHaveBeenCalledTimes(1)

    /** Throttle spy. */
    const thSpy = vi.fn()
    /** Throttled handler. */
    const runTh = throttle(thSpy, 500)
    runTh()
    runTh()
    expect(thSpy).toHaveBeenCalledTimes(1)

    /** Debounce spy. */
    const dbSpy = vi.fn()
    /** Debounced handler. */
    const runDb = debounce(dbSpy, 10)
    runDb()
    runDb()
    await new Promise((r) => setTimeout(r, 30))
    expect(dbSpy).toHaveBeenCalledTimes(1)

    await waitSchedule('sync')
    await waitSchedule('microtask')
    await waitSchedule('task')
  })
})
