import { themeFeature } from '@migaia/part-plugin-dom'
import { defineEffect, type IEffectContext } from '@migaia/part-host'
import type { IFulfillmentState } from '../stores/fulfillment-state.ts'

/** Storefront display theme presets applied through `part-plugin-dom`'s `themeFeature`. */
const STOREFRONT_THEMES = {
  light: { '--surface': 'oklch(1 0 0)', '--accent': 'oklch(0.66 0.13 75)' },
  dark: { '--surface': 'oklch(0.205 0.02 262)', '--accent': 'oklch(0.83 0.12 85)' }
} as const

/** Tracks one-time registration of storefront theme tokens. */
let registered = false

/** Browser-native tools effect: toggles storefront theme via `themeFeature` or copies summary. */
export function runShopBrowserTools(ctx: IEffectContext): void {
  if (!registered) {
    registered = true
    themeFeature.registerThemes(STOREFRONT_THEMES)
  }
  const state = ctx.stores['fulfillment-state'].get() as IFulfillmentState
  if (ctx.detail === 'copy') {
    const summary = `${state.activeTheme} · ${state.lastExport || 'ready'}`
    if (typeof navigator !== 'undefined' && navigator.clipboard !== undefined) {
      void navigator.clipboard.writeText(summary)
    }
    ctx.stores['fulfillment-state'].setField?.('clipboardStatus', summary)
    return
  }
  const nextTheme = state.activeTheme === 'dark' ? 'light' : 'dark'
  themeFeature.setTheme(nextTheme)
  ctx.stores['fulfillment-state'].setField?.('activeTheme', nextTheme)
}

export default defineEffect({
  title: { zh: '门店显示工具操作', en: 'Storefront Display Tools' },
  description: {
    zh: '切换门店明暗主题或复制当前履约摘要到系统剪贴板。',
    en: 'Toggles the storefront display theme or copies the current fulfillment summary to clipboard.'
  },
  run: 'runShopBrowserTools',
  reads: ['fulfillment-state'],
  writes: ['fulfillment-state'],
  resources: []
})
