import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { page } from 'vitest/browser'
import { Store } from '@migaia/part-runtime'
import { registerErrorSink, reportAppError } from '@migaia/part-runtime/shell'
import {
  DomErrorCode,
  ERROR_SOURCE,
  WindowRegistry,
  copyClipboard,
  readClipboard,
  scrollIntoView,
  useEnv,
  watchMediaQuery,
  type IMediaQueryDetail
} from '../src/index.ts'
import { mountReact, type IMountedTestRoot } from './helpers/react-mount.ts'

/** Active mounted React roots cleaned up after each test. */
const mountedRoots: IMountedTestRoot[] = []

/** Saved native `navigator.clipboard` descriptor restored after each test. */
const originalClipboardDesc = Object.getOwnPropertyDescriptor(navigator, 'clipboard')

/** Restores `navigator.clipboard` to its native state. */
function restoreClipboard(): void {
  if (originalClipboardDesc !== undefined) {
    Object.defineProperty(navigator, 'clipboard', originalClipboardDesc)
  } else {
    delete (navigator as unknown as { clipboard?: Clipboard }).clipboard
  }
}

afterEach(async () => {
  restoreClipboard()
  vi.restoreAllMocks()
  await page.viewport(800, 600)
  while (mountedRoots.length > 0) {
    /** Most recently mounted React root handle. */
    const root = mountedRoots.pop()
    if (root !== undefined) await root.unmount()
  }
})

/** Component displaying the reactive `media:(max-width: 600px)` match state. */
function ResponsiveMediaBadge() {
  /** True when the browser viewport width is at most 600px. */
  const isCompact = useEnv<boolean>('media:(max-width: 600px)')
  return <div data-testid="media-badge">{isCompact ? 'compact' : 'wide'}</div>
}

/** Fake popup window handle used to assert `open`, `navigate`, and `close` calls deterministically. */
type IFakePopupWindow = {
  opener: unknown
  closed: boolean
  readonly replacedUrls: string[]
  readonly location: { replace: (url: string) => void }
  readonly close: () => void
}

/** Creates a controllable fake popup `Window` for `window.open` stubbing. */
function createFakePopup(): IFakePopupWindow {
  /** History of URLs passed to `location.replace`. */
  const replacedUrls: string[] = []
  /** Mutable popup state handle. */
  const popup: IFakePopupWindow = {
    opener: window,
    closed: false,
    replacedUrls,
    location: {
      replace(url: string) {
        replacedUrls.push(url)
      }
    },
    close() {
      popup.closed = true
    }
  }
  return popup
}

