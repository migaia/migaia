/**
 * Multi-store atomic transaction runtime (`framework/core/transaction.ts`, State R15): Captures
 * pre-transaction snapshots across participating stores, suppresses intermediate subscriber
 * notifications during `fn`, emits EXACTLY ONE notification per modified store on commit, and rolls
 * back EVERY participating store with zero partial state on thrown error/rejection.
 */
import { CoreErrorCode, createCoreError } from './error-code.ts'
import { coreErrorText } from './text.ts'

/** Minimal batch/rollback interface implemented by built-in `Store` instances. */
export type ITransactionalStore<S = unknown> = {
  get(): S
  beginBatch(): S
  commitBatch(): void
  rollbackBatch(snapshot: S): void
}

/** Internal record pairing a participating store with its pre-transaction state snapshot. */
type ITransactionEntry = {
  readonly store: ITransactionalStore<unknown>
  readonly snapshot: unknown
}

/** True when `candidate` implements the `beginBatch`/`commitBatch`/`rollbackBatch` contract. */
export function isTransactionalStore(
  candidate: unknown
): candidate is ITransactionalStore<unknown> {
  if (candidate === null || typeof candidate !== 'object') return false
  /** Typed view over candidate properties. */
  const obj = candidate as Record<string, unknown>
  return (
    typeof obj.get === 'function' &&
    typeof obj.beginBatch === 'function' &&
    typeof obj.commitBatch === 'function' &&
    typeof obj.rollbackBatch === 'function'
  )
}

/** True when `value` is a Promise or Promise-like thenable. */
function isPromiseLike<T>(value: unknown): value is PromiseLike<T> {
  return (
    value !== null &&
    (typeof value === 'object' || typeof value === 'function') &&
    typeof (value as { readonly then?: unknown }).then === 'function'
  )
}

/** Commits all participating stores in declaration order (each modified store emits once). */
function commitEntries(entries: readonly ITransactionEntry[]): void {
  for (const entry of entries) {
    entry.store.commitBatch()
  }
}

/** Rolls back every participating store in reverse order to its pre-transaction snapshot. */
function rollbackEntries(entries: readonly ITransactionEntry[]): void {
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    entries[i].store.rollbackBatch(entries[i].snapshot)
  }
}

/**
 * Runs `fn` atomically across `stores`:
 *
 * - Suppresses intermediate notifications while inside `fn`;
 * - On success: commits every store so each modified store notifies subscribers EXACTLY ONCE;
 * - On sync throw or async rejection: rolls back EVERY participating store to its initial snapshot
 *   and rethrows the original error unchanged.
 */
export function runTransaction<T>(
  stores: readonly ITransactionalStore<any>[],
  fn: () => Promise<T>
): Promise<T>
export function runTransaction<T>(stores: readonly ITransactionalStore<any>[], fn: () => T): T
export function runTransaction<T>(
  stores: readonly ITransactionalStore<any>[],
  fn: () => T | Promise<T>
): T | Promise<T> {
  /** Deduplicated participating store list preserving declaration order. */
  const seen = new Set<unknown>()
  /** Started transaction entries holding pre-transaction snapshots. */
  const entries: ITransactionEntry[] = []

  for (const candidate of stores) {
    if (seen.has(candidate)) continue
    seen.add(candidate)
    if (!isTransactionalStore(candidate)) {
      rollbackEntries(entries)
      throw createCoreError(
        CoreErrorCode.TRANSACTION_UNSUPPORTED_STORE,
        coreErrorText.transactionUnsupportedStore()
      )
    }
    /** Pre-transaction snapshot captured when batching starts. */
    const snapshot = candidate.beginBatch()
    entries.push({ store: candidate, snapshot })
  }

  /** Return value (or Promise) produced by `fn`. */
  let result: T | Promise<T>
  try {
    result = fn()
  } catch (error) {
    rollbackEntries(entries)
    throw error
  }

  if (isPromiseLike<T>(result)) {
    return Promise.resolve(result).then(
      (resolved) => {
        commitEntries(entries)
        return resolved
      },
      (error: unknown) => {
        rollbackEntries(entries)
        throw error
      }
    )
  }

  commitEntries(entries)
  return result
}
