/**
 * Browser tests for the shared `ObserverPool` subscriptions and the `waitSchedule` /
 * `runTransitionWork` scheduling slots, including the fallbacks used when a native API is missing.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { page } from 'vitest/browser'
import {
  ObserverPool,
  registerTransitionRunner,
  runTransitionWork,
  waitSchedule
} from '../src/index.ts'

/** DOM nodes appended by a test and removed afterwards. */
const appended: Element[] = []

afterEach(async () => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  for (const node of appended.splice(0)) node.remove()
  await page.viewport(800, 600)
})

/** Native `MessageChannel` subclass counting constructions made by the yield fallback. */
class CountingChannel extends MessageChannel {
  /** Number of channels constructed since the last reset. */
  static created = 0

  /** Creates a native channel and increments `created`. */
  constructor() {
    super()
    CountingChannel.created += 1
  }
}

/** Appends a fixed-size box to `document.body` and tracks it for cleanup. */
function appendBox(width: number, height: number): HTMLDivElement {
  /** Box element observed by the test. */
  const box = document.createElement('div')
  box.style.width = `${width}px`
  box.style.height = `${height}px`
  document.body.append(box)
  appended.push(box)
  return box
}

/** Resolves `resolve` on the next animation frame. */
function resolveOnNextFrame(resolve: () => void): void {
  requestAnimationFrame(() => resolve())
}

/** Polls `check` on animation frames until it returns true or `timeoutMs` elapses. */
async function waitUntil(check: () => boolean, timeoutMs = 2000): Promise<void> {
  /** Absolute deadline in `performance.now()` milliseconds. */
  const deadline = performance.now() + timeoutMs
  while (!check()) {
    if (performance.now() > deadline) throw new Error('waitUntil timed out')
    await new Promise<void>(resolveOnNextFrame)
  }
}

describe('ObserverPool window and media sources', () => {
  it('reports viewport size on window resize and stops after dispose', () => {
    /** Pool under test. */
    const pool = new ObserverPool()
    /** Received resize payloads. */
    const seen: unknown[] = []
    /** Disposer for the window resize subscription. */
    const stop = pool.observe(null, 'window-resize', (detail) => seen.push(detail))
    window.dispatchEvent(new Event('resize'))
    expect(seen).toEqual([{ width: window.innerWidth, height: window.innerHeight }])
    stop()
    window.dispatchEvent(new Event('resize'))
    expect(seen).toHaveLength(1)
  })

  it('reports scroll offsets on window scroll and stops after dispose', () => {
    /** Pool under test. */
    const pool = new ObserverPool()
    /** Received scroll payloads. */
    const seen: unknown[] = []
    /** Disposer for the window scroll subscription. */
    const stop = pool.observe(null, 'window-scroll', (detail) => seen.push(detail))
    window.dispatchEvent(new Event('scroll'))
    expect(seen).toEqual([{ scrollX: window.scrollX, scrollY: window.scrollY }])
    stop()
    window.dispatchEvent(new Event('scroll'))
    expect(seen).toHaveLength(1)
  })

  it('forwards media query changes for the configured query', async () => {
    /** Pool under test. */
    const pool = new ObserverPool()
    /** Received media query payloads. */
    const seen: { matches?: boolean }[] = []
    /** Disposer for the media query subscription. */
    const stop = pool.observe(
      null,
      'media-query',
      (detail) => seen.push(detail as { matches?: boolean }),
      { query: '(max-width: 600px)' }
    )
    await page.viewport(500, 600)
    await waitUntil(() => seen.length > 0)
    expect(seen.at(-1)?.matches).toBe(true)
    stop()
  })

  it('returns a no-op disposer when an element source has no element', () => {
    /** Pool under test. */
    const pool = new ObserverPool()
    /** Listener that must never run. */
    const listener = vi.fn()
    for (const source of ['resize', 'mutate', 'visible'] as const) {
      /** Disposer returned for a missing element. */
      const stop = pool.observe(null, source, listener)
      expect(typeof stop).toBe('function')
      stop()
    }
    expect(listener).not.toHaveBeenCalled()
  })
})

