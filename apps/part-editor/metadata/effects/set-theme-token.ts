/**
 * Sets one theme token from the inspector's token fields: keeps the typed value in the ui store and
 * writes it as a CSS custom property on the editor document root, so the editor restyles live.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { THEME_TOKEN_DEFAULTS } from '../helpers/theme-tokens.ts'
import type { IUiState } from '../stores/ui.ts'

/** Token field change: the custom property name and its typed value. */
export type IThemeTokenChange = { readonly token: string; readonly value: string }

export default defineEffect({
  run: 'setThemeToken',
  writes: ['ui'],
  input: 'studio-action',
  result: 'studio-void'
})

/** Effect entry point of a theme token input; ignores names that are not editable tokens. */
export function setThemeToken(ctx: IProjectEffectContext<'set-theme-token'>): void {
  const detail = ctx.detail as IThemeTokenChange | undefined
  if (detail === undefined || !Object.hasOwn(THEME_TOKEN_DEFAULTS, detail.token)) return
  /** Typed value; a non-string event value is written as empty. */
  const value = typeof detail.value === 'string' ? detail.value : ''
  ctx.stores.ui.update((u) => {
    /** Current ui state. */
    const ui = u as unknown as IUiState
    return { ...ui, themeTokens: { ...ui.themeTokens, [detail.token]: value } }
  })
  if (typeof document !== 'undefined')
    document.documentElement.style.setProperty(detail.token, value)
}
