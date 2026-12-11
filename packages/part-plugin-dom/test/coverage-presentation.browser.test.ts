/**
 * Browser tests for presentation preferences: theme resolution without `matchMedia`, storage
 * failures reported as coded errors, locale detection order, and `bindPresentationSync` updates.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CoreErrorCode, onRuntimeError } from '@migaia/part-runtime'
import {
  applyDocumentLang,
  applyThemeMode,
  bindPresentationSync,
  detectLocalePreference,
  readThemePreference,
  resolveThemeMode,
  saveLocalePreference,
  saveThemePreference,
  type IThemeMode
} from '../src/index.ts'

/** Initial `<html lang>` restored after each test. */
const INITIAL_LANG = document.documentElement.lang
/** Initial URL restored after each test. */
const INITIAL_URL = window.location.href

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  document.documentElement.lang = INITIAL_LANG
  delete document.documentElement.dataset.theme
  document.documentElement.classList.remove('dark')
  window.history.replaceState(null, '', INITIAL_URL)
  localStorage.clear()
})

/** Controllable `MediaQueryList` stand-in for the OS color-scheme query. */
class FakeColorScheme extends EventTarget {
  /** Current dark-mode match state. */
  matches: boolean

  /** Creates the fake with an initial match state. */
  constructor(matches: boolean) {
    super()
    this.matches = matches
  }

  /** Changes the match state and fires `change`. */
  set(matches: boolean): void {
    this.matches = matches
    this.dispatchEvent(new Event('change'))
  }
}

/** Installs `scheme` as the result of every `matchMedia` call. */
function installColorScheme(scheme: FakeColorScheme): void {
  vi.stubGlobal('matchMedia', () => scheme)
}

describe('theme preferences', () => {
  it('uses the fallback polarity for system mode when matchMedia is missing', () => {
    vi.stubGlobal('matchMedia', undefined)
    expect(resolveThemeMode('system')).toBe('dark')
    expect(resolveThemeMode('system', 'light')).toBe('light')
  })

  it('follows the OS scheme for system mode and keeps .dark untouched when asked', () => {
    installColorScheme(new FakeColorScheme(false))
    document.documentElement.classList.add('dark')
    expect(applyThemeMode('system', { syncDarkClass: false })).toBe('light')
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
  })

  it('saves without applying when apply is false and ignores invalid stored modes', () => {
    expect(saveThemePreference('theme', 'light', { apply: false })).toBe('light')
    expect(document.documentElement.dataset.theme).toBeUndefined()
    expect(localStorage.getItem('theme')).toBe('light')
    localStorage.setItem('theme', 'neon')
    expect(readThemePreference('theme', 'system')).toBe('system')
  })

  it('reports storage read and write failures as coded runtime errors', () => {
    /** Runtime errors reported while storage throws. */
    const reported: { code?: string }[] = []
    /** Unsubscribe handle for the runtime error listener. */
    const off = onRuntimeError((error) => reported.push(error as { code?: string }))
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    try {
      expect(readThemePreference('theme', 'light')).toBe('light')
      expect(saveThemePreference('theme', 'dark')).toBe('dark')
    } finally {
      off()
    }
    expect(reported.map((error) => error.code)).toEqual([
      CoreErrorCode.STATE_PERSIST_INVALID,
      CoreErrorCode.STATE_PERSIST_WRITE_FAILED
    ])
  })

  it('treats a missing localStorage as an empty store', () => {
    vi.stubGlobal('localStorage', undefined)
    expect(readThemePreference('theme', 'light')).toBe('light')
    expect(saveThemePreference('theme', 'dark', { apply: false })).toBe('dark')
  })
})