describe('ObserverPool element sources', () => {
  it('shares one ResizeObserver per element and unobserves after the last listener leaves', async () => {
    /** Pool under test. */
    const pool = new ObserverPool()
    /** Observed element. */
    const box = appendBox(40, 30)
    /** Payloads seen by the first listener. */
    const first: unknown[] = []
    /** Payloads seen by the second listener. */
    const second: unknown[] = []
    /** Disposer of the first listener. */
    const stopFirst = pool.observe(box, 'resize', (detail) => first.push(detail))
    /** Disposer of the second listener. */
    const stopSecond = pool.observe(box, 'resize', (detail) => second.push(detail))
    await waitUntil(() => first.length > 0 && second.length > 0)
    expect(first[0]).toEqual({ width: 40, height: 30 })
    expect(second[0]).toEqual({ width: 40, height: 30 })

    stopFirst()
    box.style.width = '70px'
    await waitUntil(() => second.length > 1)
    expect(second.at(-1)).toEqual({ width: 70, height: 30 })
    expect(first).toHaveLength(1)

    stopSecond()
    /** Count of second-listener calls before the final resize. */
    const before = second.length
    box.style.width = '90px'
    await new Promise<void>((resolve) => setTimeout(resolve, 50))
    expect(second).toHaveLength(before)
  })

  it('reports mutation batch counts until disposed', async () => {
    /** Pool under test. */
    const pool = new ObserverPool()
    /** Observed element. */
    const box = appendBox(10, 10)
    /** Received mutation payloads. */
    const seen: unknown[] = []
    /** Disposer for the mutation subscription. */
    const stop = pool.observe(box, 'mutate', (detail) => seen.push(detail))
    box.append(document.createElement('span'))
    box.setAttribute('data-state', 'changed')
    await waitUntil(() => seen.length > 0)
    expect(seen[0]).toEqual({ count: 2 })
    stop()
    box.append(document.createElement('span'))
    await Promise.resolve()
    expect(seen).toHaveLength(1)
  })

  it('returns a no-op disposer when MutationObserver or IntersectionObserver is missing', () => {
    vi.stubGlobal('MutationObserver', undefined)
    vi.stubGlobal('IntersectionObserver', undefined)
    /** Pool under test. */
    const pool = new ObserverPool()
    /** Observed element. */
    const box = appendBox(10, 10)
    /** Listener that must never run. */
    const listener = vi.fn()
    pool.observe(box, 'mutate', listener)()
    pool.observe(box, 'visible', listener)()
    expect(listener).not.toHaveBeenCalled()
  })

  it('fires visible once on entry, hidden once on exit, and reach-end while intersecting', async () => {
    /** Pool under test. */
    const pool = new ObserverPool()
    /** Observed element, initially in the viewport. */
    const box = appendBox(50, 50)
    /** Visible-edge payloads. */
    const visible: unknown[] = []
    /** Hidden-edge payloads. */
    const hidden: unknown[] = []
    /** Reach-end payloads. */
    const reached: unknown[] = []
    /** Disposers of the three subscriptions. */
    const stops = [
      pool.observe(box, 'visible', (detail) => visible.push(detail), { threshold: 0.5 }),
      pool.observe(box, 'hidden', (detail) => hidden.push(detail)),
      pool.observe(box, 'reach-end', (detail) => reached.push(detail), { rootMargin: '0px' })
    ]
    await waitUntil(() => visible.length > 0 && reached.length > 0)
    expect(visible).toEqual([{ ratio: 1 }])
    expect(reached).toEqual([{}])
    expect(hidden).toEqual([])

    box.style.position = 'fixed'
    box.style.top = '-5000px'
    await waitUntil(() => hidden.length > 0)
    expect(hidden).toEqual([{ ratio: 0 }])
    expect(visible).toHaveLength(1)
    for (const stop of stops) stop()
  })
})

