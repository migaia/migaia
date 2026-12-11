/**
 * Browser tests for `EnvRuntime` key reads, refresh/listener lifecycle and media channels, the
 * `beforeunload` leave prompt, and `WindowRegistry` target validation, feature strings and
 * handles.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DomErrorCode,
  EnvRuntime,
  WindowRegistry,
  attachLeavePrompt,
  closeWindow,
  hasUserActivation,
  navigateWindow,
  openWindow
} from '../src/index.ts'

/** Initial document title restored after each test. */
const INITIAL_TITLE = document.title

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.title = INITIAL_TITLE
})

/** Controllable `MediaQueryList` stand-in. */
class FakeMediaQueryList extends EventTarget {
  /** Current match state. */
  matches = false

  /** Changes the match state and fires `change`. */
  set(matches: boolean): void {
    this.matches = matches
    this.dispatchEvent(new Event('change'))
  }
}

describe('EnvRuntime', () => {
  it('reads every named key from the live snapshot and returns undefined for unknown keys', () => {
    /** Runtime under test. */
    const env = new EnvRuntime()
    /** Snapshot captured at construction. */
    const snap = env.getSnapshot()
    expect(env.get('viewport')).toBe(snap.viewport)
    expect(env.get('viewport.width')).toBe(window.innerWidth)
    expect(env.get('viewport.height')).toBe(window.innerHeight)
    expect(env.get('prefersDark')).toBe(snap.prefersDark)
    expect(env.get('reducedMotion')).toBe(snap.reducedMotion)
    expect(env.get('online')).toBe(navigator.onLine)
    expect(env.get('visible')).toBe(snap.visible)
    expect(env.get('focused')).toBe(snap.focused)
    expect(env.get('title')).toBe(document.title)
    expect(env.get('scrollX')).toBe(window.scrollX)
    expect(env.get('scrollY')).toBe(window.scrollY)
    expect(env.get('nope')).toBeUndefined()
  })

  it('notifies on title changes only, refreshes on window events, and detaches with the last listener', () => {
    /** Runtime under test. */
    const env = new EnvRuntime()
    /** Snapshot change notifications. */
    let calls = 0
    /** Unsubscribe handle of the snapshot listener. */
    const off = env.subscribe(() => {
      calls += 1
    })
    env.setTitle('Env title')
    expect(document.title).toBe('Env title')
    expect(env.get('title')).toBe('Env title')
    expect(calls).toBe(1)
    env.setTitle('Env title')
    expect(calls).toBe(1)

    /** Viewport object before an unrelated refresh. */
    const viewport = env.getSnapshot().viewport
    window.dispatchEvent(new Event('resize'))
    expect(calls).toBe(1)
    document.title = 'Changed elsewhere'
    window.dispatchEvent(new Event('focus'))
    expect(calls).toBe(2)
    expect(env.getSnapshot().viewport).toBe(viewport)

    off()
    document.title = 'After detach'
    window.dispatchEvent(new Event('blur'))
    expect(calls).toBe(2)
  })

  it('shares one media channel per query and detaches its change listener after the last unsubscribe', () => {
    /** Fake media query list returned by `matchMedia`. */
    const mql = new FakeMediaQueryList()
    vi.stubGlobal('matchMedia', () => mql)
    /** Runtime under test. */
    const env = new EnvRuntime()
    expect(env.get('media:(min-width: 1px)')).toBe(false)
    /** Notifications for the first subscriber. */
    const first = vi.fn()
    /** Notifications for the second subscriber. */
    const second = vi.fn()
    /** Unsubscribe handle of the first subscriber. */
    const offFirst = env.subscribeMedia('(min-width: 1px)', first)
    /** Unsubscribe handle of the second subscriber. */
    const offSecond = env.subscribeMedia('(min-width: 1px)', second)
    mql.set(true)
    expect(env.media('(min-width: 1px)')).toBe(true)
    expect([first.mock.calls.length, second.mock.calls.length]).toEqual([1, 1])
    offFirst()
    mql.set(false)
    expect([first.mock.calls.length, second.mock.calls.length]).toEqual([1, 2])
    offSecond()
    mql.set(true)
    expect(second).toHaveBeenCalledTimes(2)
  })

  it('reports false for media queries when matchMedia is unavailable', () => {
    vi.stubGlobal('matchMedia', undefined)
    /** Runtime under test. */
    const env = new EnvRuntime()
    expect(env.media('(min-width: 1px)')).toBe(false)
    /** Unsubscribe handle of a listener on an unsupported query. */
    const off = env.subscribeMedia('(min-width: 1px)', () => {})
    off()
    /** Unsubscribe handle of a snapshot listener without media support. */
    const offSnap = env.subscribe(() => {})
    offSnap()
  })
})

describe('attachLeavePrompt', () => {
  it('prevents unload only while armed and stops after dispose', () => {
    /** Mutable armed flag read by the predicate. */
    let armed = false
    /** Disposer of the guard. */
    const dispose = attachLeavePrompt(() => armed, 'Unsaved!')
    /** First unload attempt while disarmed. */
    const idle = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(idle)
    expect(idle.defaultPrevented).toBe(false)
    armed = true
    /** Second unload attempt while armed. */
    const guarded = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(guarded)
    expect(guarded.defaultPrevented).toBe(true)
    dispose()
    dispose()
    /** Unload attempt after dispose. */
    const released = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(released)
    expect(released.defaultPrevented).toBe(false)
  })
})

