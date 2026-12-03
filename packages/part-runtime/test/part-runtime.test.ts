import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import {
  AppError,
  CoreErrorCode,
  DeriveCache,
  FormRuntime,
  PaginationController,
  ResourceRead,
  Store,
  applyStatePatch,
  createErrorRaiser,
  createExternalStoreHandle,
  createMergedErrorRaiser,
  invalidateResourceTags,
  isAppError,
  registerResourceTags,
  runTransaction,
  type IModelConfig,
  type IStandardSchemaV1
} from '../src/index.ts'
import {
  I18nRuntime,
  openAppDialog,
  registerDialogSink,
  registerErrorSink,
  reportAppError
} from '../src/shell/index.ts'

describe('@migaia/part-runtime core', () => {
  it('supports Store patch, reducer dispatch, external handles, and atomic multi-store transactions', () => {
    /** Reducer-backed store verifying dispatch and dev payload validation. */
    const store = new Store(
      { count: 0, nested: { label: 'a' }, items: [1] },
      {
        reducer: (state, action) => {
          if (action.type === 'inc') {
            const by = (action.payload as { readonly by?: number } | undefined)?.by ?? 1
            return { ...state, count: state.count + by }
          }
          return state
        },
        actions: { inc: ['by'] }
      }
    )
    /** Subscriber spy. */
    const spy = vi.fn()
    /** Unsubscribe handle. */
    const off = store.subscribe(spy)

    store.dispatch({ type: 'inc', payload: { by: 2 } })
    expect(store.get().count).toBe(2)
    expect(() => store.dispatch({ type: 'unknown' })).toThrow()
    expect(spy).toHaveBeenCalledTimes(1)

    /** Pre-patch subtree reference for structural-sharing check. */
    const prevItems = store.get().items
    store.patch([{ op: 'set', path: 'nested.label', value: 'b' }])
    expect(store.get().nested.label).toBe('b')
    expect(store.get().items).toBe(prevItems)

    /** Second store participating in multi-store transaction. */
    const peer = new Store({ flag: false })
    /** Peer subscriber spy. */
    const peerSpy = vi.fn()
    peer.subscribe(peerSpy)

    // Atomic commit notifies each changed store once
    spy.mockClear()
    runTransaction([store, peer], () => {
      store.setField('count', 10)
      store.setField('count', 11)
      peer.setField('flag', true)
    })
    expect(store.get().count).toBe(11)
    expect(peer.get().flag).toBe(true)
    expect(spy).toHaveBeenCalledTimes(1)
    expect(peerSpy).toHaveBeenCalledTimes(1)

    // Failure rolls back all participating stores without notifying
    spy.mockClear()
    peerSpy.mockClear()
    expect(() =>
      runTransaction([store, peer], () => {
        store.setField('count', 99)
        peer.setField('flag', false)
        throw new Error('boom')
      })
    ).toThrow('boom')
    expect(store.get().count).toBe(11)
    expect(peer.get().flag).toBe(true)
    expect(spy).toHaveBeenCalledTimes(0)
    expect(peerSpy).toHaveBeenCalledTimes(0)
    off()

    // Direct external source store handle (no Store wrapper)
    /** Backing external state. */
    let ext = { theme: 'light' }
    /** External listeners. */
    const extSubs = new Set<() => void>()
    /** External handle wrapping a plain `{ getState, setState, subscribe }` store. */
    const handle = createExternalStoreHandle({
      getState: () => ext,
      setState: (next) => {
        ext = typeof next === 'function' ? next(ext) : next
        for (const fn of extSubs) fn()
      },
      subscribe: (fn) => {
        extSubs.add(fn)
        return () => extSubs.delete(fn)
      }
    })
    handle.setField?.('theme', 'dark')
    expect(handle.get().theme).toBe('dark')
    expect(applyStatePatch({ a: 1, b: { c: 2 } }, [{ op: 'set', path: 'a', value: 3 }]).a).toBe(3)
  })

  it('supports DeriveCache, ResourceRead pagination/tags, and typed AppError raisers', async () => {
    /** Derive cache instance with short TTL. */
    const cache = new DeriveCache<number>(60_000)
    cache.set('k1', 42)
    expect(cache.get('k1')).toEqual({ hit: true, value: 42 })

    /** Call counter for paginated reads. */
    let loads = 0
    /** Pagination controller starting at page 1, size 20. */
    const pagination = new PaginationController({ defaultSize: 20 })
    /** Resource read with pagination. */
    const read = new ResourceRead(
      'orders:list',
      async (ctx) => {
        loads += 1
        return { page: ctx.page?.index ?? 1, seq: loads }
      },
      pagination
    )
    registerResourceTags(read, ['orders'])
    /** Active subscription triggering lazy load. */
    const offRead = read.subscribe(() => {})
    read.ensure()
    await vi.waitFor(() => expect(read.get().status).toBe('ready'))
    expect(read.get().data).toEqual({ page: 1, seq: 1 })

    read.setPage(2)
    await vi.waitFor(() => expect(read.get().data).toEqual({ page: 2, seq: 2 }))

    invalidateResourceTags(['orders'])
    await vi.waitFor(() => expect(read.get().data).toEqual({ page: 2, seq: 3 }))
    offRead()

    /** Single-catalog error raiser. */
    const raiseOrder = createErrorRaiser('acme.orders', {
      OUT_OF_STOCK: { message: 'errors.outOfStock', severity: 'warning', report: true }
    })
    /** Captured thrown application error. */
    let caught: unknown
    try {
      raiseOrder('OUT_OF_STOCK', { params: { sku: 'A-1' } })
    } catch (error) {
      caught = error
    }
    expect(isAppError(caught)).toBe(true)
    expect((caught as AppError).source).toBe('acme.orders')
    expect((caught as AppError).code).toBe('OUT_OF_STOCK')
    expect((caught as AppError).params).toEqual({ sku: 'A-1' })

    /** Merged error raiser across catalogs. */
    const raiseAny = createMergedErrorRaiser([
      {
        source: 'acme.orders',
        codes: { LOCKED: { message: 'errors.locked', severity: 'error', report: false } }
      }
    ])
    expect(() => raiseAny('LOCKED')).toThrow(AppError)
    expect(CoreErrorCode.TRANSACTION_UNSUPPORTED_STORE).toBe('TRANSACTION_UNSUPPORTED_STORE')
  })

  it('guards __partReads directly on import.meta.env?.DEV so production bundlers eliminate the branch', () => {
    /** Source of `resource.ts` checked for direct static-foldable `import.meta.env?.DEV` guard. */
    const resourceSrc = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'resource.ts'),
      'utf8'
    )
    expect(resourceSrc).not.toMatch(/const\s+\w+\s*=\s*\(?\s*import\.meta\b/)
    expect(resourceSrc).toMatch(/import\.meta[\s\S]{0,80}\.env\?\.DEV/)
  })

  it('prefers Standard Schema messages over local field defaults and unregisters inactive branch fields', async () => {
    /** Model schema with required field and conditional branch field. */
    const model: IModelConfig = {
      kind: 'model',
      fields: {
        title: { type: 'string', required: true, minLength: 3 },
        carrier: { type: 'string', required: true }
      }
    }
    /** Minimal Standard Schema v1 validator returning bespoke message for `title`. */
    const schema: IStandardSchemaV1<Record<string, unknown>> = {
      '~standard': {
        version: 1,
        vendor: 'test',
        validate: (input) => {
          const val = input as Record<string, unknown>
          if (typeof val.title !== 'string' || val.title.length < 3) {
            return { issues: [{ path: ['title'], message: 'Schema says title too short' }] }
          }
          return { value: val }
        }
      }
    }
    /** Form runtime using Standard Schema and mount-driven field registration. */
    const form = new FormRuntime('product', model, { schema, registerOnMount: true })
    /** Submitted payload spy. */
    const onSubmit = vi.fn()
    form.registerField('title')
    form.setValue('title', 'ab')
    expect(await form.submit(onSubmit)).toBe(false)
    expect(form.getFieldSnapshot('title').error).toBe('Schema says title too short')
    // Live edit while invalid keeps Standard Schema message instead of local rule text
    form.setValue('title', 'a')
    expect(form.getFieldSnapshot('title').error).toBe('Schema says title too short')

    // Unregistered `carrier` branch must not block submit when title becomes valid
    form.setValue('title', 'Widget')
    /** Submit outcome. */
    const ok = await form.submit(onSubmit)
    expect(ok).toBe(true)
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })
})

