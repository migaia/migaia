/**
 * CSS custom properties the inspector lets the user edit live on the editor document, with the
 * value each starts from. The ui store starts from them, the theme token view lists them, and
 * `set-theme-token` writes only these names.
 */
import { defineHelper } from '@migaia/part-host'

/** Editable theme tokens and their starting values; any other name is ignored. */
export const THEME_TOKEN_DEFAULTS: Readonly<Record<string, string>> = {
  '--primary': 'oklch(0.83 0.12 85)',
  '--background': 'oklch(0.17 0.02 260)',
  '--radius': '0.375rem'
}

/** Message key of the name the inspector shows for each editable theme token. */
export const THEME_TOKEN_LABEL_KEYS = {
  '--primary': 'themeTokenPrimary',
  '--background': 'themeTokenBackground',
  '--radius': 'themeTokenRadius'
} as const satisfies Readonly<Record<string, string>>

export default defineHelper({})
