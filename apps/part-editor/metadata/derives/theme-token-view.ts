/**
 * Theme token rows of the inspector: one row per editable CSS custom property, with the test id of
 * its input and the value last typed.
 */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { THEME_TOKEN_DEFAULTS, THEME_TOKEN_LABEL_KEYS } from '../helpers/theme-tokens.ts'
import { studioMessages } from '../messages/studio.ts'

/** One editable theme token row. */
export type IThemeTokenRow = {
  readonly token: string
  readonly label: string
  readonly testId: string
  readonly value: string
}

/** Theme token rows from the typed values in the ui store. */
export function computeThemeTokenView(stores: {
  readonly ui: {
    readonly locale: 'en' | 'zh'
    readonly themeTokens: Readonly<Record<string, string>>
  }
}) {
  /** Localized studio messages. */
  const catalog = studioMessages[normalizeUiLocale(stores.ui.locale)]
  /** Rows in the order the tokens are declared. */
  const rows: IThemeTokenRow[] = []
  // Bounded: THEME_TOKEN_DEFAULTS is a fixed list of three tokens.
  for (const token of Object.keys(THEME_TOKEN_DEFAULTS)) {
    rows.push({
      token,
      label: catalog[THEME_TOKEN_LABEL_KEYS[token as keyof typeof THEME_TOKEN_LABEL_KEYS]],
      testId: `theme-token-${token.slice(2)}`,
      value: stores.ui.themeTokens[token] ?? ''
    })
  }
  return { rows }
}

export default defineDerive({
  reads: ['ui.locale', 'ui.themeTokens'],
  compute: 'computeThemeTokenView'
})
