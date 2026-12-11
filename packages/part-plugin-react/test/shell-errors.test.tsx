// @vitest-environment jsdom
/**
 * Shell error handling: the outlet classifies severity, merges repeats inside the dedupe window and
 * drops bursts over the rate limit; the outlet provider renders entries from runtime and app errors
 * (mapping app `warning` to `warn`) with dismiss and clear; the node boundary shows its fallback,
 * reports each catch once with the original error on `cause`, and resets by button or `resetKeys`.
 */
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { reportError } from '@migaia/part-runtime'
import { reportAppError, SHELL_ERROR_SOURCE, ShellErrorCode } from '@migaia/part-runtime/shell'
import {
  classifyErrorSeverity,
  errorOutlet,
  ErrorOutletController,
  shellErrorOutlet
} from '../src/shell/error-outlet.ts'
import { ShellErrorOutletProvider } from '../src/shell/error-outlet-provider.tsx'
import { ShellErrorBoundary } from '../src/shell/error-boundary.tsx'
import { flush, mount, type IMounted } from './helpers/runtime-render.tsx'

/** Roots unmounted after each test. */
const mounted: IMounted[] = []

afterEach(async () => {
  for (const root of mounted.splice(0)) await root.unmount()
  errorOutlet.clear()
  vi.restoreAllMocks()
})

/** Mounts `element` and tracks the root for cleanup. */
async function render(element: ReactNode): Promise<IMounted> {
  /** Mounted root. */
  const root = await mount(element)
  mounted.push(root)
  return root
}

/** Manual clock for the outlet. */
class Clock {
  /** Current time in ms. */
  ms = 0
  /** Reads the current time. */
  now = (): number => this.ms
}

describe('classifyErrorSeverity', () => {
  it('prefers an explicit severity or fatal flag over the code', () => {
    expect(classifyErrorSeverity({ severity: 'info' }, 'FATAL_X')).toBe('info')
    expect(classifyErrorSeverity({ severity: 'loud' }, 'X')).toBe('error')
    expect(classifyErrorSeverity({ fatal: true }, 'X')).toBe('fatal')
  })

  it('classifies by code tokens, defaulting to error', () => {
    for (const code of ['FATAL', 'BOUNDARY_X', 'SCOPE_MISSING', 'unrecoverable', 'CORRUPT_STATE'])
      expect(classifyErrorSeverity(undefined, code)).toBe('fatal')
    for (const code of ['INFO', 'ABORTED', 'CANCELLED', 'NOTICE'])
      expect(classifyErrorSeverity('x', code)).toBe('info')
    for (const code of [
      'WARN',
      'DEPRECATED',
      'PERSIST_FAIL',
      'RATE_LIMIT',
      'RETRY',
      'TIMEOUT',
      'STALE'
    ])
      expect(classifyErrorSeverity(null, code)).toBe('warn')
    expect(classifyErrorSeverity(new Error('x'), 'HTTP_500')).toBe('error')
  })
})

