/**
 * Entry copy along a path inside a prop value: a text nested in a prop value (a column label at
 * `[index, 'label']` of `columns`) is taken from the stored value into the draft value without
 * touching the rest of it.
 */
import { defineHelper } from '@migaia/part-host'

/** Entry `key` of `value` when it is an object or array; undefined otherwise. */
function entryOf(value: unknown, key: string | number): unknown {
  return value !== null && typeof value === 'object'
    ? (value as Record<string | number, unknown>)[key]
    : undefined
}

/**
 * Copy of prop value `current` with the entry at `path` taken from `stored`; undefined when either
 * value does not reach the path, so the draft is left as it is.
 */
export function withStoredEntry(
  current: unknown,
  stored: unknown,
  path: readonly (string | number)[]
): unknown {
  if (path.length === 0) return undefined
  /** Copy of the draft value, changed only at the path. */
  const value: unknown = structuredClone(current)
  /** Holder of the entry in the draft copy, walked down the path. */
  let holder = value
  /** Holder of the entry in the stored value, walked down the same path. */
  let source = stored
  for (let i = 0; i < path.length - 1; i++) {
    holder = entryOf(holder, path[i] as string | number)
    source = entryOf(source, path[i] as string | number)
  }
  if (holder === null || typeof holder !== 'object') return undefined
  if (source === null || typeof source !== 'object') return undefined
  /** Key of the text in its holder. */
  const key = path[path.length - 1] as string | number
  ;(holder as Record<string | number, unknown>)[key] = entryOf(source, key)
  return value
}

export default defineHelper({})
