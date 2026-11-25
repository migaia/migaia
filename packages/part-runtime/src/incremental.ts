/**
 * Incremental derive runtime & chunked scheduler (`framework/core/incremental.ts`, State R17):
 *
 * - `IncrementalDeriveRunner` tracks previous inputs & result and passes `(inputs, prevResult,
 *   changedKeys)` so incremental derives update only affected items while preserving `===` object
 *   identity for untouched items.
 * - `runChunkedWork` yields between chunks via `requestIdleCallback` / `MessageChannel` /
 *   `startTransition` and aborts cleanly on stale `AbortSignal` cancellations.
 */

/** Scheduling mode supported by `runChunkedWork` and `IDeriveScheduleConfig`. */
export type IChunkScheduleMode = 'idle' | 'transition'

/** Compute signature for an `incremental: true` derive function. */
export type IIncrementalCompute<I, R> = (
  inputs: I,
  prevResult: R | undefined,
  changedKeys: readonly string[]
) => R

/** Outcome returned by `runChunkedWork`. */
export type IChunkedWorkResult = {
  readonly completed: boolean
  readonly processed: number
  readonly chunks: number
}

/** Optional UI transition runner registered by React (`startTransition`). */
let chunkTransitionRunner: ((fn: () => void) => void) | undefined

/** Registers the UI framework transition runner used when `mode === 'transition'`. */
export function registerChunkTransitionRunner(runner: (fn: () => void) => void): void {
  chunkTransitionRunner = runner
}

/** True when `value` is a non-null plain record (excluding arrays). */
function isPlainRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/**
 * Computes changed top-level and 1-level nested store-field keys between `prev` and `next` in O(k).
 * On the initial run (`prev === undefined`), returns every key present in `next`.
 */
export function diffInputKeys(
  prev: Readonly<Record<string, unknown>> | undefined,
  next: Readonly<Record<string, unknown>>
): readonly string[] {
  /** Deduplicated changed key list preserving insertion order. */
  const changed: string[] = []
  /** Tracks already-added keys for O(1) dedup. */
  const seen = new Set<string>()
  if (prev === undefined) {
    for (const key of Object.keys(next)) {
      changed.push(key)
      seen.add(key)
      const val = next[key]
      if (isPlainRecord(val)) {
        for (const sub of Object.keys(val)) {
          const full = `${key}.${sub}`
          if (!seen.has(full)) {
            seen.add(full)
            changed.push(full)
          }
        }
      }
    }
    return changed
  }

  for (const key of Object.keys(next)) {
    const prevVal = prev[key]
    const nextVal = next[key]
    if (Object.is(prevVal, nextVal)) continue
    if (isPlainRecord(prevVal) && isPlainRecord(nextVal)) {
      /** True if any nested field inside the store slice changed. */
      let anySubChanged = false
      for (const sub of Object.keys(nextVal)) {
        if (!Object.is(prevVal[sub], nextVal[sub])) {
          anySubChanged = true
          const full = `${key}.${sub}`
          if (!seen.has(full)) {
            seen.add(full)
            changed.push(full)
          }
        }
      }
      for (const sub of Object.keys(prevVal)) {
        if (!(sub in nextVal)) {
          anySubChanged = true
          const full = `${key}.${sub}`
          if (!seen.has(full)) {
            seen.add(full)
            changed.push(full)
          }
        }
      }
      if (anySubChanged && !seen.has(key)) {
        seen.add(key)
        changed.push(key)
      }
    } else if (!seen.has(key)) {
      seen.add(key)
      changed.push(key)
    }
  }

  for (const key of Object.keys(prev)) {
    if (!(key in next) && !seen.has(key)) {
      seen.add(key)
      changed.push(key)
    }
  }
  return changed
}

/** Stateful runner evaluating an incremental derive across successive input snapshots. */
export class IncrementalDeriveRunner<I extends Readonly<Record<string, unknown>>, R> {
  /** Last evaluated input record snapshot. */
  #prevInputs: I | undefined
  /** Last computed output value preserved for incremental reuse. */
  #prevResult: R | undefined
  /** Whether at least one evaluation has completed. */
  #hasValue = false

