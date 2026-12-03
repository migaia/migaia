/**
 * Browser tests for `@migaia/part-plugin-dom` platform capabilities: global keyboard shortcuts,
 * theme/locale presentation preferences and sync, and reactive document title synchronization.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Store } from '@migaia/part-runtime'
import {
  applyDocumentLang,
  applyThemeMode,
  bindPresentationSync,
  detectLocalePreference,
  focusElement,
  formatDocumentTitle,
  matchesShortcut,
  parseShortcutCombo,
  readThemePreference,
  registerKeyboardShortcuts,
  resolveThemeMode,
  saveLocalePreference,
  saveThemePreference,
  syncDocumentTitle,
  type IThemeMode
} from '../src/index.ts'

/** Saved initial `document.title` restored after each test. */
const INITIAL_TITLE = document.title
/** Saved initial `<html lang>` restored after each test. */
const INITIAL_LANG = document.documentElement.lang
/** Saved initial `data-theme` restored after each test. */
const INITIAL_THEME = document.documentElement.dataset.theme
/** Saved initial `.dark` class presence restored after each test. */
const INITIAL_DARK = document.documentElement.classList.contains('dark')
/** Saved initial URL restored after each test. */
const INITIAL_URL = window.location.href

afterEach(() => {
  document.title = INITIAL_TITLE
  document.documentElement.lang = INITIAL_LANG
  if (INITIAL_THEME === undefined) delete document.documentElement.dataset.theme
  else document.documentElement.dataset.theme = INITIAL_THEME
  document.documentElement.classList.toggle('dark', INITIAL_DARK)
  window.history.replaceState(null, '', INITIAL_URL)
  localStorage.clear()
})

describe('keyboard shortcut registry and focusElement', () => {
  it('matches cross-platform mod chords, skips plain keys in editable inputs, and disposes cleanly', () => {
    /** Parsed cross-platform Command/Ctrl+K chord. */
    const parsed = parseShortcutCombo('mod+k')
    expect(parsed).toEqual({
      key: 'k',
      mod: true,
      ctrl: false,
      meta: false,
      alt: false,
      shift: false
    })
    expect(matchesShortcut(new KeyboardEvent('keydown', { key: 'K', metaKey: true }), parsed)).toBe(
      true
    )
    expect(matchesShortcut(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }), parsed)).toBe(
      true
    )
    expect(matchesShortcut(new KeyboardEvent('keydown', { key: 'k' }), parsed)).toBe(false)

    /** Recorded shortcut invocations. */
    const hits: string[] = []
    /** Focusable landmark target for F6 shortcut test. */
    const main = document.createElement('main')
    main.tabIndex = -1
    /** Editable input testing `allowInInput` filtering. */
    const input = document.createElement('input')
    document.body.append(main, input)

    /** Disposer removing the registered global shortcuts. */
    const stop = registerKeyboardShortcuts([
      {
        combo: 'mod+k',
        preventDefault: true,
        run: () => {
          hits.push('palette')
        }
      },
      {
        combo: 'Escape',
        run: () => {
          hits.push('escape')
        }
      },
      {
        combo: 'F6',
        preventDefault: true,
        run: () => {
          focusElement('main')
          hits.push('main')
        }
      },
      {
        combo: 'j',
        run: () => {
          hits.push('plain-j')
        }
      }
    ])

    try {
      /** Cmd+K event dispatched while focused inside an input still fires. */
      const modK = new KeyboardEvent('keydown', {
        key: 'k',
        metaKey: true,
        bubbles: true,
        cancelable: true
      })
      input.dispatchEvent(modK)
      expect(modK.defaultPrevented).toBe(true)
      expect(hits).toEqual(['palette'])

      /** Plain `j` inside an input is skipped by default. */
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', bubbles: true }))
      expect(hits).toEqual(['palette'])

      /** Plain `j` outside inputs fires normally. */
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', bubbles: true }))
      expect(hits).toEqual(['palette', 'plain-j'])

      /** Escape and F6 fire and focus `<main>`. */
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F6', cancelable: true }))
      expect(hits).toEqual(['palette', 'plain-j', 'escape', 'main'])
      expect(document.activeElement).toBe(main)
    } finally {
      stop()
      stop()
      main.remove()
      input.remove()
    }

    /** After disposal, no further shortcut callbacks fire. */
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(hits).toEqual(['palette', 'plain-j', 'escape', 'main'])
  })
})

