/**
 * Structural-sharing state patch engine (`framework/core/patch.ts`, State R4): Supports `set`,
 * `merge`, `remove`, `insert` (`at`, `index`, `match`), and `move` (`fromIndex`, `match`,
 * `toIndex`, `at`, `toMatch`) in single-pass O(n) work per operation.
 */

/** One structural-sharing state patch operation (State R4). */
export type IStatePatchOp =
  | { readonly op: 'set'; readonly path: string; readonly value: unknown }
  | { readonly op: 'merge'; readonly path: string; readonly value: Record<string, unknown> }
  | { readonly op: 'remove'; readonly path: string }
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

/** Finds the first element index matching `criteria` in a single O(n) scan, or `-1`. */
function findMatchIndex(
  list: readonly unknown[],
  criteria: Readonly<Record<string, unknown>>
): number {
  for (let i = 0; i < list.length; i += 1) {
    if (matchesCriteria(list[i], criteria)) return i
  }
  return -1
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
  /** Existing array elements (or empty array if target was not yet an array). */
  const arr = Array.isArray(target) ? target : []
  /** Resolved 0-based insertion offset within `[0, arr.length]`. */
  let pos = arr.length
  if (op.at === 'start') {
    pos = 0
  } else if (op.at === 'end') {
    pos = arr.length
  } else if (op.match !== undefined) {
    /** Index of the first element matching `op.match`. */
    const found = findMatchIndex(arr, op.match)
    if (found >= 0) pos = op.at === 'before' ? found : found + 1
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
): unknown {
  if (!Array.isArray(target) || target.length <= 1) return target
  /** Source index resolved from `match` or `fromIndex`. */
  const from = op.match !== undefined ? findMatchIndex(target, op.match) : (op.fromIndex ?? -1)
  if (from < 0 || from >= target.length) return target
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
    /** Anchor index inside `rest` matching `toMatch`. */
    const found = findMatchIndex(rest, op.toMatch)
    if (found >= 0) to = op.at === 'before' ? found : found + 1
  } else if (op.toIndex !== undefined) {
    to = clampIndex(op.at === 'after' ? op.toIndex + 1 : op.toIndex, rest.length)
  }
  return [...rest.slice(0, to), moved, ...rest.slice(to)]
}

/** Applies a leaf patch operation directly to `target`. */
function applyLeafOp(target: unknown, op: IStatePatchOp): unknown {
  if (op.op === 'insert') return applyArrayInsert(target, op)
  if (op.op === 'move') return applyArrayMove(target, op)
  if (
    op.op === 'merge' &&
    typeof target === 'object' &&
    target !== null &&
    !Array.isArray(target)
  ) {
    return { ...(target as Record<string, unknown>), ...op.value }
  }
  if (op.op === 'set' || op.op === 'merge') return op.value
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
    /** Shallow array copy for structural sharing. */
    const copy = base.slice()
    if (isLast) {
      if (op.op === 'remove') copy.splice(idx, 1)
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
    if (op.op === 'remove') delete obj[head]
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
    next = applySegments(next, segments, 0, op)
  }
  return next as S
}