describe('browser native APIs: clipboard, scrollIntoView, media queries, and window handles', () => {
  it('writes to clipboard on permission grant and routes permission failure to error outlet without undoing prior steps', async () => {
    /** In-memory backing buffer for the mocked granted Clipboard API. */
    let stored = ''
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: vi.fn(async (text: string) => {
          stored = text
        }),
        readText: vi.fn(async () => stored)
      }
    })

    expect(await copyClipboard('SKU-9001')).toBe(true)
    expect(await readClipboard()).toBe('SKU-9001')

    /** Denied clipboard permission fails the step and routes error to the registered outlet sink. */
    const deniedError = new DOMException('Write permission denied', 'NotAllowedError')
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: vi.fn(async () => {
          throw deniedError
        })
      }
    })

    /** Store proving steps executed before clipboard failure remain committed. */
    const chainStore = new Store({ stepOneDone: false })
    /** Reported errors collected by the shell error sink. */
    const reported: unknown[] = []
    /** Unsubscribe handle for the temporary error sink. */
    const offSink = registerErrorSink((err) => reported.push(err))
    try {
      chainStore.setField('stepOneDone', true)
      await copyClipboard('secret-code')
    } catch (error) {
      reportAppError(error)
    } finally {
      offSink()
    }

    expect(chainStore.get().stepOneDone).toBe(true)
    expect(reported).toHaveLength(1)
    /** Coded DOM clipboard failure received by the error outlet. */
    const received = reported[0] as Error & {
      readonly source?: string
      readonly code?: string
      readonly cause?: unknown
    }
    expect(received.source).toBe(ERROR_SOURCE)
    expect(received.code).toBe(DomErrorCode.CLIPBOARD_WRITE_FAILED)
    expect(received.cause).toBe(deniedError)
  })

  it('scrolls a target element into view and warns without throwing when target is missing', () => {
    /** Scrollable container with a tall spacer and target anchor below the fold. */
    const scroller = document.createElement('div')
    scroller.style.height = '120px'
    scroller.style.overflowY = 'auto'
    /** Top spacer pushing the target below the visible viewport. */
    const spacer = document.createElement('div')
    spacer.style.height = '600px'
    /** Target element resolved by id. */
    const target = document.createElement('div')
    target.id = 'scroll-target-item'
    target.style.height = '40px'
    scroller.append(spacer, target)
    document.body.appendChild(scroller)

    /** Spy confirming native `scrollIntoView` executes on the resolved element. */
    const scrollSpy = vi.spyOn(target, 'scrollIntoView')
    expect(scroller.scrollTop).toBe(0)
    expect(scrollIntoView('scroll-target-item', { block: 'start' })).toBe(true)
    expect(scrollSpy).toHaveBeenCalledTimes(1)
    expect(scroller.scrollTop).toBeGreaterThan(0)

    /** Missing target performs a no-op and emits a dev warning. */
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(scrollIntoView('does-not-exist')).toBe(false)
    expect(warnSpy).toHaveBeenCalledTimes(1)

    scroller.remove()
  })

  it('updates media bindings reactively when the browser viewport width crosses the breakpoint', async () => {
    await page.viewport(800, 600)
    /** Recorded `watchMediaQuery` change notifications. */
    const transitions: IMediaQueryDetail[] = []
    /** Cleanup callback for the direct media watcher. */
    const stopWatch = watchMediaQuery('(max-width: 600px)', (detail) => transitions.push(detail))

    /** Mounted React badge bound to `useEnv('media:(max-width: 600px)')`. */
    const mounted = await mountReact(<ResponsiveMediaBadge />)
    mountedRoots.push(mounted)
    expect(mounted.container.querySelector('[data-testid="media-badge"]')?.textContent).toBe('wide')

    await act(async () => {
      await page.viewport(500, 600)
      await new Promise((resolve) => setTimeout(resolve, 40))
    })
    expect(mounted.container.querySelector('[data-testid="media-badge"]')?.textContent).toBe(
      'compact'
    )
    expect(transitions.some((item) => item.matches === true)).toBe(true)

    await act(async () => {
      await page.viewport(800, 600)
      await new Promise((resolve) => setTimeout(resolve, 40))
    })
    expect(mounted.container.querySelector('[data-testid="media-badge"]')?.textContent).toBe('wide')
    expect(transitions[transitions.length - 1]?.matches).toBe(false)

    stopWatch()
  })

  it('opens, navigates, and idempotently closes tracked windows and enforces coded error contracts', () => {
    /** Fake popup returned by stubbed `window.open`. */
    const popup = createFakePopup()
    /** Spy over native `window.open`. */
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window)
    /** Isolated window handle registry. */
    const registry = new WindowRegistry()

    /** Open blank window with default `_blank` noopener semantics. */
    const { window: handle } = registry.open({
      target: '_blank',
      window: { popup: true, width: 640 }
    })
    expect(typeof handle).toBe('string')
    expect(openSpy).toHaveBeenCalledWith('about:blank', '_blank', 'popup=yes,width=640')
    expect(popup.opener).toBeNull()
    expect(registry.has(handle)).toBe(true)

    /** Navigate tracked window via `location.replace`. */
    registry.navigate({ window: handle, href: 'https://example.com/editor' })
    expect(popup.replacedUrls).toEqual(['https://example.com/editor'])

    /** Close tracked window and confirm second close is idempotent. */
    registry.close({ window: handle })
    expect(popup.closed).toBe(true)
    expect(registry.has(handle)).toBe(false)
    expect(() => registry.close({ window: handle })).not.toThrow()

    /** Navigating an unknown handle rejects with `WINDOW_UNKNOWN`. */
    let unknownErr: unknown
    try {
      registry.navigate({ window: handle, to: '/home' })
    } catch (error) {
      unknownErr = error
    }
    expect((unknownErr as { readonly code?: string })?.code).toBe(DomErrorCode.WINDOW_UNKNOWN)

    /** Navigating a user-closed window rejects with `WINDOW_CLOSED` and evicts the handle. */
    const popup2 = createFakePopup()
    openSpy.mockReturnValue(popup2 as unknown as Window)
    const { window: handle2 } = registry.open()
    popup2.closed = true
    let closedErr: unknown
    try {
      registry.navigate({ window: handle2, to: '/orders' })
    } catch (error) {
      closedErr = error
    }
    expect((closedErr as { readonly code?: string })?.code).toBe(DomErrorCode.WINDOW_CLOSED)
    expect(registry.has(handle2)).toBe(false)

    /** Non-http(s) external href rejects with `WINDOW_TARGET_INVALID`. */
    let invalidTargetErr: unknown
    try {
      registry.open({ href: 'javascript:alert(1)' })
    } catch (error) {
      invalidTargetErr = error
    }
    expect((invalidTargetErr as { readonly code?: string })?.code).toBe(
      DomErrorCode.WINDOW_TARGET_INVALID
    )

    /** Missing user activation or blocked popup rejects with `WINDOW_BLOCKED`. */
    let activationErr: unknown
    try {
      registry.open({ userActivation: false })
    } catch (error) {
      activationErr = error
    }
    expect((activationErr as { readonly code?: string; readonly reason?: string })?.code).toBe(
      DomErrorCode.WINDOW_BLOCKED
    )
    expect((activationErr as { readonly reason?: string })?.reason).toBe('activation')

    openSpy.mockReturnValue(null)
    let popupBlockedErr: unknown
    try {
      registry.open()
    } catch (error) {
      popupBlockedErr = error
    }
    expect((popupBlockedErr as { readonly code?: string; readonly reason?: string })?.code).toBe(
      DomErrorCode.WINDOW_BLOCKED
    )
    expect((popupBlockedErr as { readonly reason?: string })?.reason).toBe('popup')
  })
})
