/**
 * Structural-sharing state patch engine (`framework/core/patch.ts`): Supports `set`, `merge`,
 * `remove`, `insert` (`at`, `index`, `match`), and `move` (`fromIndex`, `match`, `toIndex`, `at`,
 * `toMatch`) in single-pass O(n) work per operation. Throws registered coded errors
 * (`STATE_PATCH_INVALID`, `STATE_PATCH_TARGET_MISSING`) on invalid targets or unmatched criteria.
 */
import { CoreErrorCode, createCoreError } from './error-code.ts'
import { coreErrorText } from './text.ts'

/** One structural-sharing state patch operation. */
export type IStatePatchOp =
  | {
      readonly op: 'set'
      readonly path: string
      readonly value: unknown
      readonly match?: Readonly<Record<string, unknown>>
    }
  | {
      readonly op: 'merge'
      readonly path: string
      readonly value: Record<string, unknown>
      readonly match?: Readonly<Record<string, unknown>>
    }
  | {
      readonly op: 'remove'
      readonly path: string
      readonly match?: Readonly<Record<string, unknown>>
    }
  | {
      readonly op: 'insert'
      readonly path: string
      readonly value: unknown
      readonly at?: 'start' | 'end' | 'before' | 'after'
      readonly index?: number
      readonly match?: Readonly<Record<string, unknown>>
    }
  | {
      readonly op: 'move'
      readonly path: string
      readonly fromIndex?: number
      readonly match?: Readonly<Record<string, unknown>>
      readonly toIndex?: number
      readonly at?: 'start' | 'end' | 'before' | 'after'
      readonly toMatch?: Readonly<Record<string, unknown>>
    }

/** True when `value` is a plain non-array, non-null object record. */
function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** Returns true when `item` is an object whose fields match every entry in `criteria`. */
function matchesCriteria(item: unknown, criteria: Readonly<Record<string, unknown>>): boolean {
  if (item === null || typeof item !== 'object') return false
  /** Record view of the candidate element. */
  const record = item as Record<string, unknown>
  for (const [key, expected] of Object.entries(criteria)) {
    if (!Object.is(record[key], expected)) return false
  }
  return true
}

/**
 * Finds the unique element index matching `criteria` in a single O(n) scan. Throws
 * `STATE_PATCH_INVALID` when multiple elements match and `STATE_PATCH_TARGET_MISSING` when none
 * match.
 */
function findUniqueMatchIndex(
  list: readonly unknown[],
  criteria: Readonly<Record<string, unknown>>,
  path: string
): number {
  /** First matched index found during the linear scan (`-1` while unmatched). */
  let found = -1
  for (let i = 0; i < list.length; i += 1) {
    if (!matchesCriteria(list[i], criteria)) continue
    if (found >= 0) {
      throw createCoreError(
        CoreErrorCode.STATE_PATCH_INVALID,
        coreErrorText.statePatchInvalid(path, 'match-ambiguous')
      )
    }
    found = i
  }
  if (found < 0) {
    throw createCoreError(
      CoreErrorCode.STATE_PATCH_TARGET_MISSING,
      coreErrorText.statePatchTargetMissing(path, 'match target not found')
    )
  }
  return found
}

/** Clamps a numeric index into `[0, max]`. */
function clampIndex(value: number, max: number): number {
  if (value <= 0) return 0
  if (value >= max) return max
  return Math.trunc(value)
}

/** Inserts `op.value` into an array copy in O(n) using `at`, `match`, or `index` addressing. */
function applyArrayInsert(
  target: unknown,
  op: Extract<IStatePatchOp, { readonly op: 'insert' }>
): readonly unknown[] {
  if (target !== undefined && !Array.isArray(target)) {
    throw createCoreError(
      CoreErrorCode.STATE_PATCH_INVALID,
      coreErrorText.statePatchInvalid(op.path, 'not-array')
    )
  }
  /** Existing array elements (or empty array if target was not yet created). */
  const arr = Array.isArray(target) ? target : []
  /** Resolved 0-based insertion offset within `[0, arr.length]`. */
  let pos = arr.length
  if (op.at === 'start') {
    pos = 0
  } else if (op.at === 'end') {
    pos = arr.length
  } else if (op.match !== undefined) {
    /** Unique index of the element matching `op.match`. */
    const found = findUniqueMatchIndex(arr, op.match, op.path)
    pos = op.at === 'before' ? found : found + 1
  } else if (op.index !== undefined) {
    pos = clampIndex(op.at === 'after' ? op.index + 1 : op.index, arr.length)
  }
  return [...arr.slice(0, pos), op.value, ...arr.slice(pos)]
}

/**
 * Moves one element inside an array copy in O(n) using `fromIndex`/`match` and
 * `toIndex`/`at`/`toMatch`.
 */