describe('@migaia/part-runtime/shell', () => {
  it('resolves i18n fallback locales and routes app errors and dialog requests through sinks', () => {
    /** I18n runtime instance. */
    const i18n = new I18nRuntime('en', {
      common: {
        en: { greet: 'Hello {name}', onlyEn: 'Fallback' },
        zh: { greet: '你好 {name}' }
      }
    })
    expect(i18n.t('common:greet', { name: 'Tianshu' })).toBe('Hello Tianshu')
    i18n.setLocale('zh-CN')
    expect(i18n.t('common:greet', { name: 'Tianshu' })).toBe('你好 Tianshu')
    expect(i18n.t('common:onlyEn')).toBe('Fallback')

    /** Error sink spy. */
    const errSpy = vi.fn()
    /** Disposer for error sink. */
    const offErr = registerErrorSink(errSpy)
    reportAppError(new Error('failed'))
    expect(errSpy).toHaveBeenCalledTimes(1)
    offErr()

    /** Dialog sink spy. */
    const dlgSpy = vi.fn()
    /** Disposer for dialog sink. */
    const offDlg = registerDialogSink(dlgSpy)
    openAppDialog({ dialog: 'confirm-delete', args: { id: '1' } })
    expect(dlgSpy).toHaveBeenCalledWith({ dialog: 'confirm-delete', args: { id: '1' } })
    offDlg()
  })
})