  /**
   * Evaluates `compute(inputs, prevResult, changedKeys)` skipping recomputation when nothing
   * changed.
   */
  evaluate(inputs: I, compute: IIncrementalCompute<I, R>): R {
    /** Keys that changed since the previous evaluation. */
    const changedKeys = diffInputKeys(this.#prevInputs, inputs)
    if (this.#hasValue && changedKeys.length === 0) {
      return this.#prevResult as R
    }
    /** Next incrementally computed result. */
    const next = compute(inputs, this.#prevResult, changedKeys)
    this.#prevInputs = inputs
    this.#prevResult = next
    this.#hasValue = true
    return next
  }

  /** Returns the most recently computed result without re-evaluating. */
  get lastResult(): R | undefined {
    return this.#prevResult
  }

  /** Clears cached inputs and result so the next evaluation runs as an initial pass. */
  reset(): void {
    this.#prevInputs = undefined
    this.#prevResult = undefined
    this.#hasValue = false
  }
}

/** Single-shot MessageChannel macrotask yielder avoiding nested callbacks. */
class MacrotaskYielder {
  /** Underlying MessageChannel used for zero-clamp macrotask scheduling. */
  readonly #channel: MessageChannel
  /** Promise resolver invoked when the posted message arrives. */
  readonly #resolve: () => void

  /** Posts a message across a fresh MessageChannel and resolves on delivery. */
  constructor(resolve: () => void) {
    this.#channel = new MessageChannel()
    this.#resolve = resolve
    this.#channel.port1.onmessage = this.#onMessage
    this.#channel.port2.postMessage(null)
  }

  /** Closes both ports and resolves the awaiting Promise. */
  #onMessage = (): void => {
    this.#channel.port1.close()
    this.#channel.port2.close()
    this.#resolve()
  }
}

/**
 * Yields to the browser macrotask queue via `MessageChannel` (zero 4ms timer clamp) or
 * `setTimeout(0)`.
 */
function yieldMacrotask(): Promise<void> {
  if (typeof MessageChannel === 'function') {
    return new Promise<void>((resolve) => {
      new MacrotaskYielder(resolve)
    })
  }
  return new Promise<void>((resolve) => setTimeout(resolve, 0))
}

/** Yields to the next idle callback window when available, falling back to a macrotask yield. */
function yieldIdleSlot(): Promise<void> {
  /** Optional browser `requestIdleCallback` API on globalThis. */
  const ric = (
    globalThis as {
      readonly requestIdleCallback?: (cb: () => void, opts?: { readonly timeout?: number }) => void
    }
  ).requestIdleCallback
  if (typeof ric === 'function') {
    return new Promise<void>((resolve) => {
      ric(resolve, { timeout: 50 })
    })
  }
  return yieldMacrotask()
}

/** Yields one scheduling slot according to `mode` (`'idle'` or `'transition'`). */
export async function yieldChunkSlot(mode: IChunkScheduleMode): Promise<void> {
  if (mode === 'idle') {
    await yieldIdleSlot()
    return
  }
  await yieldMacrotask()
  if (chunkTransitionRunner !== undefined) {
    /** Captured UI transition runner reference. */
    const run = chunkTransitionRunner
    await new Promise<void>((resolve) => {
      run(resolve)
    })
  }
}

/**
 * Processes `items` in chunks of `chunkSize`, yielding via `requestIdleCallback` / `MessageChannel`
 * / `startTransition` between chunks and stopping immediately whenever `signal?.aborted` becomes
 * true.
 */
export async function runChunkedWork<T>(
  items: readonly T[],
  chunkSize: number,
  mode: IChunkScheduleMode,
  signal: AbortSignal | undefined,
  step: (chunk: readonly T[], startIndex: number) => void
): Promise<IChunkedWorkResult> {
  /** Clamped positive chunk size (>= 1). */
  const size = Math.max(1, Math.floor(chunkSize))
  /** Number of items processed so far. */
  let processed = 0
  /** Number of chunks executed so far. */
  let chunks = 0

  for (let start = 0; start < items.length; start += size) {
    if (signal?.aborted) return { completed: false, processed, chunks }
    /** Exclusive slice end index for this chunk. */
    const end = Math.min(items.length, start + size)
    /** Current chunk slice passed to `step`. */
    const chunk = items.slice(start, end)
    step(chunk, start)
    processed = end
    chunks += 1
    if (end < items.length) {
      if (signal?.aborted) return { completed: false, processed, chunks }
      await yieldChunkSlot(mode)
      if (signal?.aborted) return { completed: false, processed, chunks }
    }
  }
  return { completed: !(signal?.aborted ?? false), processed, chunks }
}
