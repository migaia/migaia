/** Localized display labels for CSS theme custom property tokens. */
import { defineHelper } from '@migaia/part-host'
import { tConsole, type IConsoleMessageKey } from '../messages/console.ts'

/** Maps known CSS custom property token names to message catalog keys. */
const TOKEN_LABEL_KEYS: Readonly<Record<string, IConsoleMessageKey>> = {
  '--bg': 'token.bg',
  '--bg-rail': 'token.bgRail',
  '--surface': 'token.surface',
  '--surface-2': 'token.surface2',
  '--line': 'token.line',
  '--line-soft': 'token.lineSoft',
  '--text': 'token.text',
  '--text-2': 'token.text2',
  '--text-3': 'token.text3',
  '--accent': 'token.accent',
  '--accent-ink': 'token.accentInk',
  '--accent-soft': 'token.accentSoft',
  '--indigo': 'token.indigo',
  '--ok': 'token.ok',
  '--warn': 'token.warn',
  '--danger': 'token.danger',
  '--background': 'token.background',
  '--foreground': 'token.foreground',
  '--primary': 'token.primary',
  '--primary-foreground': 'token.primaryForeground'
}

/** Resolves a localized display label for a CSS theme token name (falls back to raw token name). */
export function tokenDisplayLabel(tokenName: string, locale: string): string {
  const key = TOKEN_LABEL_KEYS[tokenName]
  return key === undefined ? tokenName : tConsole(locale, key)
}

export default defineHelper({})
