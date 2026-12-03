/** Browser preference detection delegating to `@migaia/part-plugin-dom` presentation primitives. */
import { defineHelper } from '@migaia/part-host'
import { detectLocalePreference, readThemePreference } from '@migaia/part-plugin-dom'
import type { IStudioThemeMode } from '../stores/ui.ts'

/** Storage key for the editor's theme preference. */
const THEME_KEY = 'tianshu:editor-theme'
/** Ordered storage keys for the editor's locale preference (synced with Console). */
const LOCALE_KEYS = ['tianshu:editor-locale', 'tianshu:locale'] as const

/** Reads `?lang=zh|en`, then persisted locale, then browser language, and sets `<html lang>`. */
export function detectInitialLocale(): 'en' | 'zh' {
  return detectLocalePreference({
    supported: ['en', 'zh'] as const,
    defaultLocale: 'en',
    queryParam: 'lang',
    storageKeys: LOCALE_KEYS
  })
}

/** Reads persisted theme preference (`system` by default). */
export function detectInitialThemeMode(): IStudioThemeMode {
  return readThemePreference(THEME_KEY, 'system')
}

export default defineHelper({})