describe('locale preferences', () => {
  it('prefers a base-language query match and persists it to every storage key', () => {
    window.history.replaceState(null, '', '?lang=zh_TW')
    /** Detected locale. */
    const locale = detectLocalePreference({
      supported: ['en', 'zh-CN'],
      defaultLocale: 'en',
      queryParam: 'lang',
      storageKeys: ['a', 'b']
    })
    expect(locale).toBe('zh-CN')
    expect([localStorage.getItem('a'), localStorage.getItem('b')]).toEqual(['zh-CN', 'zh-CN'])
    expect(document.documentElement.lang).toBe('zh-CN')
  })

  it('does not persist a query override when persistQueryOverride is false', () => {
    window.history.replaceState(null, '', '?lang=EN')
    expect(
      detectLocalePreference({
        supported: ['en', 'zh-CN'],
        defaultLocale: 'zh-CN',
        queryParam: 'lang',
        storageKeys: ['a'],
        persistQueryOverride: false,
        applyHtmlLang: false
      })
    ).toBe('en')
    expect(localStorage.getItem('a')).toBeNull()
  })

  it('falls back from an unsupported query to the first matching storage key', () => {
    window.history.replaceState(null, '', '?lang=fr')
    localStorage.setItem('second', 'zh-CN')
    expect(
      detectLocalePreference({
        supported: ['en', 'zh-CN'],
        defaultLocale: 'en',
        queryParam: 'lang',
        storageKeys: ['first', 'second'],
        useNavigator: false
      })
    ).toBe('zh-CN')
  })

  it('uses the default locale when navigator lookup is off and nothing else matches', () => {
    window.history.replaceState(null, '', '?lang=%20')
    expect(
      detectLocalePreference({
        supported: ['de', 'fr'] as const,
        defaultLocale: 'fr',
        queryParam: 'lang',
        useNavigator: false,
        langMap: { fr: 'fr-FR' }
      })
    ).toBe('fr')
    expect(document.documentElement.lang).toBe('fr-FR')
  })

  it('saves to every storage key and leaves <html lang> alone when asked', () => {
    document.documentElement.lang = 'en'
    saveLocalePreference('zh', { storageKeys: ['x', 'y'], applyHtmlLang: false })
    expect([localStorage.getItem('x'), localStorage.getItem('y')]).toEqual(['zh', 'zh'])
    expect(document.documentElement.lang).toBe('en')
    saveLocalePreference('zh')
    expect(document.documentElement.lang).toBe('zh-CN')
    expect(applyDocumentLang('ja', {})).toBe('ja')
  })
})

/** Mutable state source driving `bindPresentationSync`. */
class PresentationState {
  /** Current locale. */
  locale = 'en'
  /** Current theme mode, possibly invalid to exercise normalization. */
  theme: string = 'system'
  /** Subscribers notified by `emit`. */
  readonly listeners = new Set<() => void>()

  /** Adds a listener and returns its remover. */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Notifies all listeners. */
  emit(): void {
    for (const listener of this.listeners) listener()
  }
}

describe('bindPresentationSync', () => {
  it('applies locale and theme, dedupes unchanged state, follows the OS, and heals a removed data-theme', () => {
    /** OS color scheme starting in dark mode. */
    const scheme = new FakeColorScheme(true)
    installColorScheme(scheme)
    /** State source under sync. */
    const state = new PresentationState()
    /** Locales forwarded to the i18n sink. */
    const locales: string[] = []
    /** Change snapshots reported by the controller. */
    const changes: unknown[] = []
    /** Disposer of the sync binding. */
    const stop = bindPresentationSync({
      readLocale: () => state.locale,
      readTheme: () => state.theme as IThemeMode,
      subscribe: state.subscribe,
      i18n: { setLocale: (locale) => locales.push(locale) },
      langMap: { en: 'en-US' },
      onChange: (change) => changes.push(change)
    })
    expect(changes).toEqual([{ locale: 'en', themeMode: 'system', resolvedTheme: 'dark' }])
    expect(document.documentElement.lang).toBe('en-US')
    expect(locales).toEqual(['en'])

    state.emit()
    expect(changes).toHaveLength(1)

    scheme.set(false)
    expect(changes.at(-1)).toEqual({ locale: 'en', themeMode: 'system', resolvedTheme: 'light' })
    expect(document.documentElement.dataset.theme).toBe('light')

    delete document.documentElement.dataset.theme
    state.emit()
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(changes).toHaveLength(3)

    state.theme = 'bogus'
    state.locale = 'zh'
    state.emit()
    expect(changes.at(-1)).toEqual({ locale: 'zh', themeMode: 'dark', resolvedTheme: 'dark' })
    expect(locales).toEqual(['en', 'zh'])

    /** Change count before the OS flips while the theme is not `system`. */
    const before = changes.length
    scheme.set(true)
    expect(changes).toHaveLength(before)

    stop()
    stop()
    expect(state.listeners.size).toBe(0)
    state.locale = 'en'
    scheme.set(false)
    expect(changes).toHaveLength(before)
  })
})