describe('ErrorOutletController', () => {
  it('normalizes errors, plain objects and primitives into entries keeping the cause', () => {
    /** Outlet under test. */
    const outlet = new ErrorOutletController({ now: () => 1 })
    /** Coded error. */
    const coded = Object.assign(new Error('Not found'), { code: 'HTTP_404', source: 'part.http' })
    expect(outlet.push(coded)).toMatchObject({
      id: 'err-1',
      code: 'HTTP_404',
      source: 'part.http',
      message: 'Not found',
      severity: 'error',
      count: 1,
      firstSeenAt: 1,
      cause: coded
    })
    expect(outlet.push(new TypeError('bad'))).toMatchObject({
      code: 'TypeError',
      source: 'unknown'
    })
    /** Error without name or message. */
    const bare = new Error('')
    bare.name = ''
    expect(outlet.push(bare)).toMatchObject({ code: 'UNKNOWN_ERROR', message: 'Unknown error' })
    expect(outlet.report({ code: 'TIMEOUT', source: 'part.ws', message: 'slow' })).toMatchObject({
      code: 'TIMEOUT',
      source: 'part.ws',
      severity: 'warn'
    })
    expect(outlet.push({ code: '', message: '' })).toMatchObject({
      code: 'UNKNOWN_ERROR',
      source: 'unknown',
      message: '[object Object]'
    })
    expect(outlet.push(42)).toMatchObject({
      code: 'UNKNOWN_ERROR',
      message: '42',
      severity: 'error'
    })
    expect(outlet.get().entries).toHaveLength(6)
  })

  it('merges repeats inside the dedupe window and starts a new entry after it', () => {
    /** Manual clock. */
    const clock = new Clock()
    /** Outlet under test. */
    const outlet = new ErrorOutletController({ now: clock.now, dedupeWindowMs: 100 })
    /** First entry. */
    const first = outlet.push(new Error('boom'))
    clock.ms = 50
    expect(outlet.push(new Error('boom'))).toMatchObject({
      id: first?.id,
      count: 2,
      lastSeenAt: 50
    })
    clock.ms = 500
    /** Entry after the window. */
    const later = outlet.push(new Error('boom'))
    expect(later?.id).not.toBe(first?.id)
    // Dismissing the older entry keeps the newer one as the dedupe target.
    expect(outlet.dismiss(first?.id ?? '')).toBe(true)
    expect(outlet.push(new Error('boom'))).toMatchObject({ id: later?.id, count: 2 })
    expect(outlet.dismiss(later?.id ?? '')).toBe(true)
    expect(outlet.dismiss('missing')).toBe(false)
    expect(outlet.push(new Error('boom'))?.count).toBe(1)
  })

  it('drops bursts over the rate limit until the window passes', () => {
    /** Manual clock. */
    const clock = new Clock()
    /** Outlet under test. */
    const outlet = new ErrorOutletController({ now: clock.now, maxPerWindow: 2, rateWindowMs: 10 })
    outlet.push(new Error('a'))
    outlet.push(new Error('b'))
    expect(outlet.push(new Error('c'))).toBeUndefined()
    expect(outlet.get().droppedCount).toBe(1)
    clock.ms = 20
    expect(outlet.push(new Error('d'))?.message).toBe('d')
  })

  it('keeps accepting a long stream as old timestamps leave the window', () => {
    /** Manual clock. */
    const clock = new Clock()
    /** Outlet under test. */
    const outlet = new ErrorOutletController({ now: clock.now, maxPerWindow: 3, rateWindowMs: 1 })
    for (let i = 0; i < 150; i += 1) {
      clock.ms = i * 2
      outlet.push(new Error(`e${i}`))
    }
    expect(outlet.get()).toMatchObject({ droppedCount: 0 })
    expect(outlet.get().entries).toHaveLength(150)
  })

  it('clears entries, drops and history, notifying only when something changed', () => {
    /** Outlet under test. */
    const outlet = new ErrorOutletController({ maxPerWindow: 1 })
    /** Listener. */
    const listener = vi.fn()
    /** Unsubscribe. */
    const off = outlet.subscribe(listener)
    outlet.clear()
    expect(listener).not.toHaveBeenCalled()
    outlet.push(new Error('a'))
    outlet.push(new Error('b'))
    outlet.clear()
    expect(outlet.get()).toEqual({ entries: [], droppedCount: 0 })
    expect(listener).toHaveBeenCalledTimes(3)
    off()
    outlet.push(new Error('c'))
    expect(listener).toHaveBeenCalledTimes(3)
    expect(shellErrorOutlet).toBe(errorOutlet)
  })
})

/** Element of `testId` inside `root`. */
function byTestId(root: IMounted, testId: string): HTMLElement | null {
  return root.container.querySelector(`[data-testid="${testId}"]`)
}

