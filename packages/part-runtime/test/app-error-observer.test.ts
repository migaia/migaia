/**
 * A dev tool can watch every unmatched application error without taking part in its handling: an
 * observer sees each error reported with `reportAppError` whether or not a shell sink is mounted,
 * and its presence never changes where the error goes (the fallback to runtime error listeners
 * still runs when no sink is mounted). A failing observer does not break the report.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { onRuntimeError } from '../src/index.ts'
import { observeAppErrors, registerErrorSink, reportAppError } from '../src/shell/index.ts'

/** Detach callbacks run after each test. */
const detach: (() => void)[] = []

afterEach(() => {
  for (const off of detach.splice(0)) off()
})

describe('app error observers', () => {
  it('see errors with and without a sink and leave the fallback in place', () => {
    /** Errors observed. */
    const observed: unknown[] = []
    /** Errors that reached runtime listeners (the fallback). */
    const fallback: unknown[] = []
    detach.push(observeAppErrors((error) => observed.push(error)))
    detach.push(onRuntimeError((error) => fallback.push(error)))
    /** Error reported without a sink. */
    const first = new Error('first')
    reportAppError(first)
    expect(observed).toEqual([first])
    expect(fallback).toEqual([first])
    /** Errors the sink received. */
    const sunk: unknown[] = []
    detach.push(registerErrorSink((error) => sunk.push(error)))
    /** Error reported with a sink. */
    const second = new Error('second')
    reportAppError(second)
    expect(observed).toEqual([first, second])
    expect(sunk).toEqual([second])
    expect(fallback).toEqual([first])
  })

  it('isolates a failing observer', () => {
    /** Errors the sink received. */
    const sunk: unknown[] = []
    detach.push(
      observeAppErrors(() => {
        throw new Error('observer broke')
      })
    )
    detach.push(registerErrorSink((error) => sunk.push(error)))
    /** Reported error. */
    const error = new Error('kept')
    reportAppError(error)
    expect(sunk).toEqual([error])
  })
})
