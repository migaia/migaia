import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ERROR_EVENT_RATE,
  ErrorOrigin,
  ErrorOutlet,
  type IAppErrorEvent,
  type IErrorReportContext
} from '../src/index.ts'
import { ShellErrorCode } from '../src/shell/index.ts'

afterEach(() => {
  vi.useRealTimers()
})

describe('Global ErrorOutlet', () => {
  it('delivers source: "effect" and node address to onError and app.error subscribers', () => {
    /** Recorded onError calls. */
    const onErrorCalls: Array<{ readonly error: unknown; readonly ctx: IErrorReportContext }> = []
    /** Recorded app.error subscriber payloads. */
    const events: IAppErrorEvent[] = []
    /** Outlet instance configured with an assembly-level onError handler. */
    const outlet = new ErrorOutlet({
      onError: (error, ctx) => {
        onErrorCalls.push({ error, ctx })
      }
    })
    /** Subscriber disposer. */
    const off = outlet.subscribe((event) => events.push(event))

    try {
      /** Error thrown from an effect chain attached to node `orders/submit-btn`. */
      const effectErr = Object.assign(new Error('order rejected'), {
        source: 'acme.orders',
        code: 'ORDER_REJECTED'
      })
      outlet.report(effectErr, { source: ErrorOrigin.effect, address: 'orders/submit-btn' })

      expect(onErrorCalls).toHaveLength(1)
      expect(onErrorCalls[0].error).toBe(effectErr)
      expect(onErrorCalls[0].ctx).toEqual({
        source: 'effect',
        address: 'orders/submit-btn'
      })

      expect(events).toHaveLength(1)
      expect(events[0].source).toBe('effect')
      expect(events[0].address).toBe('orders/submit-btn')
      expect(events[0].error).toEqual({
        name: 'Error',
        message: 'order rejected',
        source: 'acme.orders',
        code: 'ORDER_REJECTED'
      })
    } finally {
      off()
      outlet.dispose()
    }
  })

  it('deduplicates identical error object instances so each error is reported only once', () => {
    /** Assembly onError spy. */
    const onError = vi.fn()
    /** App error subscriber spy. */
    const subscriber = vi.fn()
    /** Outlet instance under test. */
    const outlet = new ErrorOutlet({ onError })
    /** Subscriber disposer. */
    const off = outlet.subscribe(subscriber)

    try {
      /** Single error instance reported twice (e.g. effect catch + unhandledrejection). */
      const sharedErr = new Error('duplicate boom')
      expect(outlet.report(sharedErr, { source: ErrorOrigin.effect, address: 'node-1' })).toBe(true)
      expect(outlet.report(sharedErr, { source: ErrorOrigin.native })).toBe(false)

      expect(onError).toHaveBeenCalledTimes(1)
      expect(subscriber).toHaveBeenCalledTimes(1)
    } finally {
      off()
      outlet.dispose()
    }
  })

  it('caps app.error dispatches at 20 per second during a 30-error burst and reports the dropped count once afterward', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-26T00:00:00Z'))

    /** Assembly onError records. */
    const onErrorCalls: Array<{ readonly error: unknown; readonly ctx: IErrorReportContext }> = []
    /** Dispatched app.error events. */
    const dispatched: IAppErrorEvent[] = []
    /** Outlet configured with default 20/sec rate limit. */
    const outlet = new ErrorOutlet({
      onError: (error, ctx) => {
        onErrorCalls.push({ error, ctx })
      }
    })
    /** Subscriber disposer. */
    const off = outlet.subscribe((event) => dispatched.push(event))

    try {
      expect(ERROR_EVENT_RATE).toBe(20)
      for (let i = 0; i < 30; i += 1) {
        outlet.report(new Error(`burst-${i}`), { source: ErrorOrigin.effect, address: `n-${i}` })
      }

      // Immediately after 30 errors in 1s: at most 20 app.error dispatches occurred, 10 pending drop.
      expect(dispatched).toHaveLength(20)
      expect(outlet.droppedCount).toBe(10)
      // onError itself is unthrottled and saw all 30 errors.
      expect(onErrorCalls).toHaveLength(30)

      // Advance past the 1-second window -> single dropped-count summary is emitted once.
      vi.advanceTimersByTime(1001)
      expect(outlet.droppedCount).toBe(0)
      expect(dispatched).toHaveLength(21)
      expect(dispatched[20].source).toBe('host')
      expect(dispatched[20].dropped).toBe(10)
      expect(dispatched[20].error.code).toBe(ShellErrorCode.ERROR_EVENTS_DROPPED)

      expect(onErrorCalls).toHaveLength(31)
      expect(onErrorCalls[30].ctx).toEqual({ source: 'host', dropped: 10 })
    } finally {
      off()
      outlet.dispose()
    }
  })

  it('does not recurse when an app.error subscriber throws or reports another error', () => {
    /** Assembly onError calls verifying subscriber error still reaches onError. */
    const onError = vi.fn()
    /** App error subscriber counter ensuring no recursive re-entry. */
    let subscriberCalls = 0
    /** Outlet instance under test. */
    const outlet = new ErrorOutlet({ onError })
    /** Failing subscriber that throws AND explicitly calls outlet.report inside the handler. */
    const off = outlet.subscribe(() => {
      subscriberCalls += 1
      outlet.report(new Error('re-entrant report'), { source: ErrorOrigin.effect })
      throw new Error('toast render crash')
    })

    try {
      outlet.report(new Error('primary failure'), { source: ErrorOrigin.effect, address: 'btn-1' })

      // Subscriber runs ONLY ONCE for the primary error; neither re-entrant report nor thrown crash re-enters it.
      expect(subscriberCalls).toBe(1)
      // Assembly onError still receives the primary error, the re-entrant error, and the subscriber crash.
      expect(onError).toHaveBeenCalledTimes(3)
    } finally {
      off()
      outlet.dispose()
    }
  })
})
