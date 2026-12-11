/**
 * Browser tests for native error normalization and de-duplication, clipboard/scroll platform
 * helpers, and keyboard shortcut parsing, editable filtering and registry lifecycle.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { reportError } from '@migaia/part-runtime'
import {
  DomErrorCode,
  KeyboardShortcutRegistry,
  NativeErrorCapturer,
  copyClipboard,
  focusElement,
  isEditableTarget,
  markNativeErrorReported,
  matchesShortcut,
  parseShortcutCombo,
  readClipboard,
  scrollIntoView,
  scrollWindow
} from '../src/index.ts'

/** Native `navigator.clipboard` descriptor restored after each test. */
const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
/** DOM nodes appended by a test and removed afterwards. */
const appended: Element[] = []

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  if (originalClipboard !== undefined)
    Object.defineProperty(navigator, 'clipboard', originalClipboard)
  for (const node of appended.splice(0)) node.remove()
})

/** Installs a fake clipboard object on `navigator`. */
function installClipboard(clipboard: unknown): void {
  Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true })
}

/** Builds an `error` event carrying `error` and `message`. */
function errorEvent(error: unknown, message = ''): ErrorEvent {
  return new ErrorEvent('error', { error, message, cancelable: true })
}

/** Builds an `unhandledrejection`-shaped event carrying `reason`. */
function rejectionEvent(reason: unknown): Event {
  return Object.assign(new Event('unhandledrejection', { cancelable: true }), { reason })
}

describe('NativeErrorCapturer normalization', () => {
  it('wraps object, primitive and missing error payloads in coded NATIVE_ERROR values', () => {
    /** Event bus standing in for `window`. */
    const bus = new EventTarget()
    /** Errors forwarded by the capturer. */
    const reported: { code?: string; message?: string; cause?: unknown }[] = []
    /** Capturer under test. */
    const capturer = new NativeErrorCapturer({
      target: bus,
      report: (error) => reported.push(error as { code?: string })
    })
    /** Non-Error object thrown by a script. */
    const thrownObject = { weird: true }
    bus.dispatchEvent(errorEvent(thrownObject, 'obj thrown'))
    bus.dispatchEvent(errorEvent(thrownObject, 'again'))
    bus.dispatchEvent(errorEvent(42))
    bus.dispatchEvent(errorEvent(undefined, 'Script message'))
    /** Cross-origin style event without error or message. */
    const opaque = errorEvent(undefined)
    bus.dispatchEvent(opaque)
    expect(reported.map((error) => error.code)).toEqual([
      DomErrorCode.NATIVE_ERROR,
      DomErrorCode.NATIVE_ERROR,
      DomErrorCode.NATIVE_ERROR,
      DomErrorCode.NATIVE_ERROR
    ])
    expect(reported[0]?.cause).toBe(thrownObject)
    expect(reported[0]?.message).toContain('obj thrown')
    expect(reported[1]?.message).toContain('42')
    expect(reported[2]?.message).toContain('Script message')
    expect(reported[3]?.message).toContain('Script error')
    expect(reported[3]?.cause).toBe(opaque)
    capturer.dispose()
  })

  it('reports Error rejections as-is, wraps object and primitive reasons, and dedupes', () => {
    /** Event bus standing in for `window`. */
    const bus = new EventTarget()
    /** Errors forwarded by the capturer. */
    const reported: unknown[] = []
    /** Capturer under test. */
    const capturer = new NativeErrorCapturer({ target: bus, report: (e) => reported.push(e) })
    /** Error rejection forwarded without wrapping. */
    const failure = new Error('rejected')
    /** Non-Error object reason. */
    const reasonObject = { status: 500 }
    bus.dispatchEvent(rejectionEvent(failure))
    bus.dispatchEvent(rejectionEvent(failure))
    bus.dispatchEvent(rejectionEvent(reasonObject))
    bus.dispatchEvent(rejectionEvent('plain'))
    expect(reported[0]).toBe(failure)
    expect(reported[1]).toMatchObject({ code: DomErrorCode.NATIVE_ERROR, cause: reasonObject })
    expect(reported[2]).toMatchObject({
      code: DomErrorCode.NATIVE_ERROR,
      cause: 'plain',
      detail: { nativeSource: 'unhandledrejection' }
    })
    expect(reported).toHaveLength(3)
    capturer.dispose()
    capturer.dispose()
    bus.dispatchEvent(rejectionEvent(new Error('after dispose')))
    expect(reported).toHaveLength(3)
  })

  it('skips errors already reported through the runtime channel or marked by callers', () => {
    /** Event bus standing in for `window`. */
    const bus = new EventTarget()
    /** Errors forwarded by the capturer. */
    const reported: unknown[] = []
    /** Capturer under test. */
    const capturer = new NativeErrorCapturer({ target: bus, report: (e) => reported.push(e) })
    /** Error first reported by a runtime chain. */
    const runtimeError = new Error('runtime')
    reportError(runtimeError)
    reportError('primitive is ignored by the dedupe set')
    /** Error marked as handled by the caller. */
    const marked = new Error('marked')
    markNativeErrorReported(marked)
    markNativeErrorReported(null)
    bus.dispatchEvent(errorEvent(runtimeError))
    bus.dispatchEvent(rejectionEvent(marked))
    expect(reported).toEqual([])
    capturer.dispose()
  })
})

