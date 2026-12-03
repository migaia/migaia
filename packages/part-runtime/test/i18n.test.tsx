// @vitest-environment jsdom
import { act, useSyncExternalStore } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createErrorRaiser, onRuntimeError, type ICodedError } from '../src/index.ts'
import { I18nRuntime, ShellErrorCode } from '../src/shell/index.ts'

/** Enables React 19 `act(...)` support inside jsdom. */
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** Active DOM mount point cleaned up after each test. */
let container: HTMLDivElement
/** Active React root unmounted after each test. */
let root: Root

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => {
    root.unmount()
  })
  container.remove()
})

/** Minimal React view subscribing to `I18nRuntime` locale and catalog updates. */
function TranslatedGreeting(props: {
  readonly i18n: I18nRuntime
  readonly messageKey: string
  readonly args?: Readonly<Record<string, unknown>>
}) {
  /** Reactive subscription to locale and lazy catalog loads. */
  useSyncExternalStore(props.i18n.subscribe, props.i18n.getVersion)
  /** Currently active locale code. */
  const locale = props.i18n.getLocale()
  return (
    <div data-testid="translated" data-locale={locale}>
      {props.i18n.t(props.messageKey, props.args)}
    </div>
  )
}

describe('I18nRuntime reactivity, lazy catalog fallback, default locale chain, and error localization', () => {
  it('re-renders bound translated text immediately when locale changes', async () => {
    /** I18n runtime initialized with inline English and Chinese catalogs. */
    const i18n = new I18nRuntime('en', {
      orders: {
        en: { title: 'Orders ({count})' },
        zh: { title: '订单（{count}）' }
      }
    })

    await act(async () => {
      root.render(<TranslatedGreeting i18n={i18n} messageKey="orders:title" args={{ count: 3 }} />)
    })
    expect(container.querySelector('[data-testid="translated"]')?.textContent).toBe('Orders (3)')

    await act(async () => {
      i18n.setLocale('zh-CN')
    })
    expect(container.querySelector('[data-testid="translated"]')?.textContent).toBe('订单（3）')
  })

  it('loads lazy catalogs on locale switch, and falls back and reports I18N_LAZY_LOAD_FAILED when loading fails', async () => {
    /** I18n runtime with inline default English catalog and lazy French/Japanese loaders. */
    const i18n = new I18nRuntime('en', {
      shop: {
        en: { checkout: 'Checkout' }
      }
    })
    i18n.registerLazy('shop', 'ja', async () => ({ checkout: 'チェックアウト' }))
    i18n.registerLazy('shop', 'fr', async () => {
      throw new Error('chunk 404')
    })

    await act(async () => {
      root.render(<TranslatedGreeting i18n={i18n} messageKey="shop:checkout" />)
    })
    expect(container.querySelector('[data-testid="translated"]')?.textContent).toBe('Checkout')

    // Successful lazy load updates rendered text.
    await act(async () => {
      i18n.setLocale('ja')
      await i18n.loadLocale('ja')
    })
    expect(container.querySelector('[data-testid="translated"]')?.textContent).toBe(
      'チェックアウト'
    )

    // Failed lazy load reports `I18N_LAZY_LOAD_FAILED` and gracefully falls back to default `en`.
    /** Reported coded errors collected during failed lazy load. */
    const reported: ICodedError[] = []
    /** Listener disposer. */
    const off = onRuntimeError((err) => reported.push(err as ICodedError))
    try {
      await act(async () => {
        i18n.setLocale('fr')
        await expect(i18n.loadLocale('fr')).rejects.toMatchObject({
          source: 'part.shell',
          code: ShellErrorCode.I18N_LAZY_LOAD_FAILED
        })
      })
      expect(reported).toHaveLength(1)
      expect(reported[0].code).toBe(ShellErrorCode.I18N_LAZY_LOAD_FAILED)
      expect(container.querySelector('[data-testid="translated"]')?.textContent).toBe('Checkout')
    } finally {
      off()
    }
  })

  it('falls back to host default locale de (including base language) when namespace has no fr entries', () => {
    /** Runtime whose host default locale is `de-AT`, while the namespace only defines `de`. */
    const i18n = new I18nRuntime('de-AT', {
      billing: {
        de: { invoice: 'Rechnung #{id}' }
      }
    })

    // Switching to `fr` (undeclared in `billing`) must fall back to host default `de` rather than returning the raw key.
    i18n.setLocale('fr')
    expect(i18n.t('billing:invoice', { id: 42 })).toBe('Rechnung #42')

    // Regional French tag `fr-CA` also falls back to host default `de`.
    i18n.setLocale('fr-CA')
    expect(i18n.t('billing:invoice', { id: 7 })).toBe('Rechnung #7')
  })

  it('maps coded errors by (source, code) and interpolates messageArgs into localized messages', () => {
    /** I18n runtime configured with localized error templates for `en` and `zh`. */
    const i18n = new I18nRuntime('en')
    i18n.registerErrorMessages('en', {
      'acme.orders:OUT_OF_STOCK': 'SKU {sku} is out of stock',
      OUT_OF_STOCK: 'Generic out of stock'
    })
    i18n.registerErrorMessages('zh', {
      'acme.orders:OUT_OF_STOCK': '商品 {sku} 库存不足'
    })

    /** AppError raiser emitting `(source: 'acme.orders', code: 'OUT_OF_STOCK')`. */
    const raiseOrder = createErrorRaiser('acme.orders', {
      OUT_OF_STOCK: { message: 'errors.outOfStock', severity: 'warning', report: true }
    })

    /** Captured AppError instance. */
    let appErr: unknown
    try {
      raiseOrder('OUT_OF_STOCK', { params: { sku: 'SKU-99' } })
    } catch (error) {
      appErr = error
    }

    expect(i18n.formatError(appErr)).toBe('SKU SKU-99 is out of stock')
    i18n.setLocale('zh-CN')
    expect(i18n.formatError(appErr)).toBe('商品 SKU-99 库存不足')

    // Plain coded error carrying `messageArgs` also interpolates cleanly.
    /** Coded error carrying explicit `messageArgs`. */
    const plainCoded = Object.assign(new Error('raw'), {
      source: 'acme.orders',
      code: 'OUT_OF_STOCK',
      messageArgs: { sku: 'SKU-7' }
    })
    expect(i18n.formatError(plainCoded)).toBe('商品 SKU-7 库存不足')
  })

  it('replaces a namespace catalog in place and re-renders subscribers while preserving active locale', async () => {
    /** I18n runtime initialized with default en and zh entries. */
    const i18n = new I18nRuntime('en', {
      common: {
        en: { 'orders.reload': 'Reload' },
        zh: { 'orders.reload': '刷新订单' }
      }
    })
    i18n.setLocale('zh')

    await act(async () => {
      root.render(<TranslatedGreeting i18n={i18n} messageKey="orders.reload" />)
    })
    expect(container.querySelector('[data-testid="translated"]')?.textContent).toBe('刷新订单')

    /** Version snapshot prior to hot catalog replacement. */
    const beforeVersion = i18n.getVersion()
    await act(async () => {
      i18n.replaceNamespaceCatalog('common', {
        en: { 'orders.reload': 'Reload' },
        zh: { 'orders.reload': '刷新列表' }
      })
    })
    expect(i18n.getVersion()).toBeGreaterThan(beforeVersion)
    expect(i18n.getLocale()).toBe('zh')
    expect(container.querySelector('[data-testid="translated"]')?.textContent).toBe('刷新列表')
  })
})
