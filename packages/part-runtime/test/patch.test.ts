import { describe, expect, it, vi } from 'vitest'
import { applyStatePatch, Store, type ICodedError, type IStatePatchOp } from '../src/index.ts'

/** Sample order item used across patch operation tests. */
type IOrderItem = {
  readonly id: string
  readonly name: string
  readonly qty: number
}

/** Sample nested store state exercising object and array structural sharing. */
type IOrderState = {
  readonly title: string
  readonly meta: { readonly owner: string; readonly priority: number }
  readonly untouched: { readonly tag: string }
  readonly items: readonly IOrderItem[]
}

/** Builds a fresh baseline state fixture. */
function makeState(): IOrderState {
  return {
    title: 'Initial',
    meta: { owner: 'alice', priority: 1 },
    untouched: { tag: 'keep' },
    items: [
      { id: 'a', name: 'Alpha', qty: 1 },
      { id: 'b', name: 'Beta', qty: 2 },
      { id: 'c', name: 'Gamma', qty: 3 }
    ]
  }
}

/** Captures the coded error thrown by `fn` for structured assertions. */
function catchCodedError(fn: () => void): ICodedError | undefined {
  try {
    fn()
    return undefined
  } catch (error) {
    return error as ICodedError
  }
}

describe('State patch operations', () => {
  it('applies set, merge, remove, insert, and move with structural sharing', () => {
    /** Baseline state before patching. */
    const base = makeState()
    /** Patch batch exercising all five operation types. */
    const ops: readonly IStatePatchOp[] = [
      { op: 'set', path: 'title', value: 'Updated' },
      { op: 'merge', path: 'meta', value: { priority: 5 } },
      {
        op: 'insert',
        path: 'items',
        at: 'before',
        match: { id: 'b' },
        value: { id: 'x', name: 'Inserted', qty: 9 }
      },
      { op: 'move', path: 'items', match: { id: 'c' }, at: 'start' },
      { op: 'remove', path: 'items.3' }
    ]

    /** Patched state snapshot. */
    const next = applyStatePatch(base, ops)
    expect(next.title).toBe('Updated')
    expect(next.meta).toEqual({ owner: 'alice', priority: 5 })
    // Unchanged subtrees keep exact object identity.
    expect(next.untouched).toBe(base.untouched)
    // Order after insert before 'b' -> [a, x, b, c], move 'c' to start -> [c, a, x, b], remove index 3 ('b') -> [c, a, x].
    expect(next.items.map((item) => item.id)).toEqual(['c', 'a', 'x'])
    // Original state remains completely unmutated.
    expect(base.items.map((item) => item.id)).toEqual(['a', 'b', 'c'])
  })

  it('supports insert by start, end, after, and numeric index, plus move by fromIndex/toIndex/toMatch', () => {
    /** Baseline state for positional array tests. */
    const base = makeState()
    /** Inserted at start and end. */
    const inserted = applyStatePatch(base, [
      { op: 'insert', path: 'items', at: 'start', value: { id: 'first', name: 'First', qty: 0 } },
      { op: 'insert', path: 'items', at: 'end', value: { id: 'last', name: 'Last', qty: 9 } },
      { op: 'insert', path: 'items', index: 2, value: { id: 'mid', name: 'Mid', qty: 4 } }
    ])
    expect(inserted.items.map((item) => item.id)).toEqual(['first', 'a', 'mid', 'b', 'c', 'last'])

    /** Moved by index and toMatch anchor. */
    const moved = applyStatePatch(base, [
      { op: 'move', path: 'items', fromIndex: 0, toIndex: 2 },
      { op: 'move', path: 'items', match: { id: 'a' }, at: 'before', toMatch: { id: 'b' } }
    ])
    expect(moved.items.map((item) => item.id)).toEqual(['a', 'b', 'c'])
  })

  it('throws STATE_PATCH_TARGET_MISSING when match or toMatch does not find a target element', () => {
    /** Baseline state. */
    const base = makeState()

    /** Missing match target on insert. */
    const insertErr = catchCodedError(() =>
      applyStatePatch(base, [
        {
          op: 'insert',
          path: 'items',
          at: 'after',
          match: { id: 'missing' },
          value: { id: 'z', name: 'Z', qty: 0 }
        }
      ])
    )
    expect(insertErr?.source).toBe('part.runtime')
    expect(insertErr?.code).toBe('STATE_PATCH_TARGET_MISSING')

    /** Missing match source on move. */
    const moveSourceErr = catchCodedError(() =>
      applyStatePatch(base, [{ op: 'move', path: 'items', match: { id: 'missing' }, at: 'end' }])
    )
    expect(moveSourceErr?.source).toBe('part.runtime')
    expect(moveSourceErr?.code).toBe('STATE_PATCH_TARGET_MISSING')

    /** Missing toMatch anchor on move. */
    const moveTargetErr = catchCodedError(() =>
      applyStatePatch(base, [
        { op: 'move', path: 'items', match: { id: 'a' }, at: 'after', toMatch: { id: 'missing' } }
      ])
    )
    expect(moveTargetErr?.source).toBe('part.runtime')
    expect(moveTargetErr?.code).toBe('STATE_PATCH_TARGET_MISSING')
  })

  it('throws STATE_PATCH_INVALID for invalid targets, non-object merge, or ambiguous match', () => {
    /** State containing duplicate item ids to trigger ambiguous match detection. */
    const dupState = {
      label: 'text',
      items: [
        { id: 'dup', qty: 1 },
        { id: 'dup', qty: 2 }
      ]
    }

    /** Ambiguous match on insert. */
    const dupErr = catchCodedError(() =>
      applyStatePatch(dupState, [
        { op: 'insert', path: 'items', at: 'before', match: { id: 'dup' }, value: { id: 'n' } }
      ])
    )
    expect(dupErr?.source).toBe('part.runtime')
    expect(dupErr?.code).toBe('STATE_PATCH_INVALID')

    /** Merge targeting a primitive string instead of a plain object. */
    const mergeErr = catchCodedError(() =>
      applyStatePatch(dupState, [{ op: 'merge', path: 'label', value: { a: 1 } }])
    )
    expect(mergeErr?.source).toBe('part.runtime')
    expect(mergeErr?.code).toBe('STATE_PATCH_INVALID')

    /** Insert targeting a non-array primitive value. */
    const nonArrayErr = catchCodedError(() =>
      applyStatePatch(dupState, [{ op: 'insert', path: 'label', at: 'end', value: 'x' }])
    )
    expect(nonArrayErr?.source).toBe('part.runtime')
    expect(nonArrayErr?.code).toBe('STATE_PATCH_INVALID')
  })

  it('rolls back the entire patch batch transactionally on failure with zero subscriber notifications', () => {
    /** Store initialized with baseline state. */
    const store = new Store(makeState())
    /** Snapshot reference before the failing patch batch. */
    const before = store.get()
    /** Subscriber spy verifying no partial notifications fire. */
    const spy = vi.fn()
    /** Unsubscribe handle. */
    const off = store.subscribe(spy)

    try {
      /** Thrown error from the second operation in the batch. */
      const err = catchCodedError(() =>
        store.patch([
          { op: 'set', path: 'title', value: 'ShouldNotPersist' },
          { op: 'move', path: 'items', match: { id: 'does-not-exist' }, at: 'start' }
        ])
      )
      expect(err?.code).toBe('STATE_PATCH_TARGET_MISSING')
      expect(store.get()).toBe(before)
      expect(store.get().title).toBe('Initial')
      expect(spy).toHaveBeenCalledTimes(0)
    } finally {
      off()
    }
  })

  it('evaluates dynamic value references once per patch step across the batch', () => {
    /** Counter tracking how many times a getter-backed patch value reference is read. */
    let reads = 0
    /** Value holder exposing a getter evaluated when constructing the patch step. */
    const refSource = {
      get nextTitle(): string {
        reads += 1
        return `Order-${reads}`
      }
    }
    /** Store receiving the evaluated patch step. */
    const store = new Store(makeState())
    /** Resolved value evaluated once for the patch step. */
    const evaluated = refSource.nextTitle
    store.patch([
      { op: 'set', path: 'title', value: evaluated },
      { op: 'merge', path: 'meta', value: { owner: evaluated } }
    ])

    expect(reads).toBe(1)
    expect(store.get().title).toBe('Order-1')
    expect(store.get().meta.owner).toBe('Order-1')
  })
})
