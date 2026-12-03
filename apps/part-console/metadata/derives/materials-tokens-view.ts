/** Reactive derivation for Materials Center theme token swatches and message matrix tables. */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { tokenDisplayLabel } from '../helpers/token-labels.ts'

/** Material Center payload subset containing theme tokens and message rows. */
type IMaterialCenterTokens = {
  readonly themeTokens?: readonly {
    readonly name?: string
    readonly dark?: string
    readonly light?: string
  }[]
  readonly messages?: readonly {
    readonly key?: string
    readonly zh?: string
    readonly en?: string
  }[]
}

/** Computes theme token swatch rows and message matrix rows for the Materials page. */
export function computeMaterialsTokensView(stores: {
  readonly session: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  const locale = normalizeUiLocale(stores.session.locale, CONSOLE_DEFAULT_LOCALE)
  const rawMc = stores.catalog.materialCenter as IMaterialCenterTokens | null | undefined
  const rawThemeTokens = Array.isArray(rawMc?.themeTokens) ? rawMc.themeTokens : []
  const tokenSwatchRows = rawThemeTokens
    .filter(
      (
        token
      ): token is { readonly name: string; readonly dark?: string; readonly light?: string } =>
        typeof token.name === 'string' && token.name.trim() !== ''
    )
    .map((token) => ({
      name: token.name,
      label: tokenDisplayLabel(token.name, locale),
      dark: typeof token.dark === 'string' ? token.dark : '',
      light: typeof token.light === 'string' ? token.light : ''
    }))
  const rawMessages = Array.isArray(rawMc?.messages) ? rawMc.messages : []
  const messageMatrixRows = rawMessages
    .filter(
      (msg): msg is { readonly key: string; readonly zh?: string; readonly en?: string } =>
        typeof msg.key === 'string' && msg.key.trim() !== ''
    )
    .map((msg) => ({
      key: msg.key,
      zh: typeof msg.zh === 'string' ? msg.zh : '',
      en: typeof msg.en === 'string' ? msg.en : ''
    }))
  return {
    tokenSwatchRows,
    hasThemeTokens: tokenSwatchRows.length > 0,
    messageMatrixRows,
    hasMessages: messageMatrixRows.length > 0,
    messageMatrixLocale: locale
  }
}

export default defineDerive({
  reads: ['session', 'catalog'],
  compute: 'computeMaterialsTokensView'
})