describe('theme and locale presentation helpers', () => {
  it('resolves, applies, and persists theme mode and locale preferences cleanly', () => {
    expect(resolveThemeMode('light')).toBe('light')
    expect(resolveThemeMode('dark')).toBe('dark')
    expect(readThemePreference('demo:theme', 'dark')).toBe('dark')

    /** Persisted light theme applied immediately to documentElement. */
    const applied = saveThemePreference('demo:theme', 'light')
    expect(applied).toBe('light')
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    expect(readThemePreference('demo:theme', 'dark')).toBe('light')

    applyThemeMode('dark')
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(document.documentElement.classList.contains('dark')).toBe(true)

    saveLocalePreference('zh', { storageKeys: ['demo:locale', 'demo:shared-locale'] })
    expect(localStorage.getItem('demo:locale')).toBe('zh')
    expect(localStorage.getItem('demo:shared-locale')).toBe('zh')
    expect(document.documentElement.lang).toBe('zh-CN')

    /** Query parameter override takes precedence over saved storage and updates storage keys. */
    window.history.replaceState(null, '', '/?lang=en')
    const detected = detectLocalePreference({
      supported: ['zh', 'en'] as const,
      defaultLocale: 'zh',
      queryParam: 'lang',
      storageKeys: ['demo:locale', 'demo:shared-locale']
    })
    expect(detected).toBe('en')
    expect(localStorage.getItem('demo:locale')).toBe('en')
    expect(document.documentElement.lang).toBe('en')
    expect(applyDocumentLang('zh')).toBe('zh-CN')
  })

  it('synchronizes i18n locale, html lang, and DOM theme from a subscribable store', () => {
    /** Backing store driving locale and theme mode changes. */
    const store = new Store<{ readonly locale: string; readonly theme: IThemeMode }>({
      locale: 'zh',
      theme: 'dark'
    })
    /** Spy capturing i18n locale updates. */
    const setLocale = vi.fn()
    /** Spy capturing presentation state transitions. */
    const onChange = vi.fn()

    /** Disposer stopping reactive presentation sync. */
    const stop = bindPresentationSync({
      readLocale: () => store.get().locale,
      readTheme: () => store.get().theme,
      subscribe: store.subscribe,
      i18n: { setLocale },
      onChange
    })

    try {
      expect(setLocale).toHaveBeenCalledWith('zh')
      expect(document.documentElement.lang).toBe('zh-CN')
      expect(document.documentElement.dataset.theme).toBe('dark')
      expect(onChange).toHaveBeenCalledTimes(1)

      store.setField('theme', 'light')
      expect(document.documentElement.dataset.theme).toBe('light')
      expect(document.documentElement.classList.contains('dark')).toBe(false)
      expect(setLocale).toHaveBeenCalledTimes(1)
      expect(onChange).toHaveBeenCalledTimes(2)

      store.setField('locale', 'en')
      expect(setLocale).toHaveBeenLastCalledWith('en')
      expect(document.documentElement.lang).toBe('en')
    } finally {
      stop()
    }

    store.setField('locale', 'zh')
    expect(setLocale).toHaveBeenCalledTimes(2)
  })
})

describe('document title formatting and reactive sync', () => {
  it('formats title templates and syncs document.title across store updates, events, and head overwrites', async () => {
    expect(formatDocumentTitle('Orders', '%s (Acme)')).toBe('Orders (Acme)')
    expect(formatDocumentTitle('Orders', 'Acme')).toBe('Orders · Acme')
    expect(formatDocumentTitle('', 'Acme')).toBe('Acme')

    /** Reactive store supplying the active subject and brand. */
    const store = new Store({ subject: 'Workspace', brand: 'Platform' })
    /** Disposer stopping document title sync. */
    const stop = syncDocumentTitle({
      resolve: () => formatDocumentTitle(store.get().subject, store.get().brand),
      subscribe: [store.subscribe],
      events: ['app:navigate'],
      watchHead: true
    })

    try {
      expect(document.title).toBe('Workspace · Platform')

      store.setField('subject', 'Settings')
      expect(document.title).toBe('Settings · Platform')

      /** External overwrite of `document.title` is healed by `watchHead`. */
      document.title = 'Stale Title'
      await vi.waitFor(() => {
        expect(document.title).toBe('Settings · Platform')
      })

      /** Custom navigation event re-runs the title resolver. */
      store.set({ subject: 'Audit', brand: 'Platform' })
      window.dispatchEvent(new Event('app:navigate'))
      expect(document.title).toBe('Audit · Platform')
    } finally {
      stop()
    }
  })
})
