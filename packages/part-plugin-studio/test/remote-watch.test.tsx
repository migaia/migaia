/**
 * `studio:remote-watch` emits `check` every `intervalMs` and when the window regains focus, so the
 * editor can look for edits another author (an agent) made. It skips ticks while the page is
 * hidden, renders nothing, and stops once unmounted. Metadata cannot run a timer, so this is a
 * declared escape leaf.
 */
import { act, createElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import watchPart, { RemoteWatch } from '../src/parts/remote-watch/index.tsx'
import { mounted, mountWindow, unmountWindow } from './jsdom-window.ts'

afterEach(() => {
  unmountWindow()
  vi.useRealTimers()
})

describe('remote watch', () => {
  it('declares an escape and only the check event', () => {
    /** Part metadata as declared. */
    const meta = watchPart as unknown as {
      readonly escape?: { readonly kind: string }
      readonly events: readonly string[]
    }
    expect([meta.escape?.kind, meta.events]).toEqual(['third-party', ['check']])
  })

  it('checks on each interval and on focus while mounted, not while hidden', async () => {
    vi.useFakeTimers()
    /** Events the part emitted. */
    const events: unknown[] = []
    const win = mountWindow()
    const { createRoot } = await import('react-dom/client')
    /** Mount point. */
    const host = win.document.getElementById('root') as HTMLElement
    mounted.root = createRoot(host)
    act(() =>
      mounted.root?.render(
        createElement(RemoteWatch, { intervalMs: 1000, onCheck: (detail) => events.push(detail) })
      )
    )
    act(() => vi.advanceTimersByTime(2000))
    act(() => win.dispatchEvent(new win.Event('focus')))
    /** Checks before the page was hidden. */
    const visibleCount = events.length
    Object.defineProperty(win.document, 'visibilityState', { value: 'hidden', configurable: true })
    act(() => vi.advanceTimersByTime(3000))
    /** Checks while the page was hidden. */
    const hiddenCount = events.length - visibleCount
    /** Markup the part rendered. */
    const html = host.innerHTML
    Object.defineProperty(win.document, 'visibilityState', { value: 'visible', configurable: true })
    act(() => mounted.root?.render(createElement('div')))
    act(() => vi.advanceTimersByTime(3000))
    expect([html, visibleCount, hiddenCount, events.length]).toEqual(['', 3, 0, 3])
    expect(events[0]).toEqual({ action: 'check' })
  })
})