describe('waitSchedule slots', () => {
  it('resolves sync immediately and microtask before a macrotask', async () => {
    await expect(waitSchedule('sync')).resolves.toBeUndefined()
    await expect(waitSchedule({ mode: 'sync' })).resolves.toBeUndefined()
    /** Completion order of the scheduled slots. */
    const order: string[] = []
    /** Macrotask marker scheduled before the microtask wait. */
    const timer = new Promise<void>((resolve) => setTimeout(resolve, 0)).then(() => {
      order.push('timeout')
    })
    await waitSchedule('microtask')
    order.push('microtask')
    await timer
    expect(order).toEqual(['microtask', 'timeout'])
  })

  it('uses requestAnimationFrame for frame and falls back to setTimeout without it', async () => {
    /** Spy on the native animation-frame scheduler. */
    const raf = vi.spyOn(window, 'requestAnimationFrame')
    await waitSchedule('frame')
    expect(raf).toHaveBeenCalledTimes(1)
    raf.mockRestore()

    vi.stubGlobal('requestAnimationFrame', undefined)
    /** Spy on the timer fallback. */
    const timeout = vi.spyOn(globalThis, 'setTimeout')
    await waitSchedule({ mode: 'frame' })
    expect(timeout).toHaveBeenCalledWith(expect.any(Function), 0)
  })

  it('passes the idle timeout to requestIdleCallback and falls back to setTimeout', async () => {
    /** Fake idle scheduler running the callback right away. */
    const ric = vi.fn((cb: () => void) => cb())
    vi.stubGlobal('requestIdleCallback', ric)
    await waitSchedule({ mode: 'idle', timeout: 25 })
    expect(ric).toHaveBeenLastCalledWith(expect.any(Function), { timeout: 25 })
    await waitSchedule('idle')
    expect(ric).toHaveBeenLastCalledWith(expect.any(Function), undefined)

    vi.stubGlobal('requestIdleCallback', undefined)
    /** Spy on the timer fallback. */
    const timeout = vi.spyOn(globalThis, 'setTimeout')
    await waitSchedule('idle')
    expect(timeout).toHaveBeenCalledWith(expect.any(Function), 0)
  })

  it('calls scheduler.yield with priority and signal only when requested', async () => {
    /** Fake `scheduler.yield` recording its options. */
    const yieldFn = vi.fn(async (_opts?: unknown) => {})
    vi.stubGlobal('scheduler', { yield: yieldFn })
    await waitSchedule('yield')
    expect(yieldFn).toHaveBeenLastCalledWith(undefined)
    /** Abort signal forwarded to the yield. */
    const signal = new AbortController().signal
    await waitSchedule({ mode: 'yield', priority: 'background' }, signal)
    expect(yieldFn).toHaveBeenLastCalledWith({ priority: 'background', signal })
    await waitSchedule({ mode: 'yield' }, signal)
    expect(yieldFn).toHaveBeenLastCalledWith({ priority: 'user-visible', signal })
  })

  it('retries scheduler.yield without options when the option call rejects', async () => {
    /** Fake `scheduler.yield` rejecting only when given options. */
    const yieldFn = vi.fn(async (opts?: unknown) => {
      if (opts !== undefined) throw new TypeError('unsupported options')
    })
    vi.stubGlobal('scheduler', { yield: yieldFn })
    await waitSchedule({ mode: 'yield', priority: 'user-blocking' })
    expect(yieldFn.mock.calls).toEqual([[{ priority: 'user-blocking', signal: undefined }], []])
  })

  it('yields through MessageChannel, then setTimeout, when scheduler.yield is missing', async () => {
    vi.stubGlobal('scheduler', undefined)
    vi.stubGlobal('MessageChannel', CountingChannel)
    CountingChannel.created = 0
    await waitSchedule('yield')
    expect(CountingChannel.created).toBe(1)

    vi.stubGlobal('MessageChannel', undefined)
    /** Spy on the timer fallback. */
    const timeout = vi.spyOn(globalThis, 'setTimeout')
    await waitSchedule('yield')
    expect(timeout).toHaveBeenCalledWith(expect.any(Function), 0)
  })

  it('posts a task with priority, delay and signal, or waits the delay without postTask', async () => {
    /** Fake `scheduler.postTask` resolving immediately. */
    const postTask = vi.fn(async (_cb: () => void, _opts: unknown) => {})
    vi.stubGlobal('scheduler', { postTask })
    await waitSchedule('task')
    expect(postTask).toHaveBeenLastCalledWith(expect.any(Function), {
      priority: 'user-visible',
      delay: 0,
      signal: undefined
    })
    /** Abort signal forwarded to the task. */
    const signal = new AbortController().signal
    await waitSchedule({ mode: 'task', priority: 'background', delay: 5 }, signal)
    expect(postTask).toHaveBeenLastCalledWith(expect.any(Function), {
      priority: 'background',
      delay: 5,
      signal
    })

    vi.stubGlobal('scheduler', undefined)
    /** Spy on the timer fallback. */
    const timeout = vi.spyOn(globalThis, 'setTimeout')
    await waitSchedule({ mode: 'task', delay: 3 })
    expect(timeout).toHaveBeenCalledWith(expect.any(Function), 3)
  })
})

describe('transition scheduling', () => {
  it('runs work directly and waits a microtask before a runner is registered, then uses the runner', async () => {
    expect(runTransitionWork(() => 7)).toBe(7)
    await expect(waitSchedule('transition')).resolves.toBeUndefined()

    /** Labels recorded by the registered transition runner. */
    const runs: string[] = []
    registerTransitionRunner((fn) => {
      runs.push('runner')
      fn()
    })
    expect(runTransitionWork(() => 'inside')).toBe('inside')
    await waitSchedule({ mode: 'transition' })
    expect(runs).toEqual(['runner', 'runner'])
  })
})
