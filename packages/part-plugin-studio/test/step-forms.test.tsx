/**
 * Step form helpers read the step catalog: a step's type is its catalog discriminant, a new step
 * carries the catalog defaults, dotted argument names read and write nested values, step lists are
 * keyed by event and path, and enum options are labelled in the UI language.
 */
import { describe, expect, it } from 'vitest'
import {
  followMove,
  newStep,
  optionLabel,
  readStepArg,
  stepListKey,
  stepArgTestId,
  stepTypeOf,
  writeStepArg
} from '../src/runtime-entry.ts'

/** Han script, the mark of a Chinese label. */
const HAN = /\p{Script=Han}/u

describe('step catalog helpers', () => {
  it('names the type of a step by its catalog discriminant', () => {
    expect(stepTypeOf({ dialog: 'confirm', title: { $t: 'x' } })).toBe('dialog')
    expect(stepTypeOf({ set: { store: 'ui', select: 'paid' }, value: true })).toBe('set')
    expect(stepTypeOf({ submitForm: true })).toBe('submitForm')
    expect(stepTypeOf({})).toBeUndefined()
  })

  it('builds a new step from the catalog defaults and the first unit ids', () => {
    expect(newStep('dialog', {})).toEqual({ dialog: 'confirm' })
    expect(newStep('all', {})).toEqual({ all: [] })
    expect(newStep('transaction', {})).toEqual({ transaction: { stores: [], steps: [] } })
    expect(newStep('effect', { effect: 'load-orders' })).toEqual({ effect: 'load-orders' })
    expect(newStep('set', { store: 'ui' })).toEqual({ set: { store: 'ui' } })
    expect(newStep('submitForm', {})).toEqual({ submitForm: true })
  })

  it('starts a dispatch step on the store with a reducer and its first action', () => {
    expect(
      newStep('dispatch', { store: 'ui', reducerStore: 'cart', reducerAction: 'add' })
    ).toEqual({ dispatch: { store: 'cart', type: 'add' } })
    // Without a reducer store the step falls back to the first store.
    expect(newStep('dispatch', { store: 'ui' })).toEqual({ dispatch: { store: 'ui' } })
  })

  it('reads and writes dotted argument names and drops emptied parents', () => {
    const step = { scrollTo: { top: 0 } }
    expect(readStepArg(step, 'scrollTo.top')).toBe(0)
    expect(writeStepArg(step, 'scrollTo.behavior', 'smooth')).toEqual({
      scrollTo: { top: 0, behavior: 'smooth' }
    })
    expect(writeStepArg({ download: { filename: 'a' } }, 'download.filename', undefined)).toEqual(
      {}
    )
    expect(step).toEqual({ scrollTo: { top: 0 } })
    expect(stepArgTestId('set.store')).toBe('step-arg-set-store')
  })
})

describe('step list helpers', () => {
  it('keys lists by event, so a drag never crosses into another chain', () => {
    expect(stepListKey('press', ['steps'])).not.toBe(stepListKey('click', ['steps']))
    expect(stepListKey('press', ['steps', 0, 'then'])).not.toBe(stepListKey('press', ['steps']))
  })

  it('keeps the open "more" area on the step it belongs to across a move', () => {
    expect(followMove(0, 1, 0)).toBe(1)
    expect(followMove(1, 1, 0)).toBe(0)
    expect(followMove(2, 0, 3)).toBe(1)
    expect(followMove(3, 0, 1)).toBe(3)
    expect(followMove(undefined, 0, 1)).toBeUndefined()
  })

  it('labels enum options in the UI language', () => {
    expect(optionLabel('scroll', 'top', 'zh')).toMatch(HAN)
    expect(optionLabel('scrollTo.behavior', 'smooth', 'en')).not.toBe('smooth')
    expect(optionLabel('scroll', 'unknown', 'zh')).toBe('unknown')
  })
})
