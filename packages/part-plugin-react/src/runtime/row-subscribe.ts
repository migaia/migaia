/**
 * High-performance React subscription & incremental derive hooks
 * (`framework/react/row-subscribe.ts`, State R17):
 *
 * - `useStoreRowKeys` subscribes a template container ONLY to the ordered key array so editing one
 *   cell in 1,000 rows does NOT re-render the parent container;
 * - `useStoreRowByKey` subscribes one memoized `RowItem` to its exact row in O(1) via WeakMap-cached
 *   key index;
 * - `useIncrementalDerive` runs `IncrementalDeriveRunner` synchronously or on a chunked
 *   `idle`/`transition` schedule with `AbortController` cancellation on stale runs.
 */
import { startTransition, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import {
  IncrementalDeriveRunner,
  registerChunkTransitionRunner,
  yieldChunkSlot,
  type IChunkScheduleMode,
  type IExternalStore,
  type IIncrementalCompute,
  type Store
} from '@migaia/part-runtime'
import type { IDeriveScheduleConfig } from '@migaia/part-host'

registerChunkTransitionRunner(startTransition)

/**
 * Store union accepted by row-level subscription hooks (built-in `Store` or external
 * `IExternalStore`).
 */
export type IRowSubscribableStore<S> = Store<S> | IExternalStore<S>

/** WeakMap caching O(1) `key -> row` lookup tables per immutable rows array reference. */
const rowKeyIndexCache = new WeakMap<readonly unknown[], Map<string, unknown>>()

/** Reads the current state snapshot from either a built-in `Store` or an external `IExternalStore`. */
function readAnyStore<S>(store: IRowSubscribableStore<S>): S {
  return 'get' in store ? store.get() : store.getState()
}

/** Builds or reuses an O(1) `key -> row` Map cached on the immutable `rows` array reference. */
function getRowIndexMap(rows: readonly unknown[], keyField: string): Map<string, unknown> {
  /** Cached key-to-row index for `rows`, if previously computed. */
  let map = rowKeyIndexCache.get(rows)
  if (map !== undefined) return map
  map = new Map<string, unknown>()
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i]
    const key =
      row !== null && typeof row === 'object' && keyField in (row as Record<string, unknown>)
        ? String((row as Record<string, unknown>)[keyField])
        : String(i)
    map.set(key, row)
  }
  rowKeyIndexCache.set(rows, map)
  return map
}

/** Extracts the ordered list of row keys from `rows` in O(n). */
function extractRowKeys(rows: readonly unknown[], keyField: string): readonly string[] {
  /** Key list aligned with `rows`. */
  const keys: string[] = Array.from({ length: rows.length }, () => '')
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i]
    keys[i] =
      row !== null && typeof row === 'object' && keyField in (row as Record<string, unknown>)
        ? String((row as Record<string, unknown>)[keyField])
        : String(i)
  }
  return keys
}

/** True when two string key arrays have identical length and elements in O(n). */
function keysEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false
  }
  return true
}

/**
 * Subscribes a list container ONLY to the ordered row keys of a store array. Editing a cell inside
 * row `i` preserves key order and returns the exact same array reference, avoiding any parent
 * container or sibling row re-render.
 */
export function useStoreRowKeys<S>(
  store: IRowSubscribableStore<S>,
  selectRows: (state: S) => unknown,
  keyField: string
): readonly string[] {
  /** Last emitted immutable rows array reference used for O(1) short-circuiting. */
  const lastRowsRef = useRef<unknown>(undefined)
  /** Cached stable key array returned while key order is unchanged. */
  const lastKeysRef = useRef<readonly string[]>([])

  return useSyncExternalStore(store.subscribe, () => {
    /** Selected rows value from the store. */
    const raw = selectRows(readAnyStore(store))
    if (Object.is(raw, lastRowsRef.current)) return lastKeysRef.current
    lastRowsRef.current = raw
    if (!Array.isArray(raw)) {
      if (lastKeysRef.current.length === 0) return lastKeysRef.current
      lastKeysRef.current = []
      return lastKeysRef.current
    }
    /** Newly extracted key list for the updated rows array. */
    const nextKeys = extractRowKeys(raw, keyField)
    if (keysEqual(lastKeysRef.current, nextKeys)) return lastKeysRef.current
    lastKeysRef.current = nextKeys
    return nextKeys
  })
}

/**
 * Subscribes a single memoized `RowItem` to its row object by `rowKey` (with O(1) index fast-path
 * and WeakMap-cached key-map fallback). Structural sharing guarantees sibling rows keep `===`
 * identity and never re-render when another row is edited.
 */
export function useStoreRowByKey<S, R = unknown>(
  store: IRowSubscribableStore<S>,
  selectRows: (state: S) => unknown,
  keyField: string,
  rowKey: string,
  hintIndex: number
): R | undefined {
  return useSyncExternalStore(store.subscribe, () => {
    /** Current rows array selected from the store. */
    const raw = selectRows(readAnyStore(store))
    if (!Array.isArray(raw)) return undefined
    /** O(1) fast-path check at `hintIndex` before consulting WeakMap index. */
    const candidate = raw[hintIndex]
    if (
      candidate !== undefined &&
      candidate !== null &&
      typeof candidate === 'object' &&
      String((candidate as Record<string, unknown>)[keyField]) === rowKey
    ) {
      return candidate as R
    }
    return getRowIndexMap(raw, keyField).get(rowKey) as R | undefined
  })
}