describe('clipboard and scroll helpers', () => {
  it('throws CLIPBOARD_WRITE_FAILED when the API is missing or the write rejects', async () => {
    installClipboard(undefined)
    await expect(copyClipboard('x')).rejects.toMatchObject({
      code: DomErrorCode.CLIPBOARD_WRITE_FAILED
    })
    installClipboard({
      writeText: async () => {
        throw 'denied'
      }
    })
    await expect(copyClipboard('x')).rejects.toMatchObject({
      code: DomErrorCode.CLIPBOARD_WRITE_FAILED,
      cause: 'denied'
    })
  })

  it('reads native text, falls back to the last write on empty or failed reads', async () => {
    /** Text held by the fake system clipboard. */
    let systemText = ''
    installClipboard({
      writeText: async (text: string) => {
        systemText = text
      },
      readText: async () => systemText
    })
    await copyClipboard('memo')
    expect(await readClipboard()).toBe('memo')
    systemText = ''
    expect(await readClipboard()).toBe('memo')
    installClipboard({
      readText: async () => {
        throw new Error('blocked')
      }
    })
    expect(await readClipboard()).toBe('memo')
    installClipboard(undefined)
    expect(await readClipboard()).toBe('memo')
  })

  it('scrolls the window with default behavior and is a no-op without scrollTo', () => {
    /** Spy capturing `window.scrollTo` options. */
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    scrollWindow({ top: 10 })
    expect(scrollTo).toHaveBeenCalledWith({ top: 10, left: undefined, behavior: 'auto' })
    vi.stubGlobal('scrollTo', undefined)
    expect(() => scrollWindow({ top: 5, behavior: 'smooth' })).not.toThrow()
  })

  it('resolves targets by element, data-node id and selector, and warns only when asked', () => {
    /** Element carrying a generated `data-node` marker. */
    const node = document.createElement('div')
    node.setAttribute('data-node', 'card:1')
    /** Element reachable only by CSS selector. */
    const classed = document.createElement('section')
    classed.className = 'only-by-selector'
    document.body.append(node, classed)
    appended.push(node, classed)
    /** Spy on native `scrollIntoView` calls. */
    const native = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {})
    /** Spy on the missing-target warning. */
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    expect(scrollIntoView(node, { behavior: 'smooth', inline: 'start' })).toBe(true)
    expect(native).toHaveBeenLastCalledWith({
      behavior: 'smooth',
      block: 'nearest',
      inline: 'start'
    })
    expect(scrollIntoView('card:1')).toBe(true)
    expect(scrollIntoView('.only-by-selector')).toBe(true)
    expect(native).toHaveBeenCalledTimes(3)

    expect(scrollIntoView('[[invalid', { warnMissing: false })).toBe(false)
    expect(scrollIntoView('', { warnMissing: false })).toBe(false)
    expect(warn).not.toHaveBeenCalled()
    expect(scrollIntoView(null)).toBe(false)
    expect(warn).toHaveBeenCalledWith('scrollIntoView: target "element" was not found')
  })
})

