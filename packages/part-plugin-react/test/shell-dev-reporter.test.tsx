// @vitest-environment jsdom
/**
 * Dev problem reporter edge paths and its browser wrapper: primitive and partial values become
 * problems, an error event without an error object sends its message, a repeated error object is
 * sent once, the burst window reopens over time, and the mounted `DevProblemReporter` posts each
 * problem to the dev server until a delivery fails once.
 */
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DevProblemReporter,
  PreviewProblemKind,
  PreviewProblemReporter,
  type IPreviewProblem
} from '../src/shell/dev-problem-reporter.tsx'
import { errorOutlet } from '../src/shell/error-outlet.ts'
import { flush, mount, type IMounted } from './helpers/runtime-render.tsx'

/** Reporters stopped after each test. */
const running: PreviewProblemReporter[] = []

/** Roots unmounted after each test. */
const mounted: IMounted[] = []

/** `fetch` before the test replaced it. */
const originalFetch = globalThis.fetch

afterEach(async () => {
  for (const reporter of running.splice(0)) reporter.stop()
  for (const root of mounted.splice(0)) await root.unmount()
  errorOutlet.clear()
  globalThis.fetch = originalFetch
  vi.restoreAllMocks()
})

/** Mounts `element` and tracks the root for cleanup. */
async function render(element: ReactNode): Promise<IMounted> {
  /** Mounted root. */
  const root = await mount(element)
  mounted.push(root)
  return root
}

/** Manual clock. */
class Clock {
  /** Current time in ms. */
  ms = 0
  /** Reads the current time. */
  now = (): number => this.ms
}

/** Starts a reporter on a fresh target with `clock`; returns the target and sent problems. */
function start(clock: Clock, maxPerWindow?: number) {
  /** Window stand-in. */
  const target = new EventTarget()
  /** Problems sent. */
  const sent: IPreviewProblem[] = []
  /** Reporter under test. */
  const reporter = new PreviewProblemReporter({
    target,
    send: (problem) => sent.push(problem),
    page: () => '/p',
    now: clock.now,
    windowMs: 100,
    ...(maxPerWindow === undefined ? {} : { maxPerWindow })
  })
  reporter.start()
  running.push(reporter)
  return { target, sent }
}

/** Event of `type` carrying `fields`. */
function event(type: string, fields: Record<string, unknown>): Event {
  return Object.assign(new Event(type), fields)
}

describe('PreviewProblemReporter edge paths', () => {
  it('turns primitives and partial objects into problems and sends one object once', () => {
    /** Clock. */
    const clock = new Clock()
    const { target, sent } = start(clock)
    target.dispatchEvent(event('error', { message: 'Script error.' }))
    target.dispatchEvent(event('unhandledrejection', { reason: 404 }))
    /** Object without string fields. */
    const odd = { message: 3, name: 4 }
    target.dispatchEvent(event('unhandledrejection', { reason: odd }))
    target.dispatchEvent(event('unhandledrejection', { reason: odd }))
    target.dispatchEvent(event('unhandledrejection', { reason: null }))
    expect(sent).toEqual([
      { kind: PreviewProblemKind.error, message: 'Script error.', page: '/p', ts: 0 },
      { kind: PreviewProblemKind.rejection, message: '404', page: '/p', ts: 0 },
      { kind: PreviewProblemKind.rejection, message: '[object Object]', page: '/p', ts: 0 },
      { kind: PreviewProblemKind.rejection, message: 'null', page: '/p', ts: 0 }
    ])
  })

  it('reports an outlet entry without a cause as the entry itself, once', () => {
    /** Clock. */
    const clock = new Clock()
    const { sent } = start(clock)
    errorOutlet.push(undefined)
    errorOutlet.push(new Error('second'))
    expect(sent.map((p) => [p.kind, p.message])).toEqual([
      ['render', 'undefined'],
      ['render', 'second']
    ])
  })

  it('reopens the burst window once it has passed', () => {
    /** Clock. */
    const clock = new Clock()
    const { target, sent } = start(clock, 1)
    target.dispatchEvent(event('error', { error: new Error('a') }))
    target.dispatchEvent(event('error', { error: new Error('b') }))
    clock.ms = 150
    target.dispatchEvent(event('error', { error: new Error('c') }))
    expect(sent.map((p) => [p.message, p.ts])).toEqual([
      ['a', 0],
      ['c', 150]
    ])
  })
})

describe('DevProblemReporter', () => {
  it('renders its children and posts window errors to the dev server endpoint', async () => {
    /** Fetch stand-in. */
    const fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })))
    globalThis.fetch = fetchMock as unknown as typeof fetch
    const root = await render(
      <DevProblemReporter>
        <p>app</p>
      </DevProblemReporter>
    )
    expect(root.container.textContent).toBe('app')
    window.dispatchEvent(
      new window.ErrorEvent('error', { error: new Error('kaput'), message: 'kaput' })
    )
    expect(fetchMock).toHaveBeenCalledTimes(1)
    /** Fetch call arguments. */
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/__part/preview/problem')
    expect(init).toMatchObject({ method: 'POST', keepalive: true })
    expect(JSON.parse(String(init.body))).toMatchObject({
      kind: 'error',
      message: 'kaput',
      page: window.location.pathname
    })
  })

  it('notes the first failed delivery once and stops sending', async () => {
    /** Console note. */
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    /** Failing fetch. */
    const fetchMock = vi.fn(() => Promise.reject(new Error('no endpoint')))
    globalThis.fetch = fetchMock as unknown as typeof fetch
    await render(<DevProblemReporter />)
    await flush(() => {
      window.dispatchEvent(new window.ErrorEvent('error', { error: new Error('one') }))
      window.dispatchEvent(new window.ErrorEvent('error', { error: new Error('two') }))
    })
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0][0]).toBe('/__part/preview/problem')
    await flush(() =>
      window.dispatchEvent(new window.ErrorEvent('error', { error: new Error('three') }))
    )
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('sends nothing without fetch and stops listening on unmount', async () => {
    globalThis.fetch = undefined as unknown as typeof fetch
    const root = await render(<DevProblemReporter />)
    window.dispatchEvent(new window.ErrorEvent('error', { error: new Error('no fetch') }))
    await root.unmount()
    mounted.pop()
    /** Fetch stand-in installed after unmount. */
    const fetchMock = vi.fn(() => Promise.resolve(new Response(null)))
    globalThis.fetch = fetchMock as unknown as typeof fetch
    // No error object: the test runner would treat an unheard error as uncaught.
    window.dispatchEvent(new window.ErrorEvent('error', { message: 'after' }))
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
