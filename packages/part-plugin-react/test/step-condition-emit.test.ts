/**
 * A step `when` is emitted only as the test of an `if`, which already coerces to a boolean, so the
 * generated condition is the bare operand: wrapping it in `Boolean(...)` is redundant and trips the
 * generated code's lint.
 */
import { describe, expect, it } from 'vitest'
import { emitRuntimeCondition } from '../src/emitters/events-values.ts'

/** Emit context; the event operand reads nothing from it. */
const ECTX = {} as Parameters<typeof emitRuntimeCondition>[0]

describe('step condition emit', () => {
  it('emits a single operand without a Boolean wrapper', () => {
    expect(emitRuntimeCondition(ECTX, { $event: true }, {})).not.toContain('Boolean(')
  })

  it('emits negation and conjunction of operands without Boolean wrappers', () => {
    /** Condition: not the event, and the event. */
    const code = emitRuntimeCondition(
      ECTX,
      { $and: [{ $not: { $event: true } }, { $event: true }] },
      {}
    )
    expect(code).not.toContain('Boolean(')
    expect(code.startsWith('(!(')).toBe(true)
  })
})