describe('ShellErrorOutletProvider', () => {
  it('stays visually hidden while idle and shows the empty text', async () => {
    /** Outlet of this provider. */
    const controller = new ErrorOutletController()
    const root = await render(
      <ShellErrorOutletProvider controller={controller} errorEmptyText="All good">
        <p>app</p>
      </ShellErrorOutletProvider>
    )
    /** Region. */
    const region = byTestId(root, 'error-outlet')
    expect(region?.className).toBe('sr-only')
    expect(region?.dataset.errorVariant).toBe('toast')
    expect(root.container.textContent).toBe('appAll good')
  })

  it('renders runtime errors as toast rows with repeat counts, dismiss and clear', async () => {
    /** Outlet of this provider. */
    const controller = new ErrorOutletController()
    const root = await render(
      <ShellErrorOutletProvider controller={controller} errorTitle="Problems" />
    )
    await flush(() => {
      reportError(Object.assign(new Error('disk full'), { code: 'PERSIST_FAILED' }))
      reportError(Object.assign(new Error('disk full'), { code: 'PERSIST_FAILED' }))
    })
    /** Region. */
    const region = byTestId(root, 'error-outlet')
    expect(region?.className).toContain('fixed bottom-4')
    expect(region?.dataset.errorCount).toBe('1')
    /** Only row. */
    const row = root.container.querySelector('li')
    expect(row?.dataset.severity).toBe('warn')
    expect(row?.querySelector('[data-repeat-count]')?.textContent).toBe('x2')
    expect(region?.textContent).toContain('Problems')
    /** Dismiss button of the row. */
    const dismiss = row?.querySelector('button') as HTMLButtonElement
    await flush(() => dismiss.click())
    expect(root.container.querySelector('li')).toBeNull()
    await flush(() => reportError(new Error('again')))
    await flush(() => byTestId(root, 'error-outlet-clear')?.click())
    expect(controller.get().entries).toEqual([])
  })

  it('shows the dropped count in the banner variant', async () => {
    /** Outlet that accepts one entry per window. */
    const controller = new ErrorOutletController({ maxPerWindow: 1 })
    const root = await render(
      <ShellErrorOutletProvider controller={controller} errorVariant="banner" errorTestId="errs" />
    )
    await flush(() => {
      controller.push(new Error('one'))
      controller.push(new Error('two'))
    })
    /** Region. */
    const region = byTestId(root, 'errs')
    expect(region?.className).toContain('sticky top-0')
    expect(byTestId(root, 'error-outlet-dropped')?.textContent).toBe('(1 dropped)')
    expect(region?.textContent).toContain('Errors')
  })

  it('maps app warnings to warn severity while keeping code, source and cause', async () => {
    const root = await render(<ShellErrorOutletProvider />)
    /** App warning. */
    const warning = Object.assign(new Error('Slow network'), {
      severity: 'warning',
      code: 'NET_SLOW',
      source: 'part.http'
    })
    await flush(() => reportAppError(warning))
    /** Stored entry. */
    const entry = errorOutlet.get().entries[0]
    expect(entry).toMatchObject({ severity: 'warn', code: 'NET_SLOW', source: 'part.http' })
    expect((entry.cause as Error).cause).toBe(warning)
    await flush(() => reportAppError({ severity: 'warning', message: 'plain warning' }))
    await flush(() => reportAppError({ severity: 'warning' }))
    await flush(() => reportAppError({ severity: 'error', message: 'kept', code: 'X_FAILED' }))
    await flush(() => reportAppError('text failure'))
    /** Messages and severities in order. */
    const rows = errorOutlet.get().entries.map((e) => [e.message, e.severity])
    expect(rows.slice(1)).toEqual([
      ['plain warning', 'warn'],
      ['[object Object]', 'warn'],
      ['kept', 'error'],
      ['text failure', 'error']
    ])
    expect(root.container.querySelectorAll('li')).toHaveLength(5)
  })

  it('detaches from error sources on unmount', async () => {
    const root = await render(<ShellErrorOutletProvider />)
    await root.unmount()
    mounted.pop()
    reportError(new Error('after unmount'))
    expect(errorOutlet.get().entries).toEqual([])
  })
})

/** Mutable switch telling `MaybeThrow` whether to throw. */
type ISwitch = { fail: boolean; message: string }

/** Child that throws while `flag.fail` is on. */
function MaybeThrow(props: { readonly flag: ISwitch }): ReactNode {
  if (props.flag.fail) throw new Error(props.flag.message)
  return <span>content</span>
}

