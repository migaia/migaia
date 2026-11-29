import { defineDerive } from '@migaia/part-host'
import type { IAsyncDeriveContext } from '@migaia/part-runtime'

/** Input slice read by the async lookup derive. */
type IAsyncLookupDeps = {
  readonly 'ctx-demo': { readonly lookupQuery: string }
}

/** Counts aborted runs to demonstrate `AbortSignal` cancellation when queries change rapidly. */
let abortedCount = 0

/** Encapsulates an abortable timer promise using `#` private fields and 1-level callbacks only. */
class AbortableDelay {
  /** Active timer handle cleared when aborted. */
  #timer: ReturnType<typeof setTimeout> | undefined
  /** Promise resolve callback invoked when timer completes. */
  #resolve: (() => void) | undefined
  /** Promise reject callback invoked when signal aborts. */
  #reject: ((reason: Error) => void) | undefined
  /** AbortSignal observed during the delay. */
  readonly #signal: AbortSignal
  /** Delay duration in milliseconds. */
  readonly #ms: number

  /** Stores delay parameters. */
  constructor(ms: number, signal: AbortSignal) {
    this.#ms = ms
    this.#signal = signal
  }

  /** Rejects the pending delay when `#signal` fires `abort`. */
  readonly #onAbort = (): void => {
    if (this.#timer !== undefined) clearTimeout(this.#timer)
    this.#timer = undefined
    abortedCount += 1
    this.#reject?.(new Error('Lookup aborted'))
  }

  /** Completes the delay and detaches the abort listener. */
  readonly #onDone = (): void => {
    this.#timer = undefined
    this.#signal.removeEventListener('abort', this.#onAbort)
    this.#resolve?.()
  }

  /** Starts the abortable delay and returns its promise. */
  run(): Promise<void> {
    if (this.#signal.aborted) {
      abortedCount += 1
      return Promise.reject(new Error('Lookup aborted'))
    }
    return new Promise<void>((resolve, reject) => {
      this.#resolve = resolve
      this.#reject = reject
      this.#signal.addEventListener('abort', this.#onAbort, { once: true })
      this.#timer = setTimeout(this.#onDone, this.#ms)
    })
  }
}

/** Async derive computing a simulated lookup with `AbortSignal` cancellation (State R7). */
export async function lookupQueryAsync(
  deps: IAsyncLookupDeps,
  ctx: IAsyncDeriveContext
): Promise<string> {
  /** Active lookup query string from `ctx-demo`. */
  const query = deps['ctx-demo'].lookupQuery
  await new AbortableDelay(60, ctx.signal).run()
  return `Lookup("${query}") len=${query.length} aborted=${abortedCount}`
}

/** Async derive demonstrating `AbortController` cancellation on superseded runs (State R7). */
export default defineDerive({
  reads: ['ctx-demo.lookupQuery'],
  compute: 'lookupQueryAsync',
  async: true
})