function applyArrayMove(
  target: unknown,
  op: Extract<IStatePatchOp, { readonly op: 'move' }>
): readonly unknown[] {
  if (!Array.isArray(target)) {
    throw createCoreError(
      CoreErrorCode.STATE_PATCH_INVALID,
      coreErrorText.statePatchInvalid(op.path, 'not-array')
    )
  }
  /** Source index resolved from `match` or `fromIndex`. */
  const from =
    op.match !== undefined ? findUniqueMatchIndex(target, op.match, op.path) : (op.fromIndex ?? -1)
  if (!Number.isInteger(from) || from < 0 || from >= target.length) {
    throw createCoreError(
      CoreErrorCode.STATE_PATCH_TARGET_MISSING,
      coreErrorText.statePatchTargetMissing(op.path, 'move source index out of range')
    )
  }
  /** Element being relocated. */
  const moved = target[from]
  /** Remaining elements after removing `from` in O(n). */
  const rest = [...target.slice(0, from), ...target.slice(from + 1)]
  /** Destination index inside `rest`. */
  let to = rest.length
  if (op.at === 'start') {
    to = 0
  } else if (op.at === 'end') {
    to = rest.length
  } else if (op.toMatch !== undefined) {
    /** Unique anchor index inside `rest` matching `toMatch`. */
    const found = findUniqueMatchIndex(rest, op.toMatch, op.path)
    to = op.at === 'before' ? found : found + 1
  } else if (op.toIndex !== undefined) {
    to = clampIndex(op.at === 'after' ? op.toIndex + 1 : op.toIndex, rest.length)
  }
  return [...rest.slice(0, to), moved, ...rest.slice(to)]
}

/** Shallowly merges `value` into a plain-object `target` (treating `undefined` as `{}`). */
function applyObjectMerge(
  target: unknown,
  value: unknown,
  path: string
): Readonly<Record<string, unknown>> {
  if (!isPlainRecord(value)) {
    throw createCoreError(
      CoreErrorCode.STATE_PATCH_INVALID,
      coreErrorText.statePatchInvalid(path, 'merge value must be a plain object')
    )
  }
  if (target !== undefined && !isPlainRecord(target)) {
    throw createCoreError(
      CoreErrorCode.STATE_PATCH_INVALID,
      coreErrorText.statePatchInvalid(path, 'not-object')
    )
  }
  return target === undefined ? { ...value } : { ...target, ...value }
}

/** Applies a `match`-targeted `set`, `merge`, or `remove` operation to an array target in O(n). */
function applyMatchedArrayOp(
  target: unknown,
  op: Extract<IStatePatchOp, { readonly op: 'set' | 'merge' | 'remove' }>
): readonly unknown[] {
  if (!Array.isArray(target)) {
    throw createCoreError(
      CoreErrorCode.STATE_PATCH_INVALID,
      coreErrorText.statePatchInvalid(op.path, 'not-array')
    )
  }
  /** Unique index of the matched element inside `target`. */
  const found = findUniqueMatchIndex(target, op.match!, op.path)
  if (op.op === 'remove') {
    return [...target.slice(0, found), ...target.slice(found + 1)]
  }
  /** Shallow copy of the array preserving identity of untouched elements. */
  const copy = target.slice()
  copy[found] = op.op === 'merge' ? applyObjectMerge(copy[found], op.value, op.path) : op.value
  return copy
}

/** Applies a leaf patch operation directly to `target`. */
function applyLeafOp(target: unknown, op: IStatePatchOp): unknown {
  if (op.op === 'insert') return applyArrayInsert(target, op)
  if (op.op === 'move') return applyArrayMove(target, op)
  if (op.match !== undefined) return applyMatchedArrayOp(target, op)
  if (op.op === 'merge') return applyObjectMerge(target, op.value, op.path)
  if (op.op === 'set') return op.value
  return target
}

/** Applies one patch operation along `segments` starting at `offset` with structural sharing. */
function applySegments(
  base: unknown,
  segments: readonly string[],
  offset: number,
  op: IStatePatchOp
): unknown {
  if (offset >= segments.length) return applyLeafOp(base, op)
  /** Current path segment key or numeric array index. */
  const head = segments[offset]
  /** True when `head` is the final segment of the path. */
  const isLast = offset === segments.length - 1
  if (Array.isArray(base)) {
    /** Numeric array index parsed from `head`. */
    const idx = Number(head)
    if (!Number.isInteger(idx) || idx < 0 || idx >= base.length) {
      throw createCoreError(
        CoreErrorCode.STATE_PATCH_TARGET_MISSING,
        coreErrorText.statePatchTargetMissing(op.path, `array index "${head}" out of range`)
      )
    }
    /** Shallow array copy for structural sharing. */
    const copy = base.slice()
    if (isLast) {
      if (op.op === 'remove' && op.match === undefined) copy.splice(idx, 1)
      else copy[idx] = applyLeafOp(copy[idx], op)
    } else {
      copy[idx] = applySegments(copy[idx], segments, offset + 1, op)
    }
    return copy
  }
  /** Shallow object copy for structural sharing. */
  const obj =
    base !== null && typeof base === 'object' ? { ...(base as Record<string, unknown>) } : {}
  if (isLast) {
    if (op.op === 'remove' && op.match === undefined) delete obj[head]
    else obj[head] = applyLeafOp(obj[head], op)
  } else {
    obj[head] = applySegments(obj[head], segments, offset + 1, op)
  }
  return obj
}

/** Applies a batch of structural-sharing patch operations transactionally in O(n) per op. */
export function applyStatePatch<S>(base: S, ops: readonly IStatePatchOp[]): S {
  /** Running state accumulator across all patch operations. */
  let next: unknown = base
  for (const op of ops) {
    /** Non-empty dot-separated path segments. */
    const segments = op.path.split('.').filter(Boolean)
    if (segments.length === 0) {
      throw createCoreError(
        CoreErrorCode.STATE_PATCH_INVALID,
        coreErrorText.statePatchInvalid(op.path, 'path must not be empty')
      )
    }
    next = applySegments(next, segments, 0, op)
  }
  return next as S
}
