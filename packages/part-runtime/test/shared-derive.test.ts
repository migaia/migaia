/**
 * A synchronous derive read by many components (each row of a list template, say) runs once per
 * change of its inputs: every reader passes the same store values, so they share the last result
 * instead of each recomputing it.
 */
import { describe, expect, it, vi } from 'vitest'
import { SharedDeriveResult } from '../src/index.ts'

describe('shared derive result', () => {
  it('computes once for equal inputs and again when one input changes', () => {
    /** Shared result of one derive. */
    const shared = new SharedDeriveResult<number>()
    /** Derive body counting its runs. */
    const compute = vi.fn((deps: { readonly items: readonly number[] }) => deps.items.length)
    /** Store value every reader passes. */
    const items = [1, 2, 3]
    /** Results of 100 readers of the same inputs. */
    const reads = Array.from({ length: 100 }, () => shared.read([items, 'en'], { items }, compute))
    expect([new Set(reads).size, reads[0], compute.mock.calls.length]).toEqual([1, 3, 1])
    /** Next store value. */
    const next = [1, 2]
    expect(shared.read([next, 'en'], { items: next }, compute)).toBe(2)
    expect(shared.read([next, 'zh'], { items: next }, compute)).toBe(2)
    expect(compute.mock.calls.length).toBe(3)
  })
})