describe('keyboard shortcuts', () => {
  it('parses modifier aliases and normalizes esc/space key names', () => {
    expect(parseShortcutCombo('CmdOrCtrl+Control+Command+Option+Shift+Esc')).toEqual({
      key: 'escape',
      mod: true,
      ctrl: true,
      meta: true,
      alt: true,
      shift: true
    })
    expect(parseShortcutCombo('meta + space').key).toBe(' ')
    expect(parseShortcutCombo('cmd+Spacebar')).toMatchObject({ key: ' ', meta: true })
    expect(parseShortcutCombo('ctrl+').key).toBe('')
  })

  it('requires exact ctrl/meta/alt/shift state and never matches an empty key', () => {
    /** Ctrl+Alt+P without a mod alias. */
    const parsed = parseShortcutCombo('ctrl+alt+p')
    expect(
      matchesShortcut(
        new KeyboardEvent('keydown', { key: 'p', ctrlKey: true, altKey: true }),
        parsed
      )
    ).toBe(true)
    expect(
      matchesShortcut(
        new KeyboardEvent('keydown', { key: 'p', ctrlKey: true, altKey: true, metaKey: true }),
        parsed
      )
    ).toBe(false)
    expect(matchesShortcut(new KeyboardEvent('keydown', { key: 'p', altKey: true }), parsed)).toBe(
      false
    )
    expect(matchesShortcut(new KeyboardEvent('keydown', { key: 'p', ctrlKey: true }), parsed)).toBe(
      false
    )
    expect(
      matchesShortcut(
        new KeyboardEvent('keydown', { key: 'p', ctrlKey: true, altKey: true, shiftKey: true }),
        parsed
      )
    ).toBe(false)
    expect(
      matchesShortcut(new KeyboardEvent('keydown', { key: 'x' }), parseShortcutCombo('shift+'))
    ).toBe(false)
  })

  it('detects editable targets including contentEditable and rejects non-objects', () => {
    expect(isEditableTarget(null)).toBe(false)
    expect(isEditableTarget({ isContentEditable: true } as unknown as EventTarget)).toBe(true)
    expect(isEditableTarget(document.createElement('textarea'))).toBe(true)
    expect(isEditableTarget(document.createElement('select'))).toBe(true)
    expect(isEditableTarget(new EventTarget())).toBe(false)
  })

  it('lets function keys and alt chords fire inside inputs, stops propagation, and re-targets on attach', () => {
    /** First target the registry attaches to. */
    const first = new EventTarget()
    /** Second target replacing the first. */
    const second = document.createElement('div')
    /** Editable input used as the event origin. */
    const input = document.createElement('input')
    second.append(input)
    document.body.append(second)
    appended.push(second)
    /** Handled combos in order. */
    const hits: string[] = []
    /** Registry under test. */
    const registry = new KeyboardShortcutRegistry()
    registry.register({ combo: 'F2', run: () => hits.push('f2') })
    registry.register({ combo: 'alt+n', stopPropagation: true, run: () => hits.push('alt+n') })
    /** Disposer for a binding removed before dispatch. */
    const removeQ = registry.register({ combo: 'q', run: () => hits.push('q') })
    registry.register({ combo: 'w', allowInInput: true, run: () => hits.push('w') })
    removeQ()
    removeQ()
    registry.attach(first)
    /** Disposer returned by re-attaching to a new target. */
    const dispose = registry.attach(second)
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2' }))
    expect(hits).toEqual([])

    /** Outer listener proving propagation stopped for the alt chord. */
    const outer = vi.fn()
    document.body.addEventListener('keydown', outer)
    try {
      for (const init of [
        { key: 'F2' },
        { key: 'n', altKey: true },
        { key: 'q' },
        { key: 'w' },
        { key: 'e' }
      ]) {
        input.dispatchEvent(new KeyboardEvent('keydown', { ...init, bubbles: true }))
      }
    } finally {
      document.body.removeEventListener('keydown', outer)
    }
    expect(hits).toEqual(['f2', 'alt+n', 'w'])
    expect(outer).toHaveBeenCalledTimes(4)

    dispose()
    dispose()
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true }))
    expect(hits).toHaveLength(3)
  })

  it('focuses a matched element inside a root and reports misses', () => {
    /** Container scoping the lookup. */
    const root = document.createElement('div')
    /** Focusable button. */
    const button = document.createElement('button')
    button.className = 'target'
    root.append(button)
    document.body.append(root)
    appended.push(root)
    expect(focusElement('.target', root)).toBe(true)
    expect(document.activeElement).toBe(button)
    expect(focusElement('.missing')).toBe(false)
  })
})