describe('ShellErrorBoundary', () => {
  it('renders children with a test id derived from the boundary id', async () => {
    const root = await render(
      <>
        <ShellErrorBoundary boundaryId="cart">
          <b>ok</b>
        </ShellErrorBoundary>
        <ShellErrorBoundary testId="custom">
          <b>ok</b>
        </ShellErrorBoundary>
        <ShellErrorBoundary>
          <b>ok</b>
        </ShellErrorBoundary>
      </>
    )
    expect(byTestId(root, 'boundary-cart')?.dataset.boundaryState).toBe('ok')
    expect(byTestId(root, 'custom')?.dataset.boundaryState).toBe('ok')
    expect(root.container.querySelectorAll('[data-boundary-state="ok"]')).toHaveLength(3)
  })

  it('shows the fallback, reports once with the original cause, and resets by button', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    /** Outlet receiving reports. */
    const controller = new ErrorOutletController()
    /** Throw switch. */
    const flag: ISwitch = { fail: true, message: 'cart exploded' }
    /** Reset callback. */
    const onReset = vi.fn()
    const root = await render(
      <ShellErrorBoundary
        boundaryId="cart"
        fallback="card"
        fallbackTitle="Cart failed"
        resetLabel="Retry"
        controller={controller}
        onReset={onReset}
      >
        <MaybeThrow flag={flag} />
      </ShellErrorBoundary>
    )
    /** Fallback root. */
    const fallback = byTestId(root, 'boundary-cart')
    expect(fallback?.dataset.boundaryState).toBe('error')
    expect(fallback?.dataset.boundaryFallback).toBe('card')
    expect(fallback?.getAttribute('role')).toBe('alert')
    expect(fallback?.textContent).toContain('Cart failed')
    expect(byTestId(root, 'boundary-fallback-text')?.textContent).toBe('cart exploded')
    expect(byTestId(root, 'boundary-reset')?.textContent).toBe('Retry')
    /** Reported entries. */
    const entries = controller.get().entries
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({
      code: ShellErrorCode.BOUNDARY_CAUGHT,
      source: SHELL_ERROR_SOURCE,
      message: 'cart exploded',
      severity: 'fatal'
    })
    expect(((entries[0].cause as Error).cause as Error).message).toBe('cart exploded')
    flag.fail = false
    await flush(() => byTestId(root, 'boundary-reset')?.click())
    expect(onReset).toHaveBeenCalledTimes(1)
    expect(root.container.textContent).toBe('content')
  })

  it('uses the fallback text and default reset label, and reports to the shared outlet', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    /** Throw switch with an empty message. */
    const flag: ISwitch = { fail: true, message: '' }
    const root = await render(
      <ShellErrorBoundary fallbackText="Try later">
        <MaybeThrow flag={flag} />
      </ShellErrorBoundary>
    )
    expect(byTestId(root, 'boundary-fallback-text')?.textContent).toBe('Try later')
    expect(byTestId(root, 'boundary-reset')?.textContent).toBe('Reset')
    expect(errorOutlet.get().entries[0]?.message).toBe('Component boundary caught an error')
    // Reset without onReset re-renders the still failing child, which is caught again.
    await flush(() => byTestId(root, 'boundary-reset')?.click())
    expect(errorOutlet.get().entries[0]?.count).toBe(2)
  })

  it('resets when resetKeys change and stays in error when they are equal', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    /** Outlet receiving reports. */
    const controller = new ErrorOutletController()
    /** Throw switch. */
    const flag: ISwitch = { fail: true, message: 'stale' }
    /** Reset callback. */
    const onReset = vi.fn()
    /** Renders the boundary with `keys`. */
    const view = (keys: readonly unknown[] | undefined): ReactNode => (
      <ShellErrorBoundary resetKeys={keys} controller={controller} onReset={onReset}>
        <MaybeThrow flag={flag} />
      </ShellErrorBoundary>
    )
    const root = await render(view([1, 'a']))
    await root.rerender(view([1, 'a']))
    expect(onReset).not.toHaveBeenCalled()
    flag.fail = true
    await root.rerender(view([1, 'b']))
    expect(onReset).toHaveBeenCalledTimes(1)
    expect(controller.get().entries[0]?.count).toBe(2)
    await root.rerender(view([1, 'b', 3]))
    expect(onReset).toHaveBeenCalledTimes(2)
    await root.rerender(view(undefined))
    expect(onReset).toHaveBeenCalledTimes(3)
    await root.rerender(view(undefined))
    expect(onReset).toHaveBeenCalledTimes(3)
    flag.fail = false
    await root.rerender(view([2]))
    expect(onReset).toHaveBeenCalledTimes(4)
    expect(root.container.textContent).toBe('content')
    // Changing keys while healthy does not reset.
    await root.rerender(view([3]))
    expect(onReset).toHaveBeenCalledTimes(4)
  })
})