/** Optional scheduled incremental derive context passed when `schedule` is configured. */
export type IScheduledDeriveContext = {
  readonly signal: AbortSignal
  readonly chunk: number
  readonly mode: IChunkScheduleMode
}

/** Commits a scheduled derive result directly or inside React `startTransition`. */
function commitScheduledValue<R>(
  mode: IChunkScheduleMode,
  setter: (value: R) => void,
  value: R
): void {
  if (mode === 'transition') startTransition(() => setter(value))
  else setter(value)
}

/** Runs one scheduled incremental derive pass asynchronously, aborting cleanly if superseded. */
async function runScheduledDerivePass<I extends Readonly<Record<string, unknown>>, R>(
  runner: IncrementalDeriveRunner<I, R>,
  inputs: I,
  compute: (
    inputs: I,
    prevResult: R | undefined,
    changedKeys: readonly string[],
    ctx?: IScheduledDeriveContext
  ) => R | Promise<R>,
  mode: IChunkScheduleMode,
  chunk: number,
  signal: AbortSignal,
  seq: number,
  seqRef: { current: number },
  setter: (value: R) => void
): Promise<void> {
  await yieldChunkSlot(mode)
  if (signal.aborted || seq !== seqRef.current) return
  /** Evaluated synchronous or async result from incremental derive compute. */
  const next = await runner.evaluate(
    inputs,
    (inp, prev, changed) => compute(inp, prev, changed, { signal, chunk, mode }) as R
  )
  if (signal.aborted || seq !== seqRef.current) return
  commitScheduledValue(mode, setter, next)
}

/** Computes the initial synchronous state for `useIncrementalDerive` when `schedule` is active. */
function computeInitialScheduledValue<I extends Readonly<Record<string, unknown>>, R>(
  runner: IncrementalDeriveRunner<I, R>,
  inputs: I,
  compute: (
    inputs: I,
    prevResult: R | undefined,
    changedKeys: readonly string[],
    ctx?: IScheduledDeriveContext
  ) => R | Promise<R>
): R {
  return runner.evaluate(inputs, (inp, prev, changed) => {
    const initial = compute(inp, prev, changed)
    return initial instanceof Promise ? (prev as R) : initial
  })
}

/**
 * Evaluates an `incremental: true` (and optionally `schedule: { mode, chunk }`) derive hook.
 *
 * - Without `schedule`: evaluates synchronously inside `useMemo`, passing `(inputs, prevResult,
 *   changedKeys)`.
 * - With `schedule`: schedules work on `idle` or `transition` and aborts superseded runs via
 *   `AbortController`.
 */
export function useIncrementalDerive<I extends Readonly<Record<string, unknown>>, R>(
  inputs: I,
  deps: readonly unknown[],
  compute: (
    inputs: I,
    prevResult: R | undefined,
    changedKeys: readonly string[],
    ctx?: IScheduledDeriveContext
  ) => R | Promise<R>,
  schedule?: IDeriveScheduleConfig
): R {
  /** Persistent incremental runner retaining previous inputs and result across renders. */
  const runnerRef = useRef<IncrementalDeriveRunner<I, R> | null>(null)
  if (runnerRef.current === null) runnerRef.current = new IncrementalDeriveRunner<I, R>()
  /** Latest compute function ref avoiding stale closures in scheduled effects. */
  const computeRef = useRef(compute)
  computeRef.current = compute

  /** Synchronous evaluation when no chunked `schedule` is configured. */
  const syncValue = useMemo<R | undefined>(() => {
    if (schedule !== undefined) return undefined
    return runnerRef.current!.evaluate(inputs, computeRef.current as IIncrementalCompute<I, R>)
  }, [schedule === undefined, ...deps])

  /** Stateful value used when `schedule` defers computation to `idle` or `transition`. */
  const [scheduledValue, setScheduledValue] = useState<R>(() =>
    schedule === undefined
      ? (syncValue as R)
      : computeInitialScheduledValue(runnerRef.current!, inputs, computeRef.current)
  )
  /** Monotonic run counter dropping completions from superseded scheduled runs. */
  const seqRef = useRef(0)

  useEffect(() => {
    if (schedule === undefined) return
    /** AbortController cancelling stale scheduled work on dep change or unmount. */
    const controller = new AbortController()
    /** Sequence token identifying this scheduled run. */
    const seq = ++seqRef.current
    /** Scheduling mode (`'idle'` or `'transition'`). */
    const mode: IChunkScheduleMode = schedule.mode
    /** Chunk size forwarded to compute context. */
    const chunk = schedule.chunk ?? 50
    void runScheduledDerivePass(
      runnerRef.current!,
      inputs,
      computeRef.current,
      mode,
      chunk,
      controller.signal,
      seq,
      seqRef,
      setScheduledValue
    )
    return abortOnCleanup(controller)
  }, [schedule?.mode, schedule?.chunk, ...deps])

  return schedule === undefined ? (syncValue as R) : scheduledValue
}

/** Returns an effect cleanup that aborts `controller`. */
function abortOnCleanup(controller: AbortController): () => void {
  return () => controller.abort()
}
