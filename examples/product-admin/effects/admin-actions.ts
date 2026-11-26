import { copyClipboard, themeFeature } from '@migaia/part-plugin-dom'
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IAdminUiState } from '../stores/admin-ui.ts'

/** Supported currency rotation order (compile-time fixed 3-element tuple). */
const CURRENCY_CYCLE = ['USD', 'EUR', 'GBP'] as const
/** Supported density toggle values (compile-time fixed 2-element tuple). */
const DENSITY_CYCLE = ['comfortable', 'compact'] as const

/** Action detail accepted by `admin-actions`. */
type IAdminActionDetail = {
  readonly op?: string
  readonly value?: string
  readonly text?: string
  readonly url?: string
}

/**
 * Handles shell-wide operator actions: currency/locale/theme/density toggles, clipboard copy, and
 * storefront preview.
 */
export async function runAdminAction(
  ctx: IProjectEffectContext<'admin-actions'>
): Promise<{ readonly ok: true; readonly op: string }> {
  const detail = (
    ctx.detail && typeof ctx.detail === 'object' ? ctx.detail : {}
  ) as IAdminActionDetail
  const op =
    typeof detail.op === 'string'
      ? detail.op
      : typeof ctx.detail === 'string'
        ? ctx.detail
        : 'toggleCurrency'
  const current = ctx.stores['admin-ui'].get() as IAdminUiState

  if (op === 'toggleCurrency') {
    const idx = CURRENCY_CYCLE.indexOf(current.currency as (typeof CURRENCY_CYCLE)[number])
    const nextCurrency = CURRENCY_CYCLE[(idx + 1) % CURRENCY_CYCLE.length]
    ctx.stores['admin-ui'].setField?.('currency', nextCurrency)
    return { ok: true, op }
  }
  if (op === 'setCurrency' && typeof detail.value === 'string' && detail.value.length > 0) {
    ctx.stores['admin-ui'].setField?.('currency', detail.value)
    return { ok: true, op }
  }
  if (op === 'toggleLocale') {
    const nextLocale = current.locale === 'en' ? 'zh' : 'en'
    ctx.stores['admin-ui'].setField?.('locale', nextLocale)
    return { ok: true, op }
  }
  if (op === 'setLocale' && typeof detail.value === 'string' && detail.value.length > 0) {
    ctx.stores['admin-ui'].setField?.('locale', detail.value)
    return { ok: true, op }
  }
  if (op === 'setTheme' && typeof detail.value === 'string' && detail.value.length > 0) {
    themeFeature.setTheme(detail.value)
    ctx.stores['admin-ui'].setField?.('theme', detail.value)
    return { ok: true, op }
  }
  if (op === 'cycleDensity') {
    const nextDensity = current.density === DENSITY_CYCLE[0] ? DENSITY_CYCLE[1] : DENSITY_CYCLE[0]
    ctx.stores['admin-ui'].setField?.('density', nextDensity)
    return { ok: true, op }
  }
  if (op === 'setBrandName' && typeof detail.value === 'string' && detail.value.length > 0) {
    ctx.stores['admin-ui'].setField?.('brandName', detail.value)
    return { ok: true, op }
  }
  if (op === 'copyText') {
    const text = typeof detail.text === 'string' ? detail.text : String(detail.value ?? '')
    await copyClipboard(text)
    ctx.stores['admin-ui'].setField?.('lastClipboard', text)
    return { ok: true, op }
  }
  if (op === 'openStorefront') {
    const targetUrl =
      typeof detail.url === 'string' && detail.url.length > 0 ? detail.url : current.storefrontUrl
    if (typeof window !== 'undefined' && typeof window.open === 'function') {
      window.open(targetUrl, '_blank', 'noopener,noreferrer')
    }
    ctx.stores['admin-ui'].setField?.('storefrontUrl', targetUrl)
    return { ok: true, op }
  }
  return { ok: true, op }
}

/** Shell operator actions effect reading and writing `admin-ui`. */
export default defineEffect({
  run: 'runAdminAction',
  input: 'admin-action-input',
  result: 'action-result',
  reads: ['admin-ui'],
  writes: ['admin-ui'],
  resources: []
})