/** Fake popup window handle recording navigation and close calls. */
type IFakePopup = {
  opener: unknown
  closed: boolean
  readonly location: { readonly replace: (url: string) => void }
  readonly close: () => void
}

/** Builds a fake popup with spies for `location.replace` and `close`. */
function fakePopup(): IFakePopup {
  return { opener: {}, closed: false, location: { replace: vi.fn() }, close: vi.fn() }
}

describe('WindowRegistry', () => {
  it('validates internal and external targets', () => {
    /** Registry under test. */
    const registry = new WindowRegistry()
    for (const options of [
      { to: 'relative' },
      { to: '//evil.example' },
      { href: 'not a url' },
      { href: 'javascript:alert(1)' }
    ]) {
      expect(() => registry.open(options)).toThrow(
        expect.objectContaining({ code: DomErrorCode.WINDOW_TARGET_INVALID })
      )
    }
  })

  it('opens about:blank with rounded features and keeps opener for named targets', () => {
    /** Popup returned by the stubbed `window.open`. */
    const popup = fakePopup()
    /** Spy capturing `window.open` arguments. */
    const open = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window)
    /** Registry under test. */
    const registry = new WindowRegistry()
    /** Handle of the opened window. */
    const { window: handle } = registry.open({
      target: 'report',
      window: {
        popup: true,
        width: 300.4,
        height: 200.6,
        left: 10.2,
        top: 20.8,
        noopener: true,
        noreferrer: true
      }
    })
    expect(open).toHaveBeenCalledWith(
      'about:blank',
      'report',
      'popup=yes,width=300,height=201,left=10,top=21'
    )
    expect(popup.opener).toBeNull()

    /** Second popup opened to a named target without noopener. */
    const named = fakePopup()
    open.mockReturnValue(named as unknown as Window)
    registry.open({ href: 'https://example.com/a', target: 'side' })
    expect(open).toHaveBeenLastCalledWith('https://example.com/a', 'side', '')
    expect(named.opener).toEqual({})
    expect(registry.size()).toBe(2)
    expect(registry.has(handle)).toBe(true)
    registry.clear()
    expect(registry.size()).toBe(0)
  })

  it('throws WINDOW_BLOCKED for popups, missing window.open, and missing activation', () => {
    /** Registry under test. */
    const registry = new WindowRegistry()
    vi.spyOn(window, 'open').mockReturnValue(null)
    expect(() => registry.open()).toThrow(expect.objectContaining({ reason: 'popup' }))
    expect(() => registry.open({ userActivation: false })).toThrow(
      expect.objectContaining({ code: DomErrorCode.WINDOW_BLOCKED, reason: 'activation' })
    )
    vi.stubGlobal('open', undefined)
    expect(() => registry.open({ to: '/x' })).toThrow(
      expect.objectContaining({ reason: 'unavailable' })
    )
  })

  it('tolerates a read-only opener', () => {
    /** Popup whose `opener` setter throws. */
    const locked = {
      closed: false,
      location: { replace: vi.fn() },
      close: vi.fn(),
      get opener(): unknown {
        return {}
      },
      set opener(_value: unknown) {
        throw new Error('read-only')
      }
    }
    vi.spyOn(window, 'open').mockReturnValue(locked as unknown as Window)
    expect(new WindowRegistry().open().window).toMatch(/^win-/)
  })

  it('navigates and closes through the default registry and rejects unknown or closed handles', () => {
    /** Popup returned by the stubbed `window.open`. */
    const popup = fakePopup()
    vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window)
    /** Handle on the default registry. */
    const { window: handle } = openWindow({ to: '/start' })
    navigateWindow({ window: handle, to: '/next' })
    expect(popup.location.replace).toHaveBeenCalledWith('/next')
    expect(() => navigateWindow({ window: 'win-missing', to: '/x' })).toThrow(
      expect.objectContaining({ code: DomErrorCode.WINDOW_UNKNOWN })
    )
    popup.closed = true
    expect(() => navigateWindow({ window: handle, href: 'https://example.com' })).toThrow(
      expect.objectContaining({ code: DomErrorCode.WINDOW_CLOSED })
    )
    expect(() => navigateWindow({ window: handle, to: '/again' })).toThrow(
      expect.objectContaining({ code: DomErrorCode.WINDOW_UNKNOWN })
    )

    /** Second popup closed through the helper. */
    const other = fakePopup()
    vi.spyOn(window, 'open').mockReturnValue(other as unknown as Window)
    /** Handle of the second popup. */
    const second = openWindow().window
    closeWindow({ window: second })
    closeWindow({ window: second })
    expect(other.close).toHaveBeenCalledTimes(1)
  })

  it('reads user activation state from navigator.userActivation', () => {
    expect(typeof hasUserActivation()).toBe('boolean')
    /** Native `navigator.userActivation` descriptor. */
    const original = Object.getOwnPropertyDescriptor(Navigator.prototype, 'userActivation')
    Object.defineProperty(navigator, 'userActivation', { value: undefined, configurable: true })
    try {
      expect(hasUserActivation()).toBe(true)
      Object.defineProperty(navigator, 'userActivation', {
        value: { isActive: true },
        configurable: true
      })
      expect(hasUserActivation()).toBe(true)
    } finally {
      delete (navigator as { userActivation?: unknown }).userActivation
    }
    expect(original).toBeDefined()
  })
})
