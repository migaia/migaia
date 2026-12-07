/**
 * In a dev preview, problems the person would see in the console reach the dev server so the agent
 * can read them: uncaught errors, unhandled rejections, unmatched app errors (a failed request in
 * an event chain), runtime errors, and render errors caught by a boundary. One error object is sent
 * once even when several channels carry it, bursts are capped, and stopping detaches everything.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { reportError } from '@migaia/part-runtime'
import { reportAppError } from '@migaia/part-runtime/shell'
import { errorOutlet } from '../src/shell/error-outlet.ts'
import { PreviewProblemReporter, type IPreviewProblem } from '../src/shell/dev-problem-reporter.tsx'

/** Reporters stopped after each test. */
const running: PreviewProblemReporter[] = []

afterEach(() => {
  for (const reporter of running.splice(0)) reporter.stop()
  errorOutlet.clear()
})

/** Starts a reporter on a fresh event target; returns the target and the problems sent. */
function start(maxPerWindow?: number) {
  /** Window stand-in. */
  const target = new EventTarget()
  /** Problems sent. */
  const sent: IPreviewProblem[] = []
  const reporter = new PreviewProblemReporter({
    target,
    send: (problem) => sent.push(problem),
    page: () => '/orders',
    now: () => 5,
    ...(maxPerWindow === undefined ? {} : { maxPerWindow })
  })
  reporter.start()
  running.push(reporter)
  return { target, sent }
}

/** Event of `type` carrying `fields` like a browser ErrorEvent or rejection event. */
function event(type: string, fields: Record<string, unknown>): Event {
  return Object.assign(new Event(type), fields)
}

describe('preview problem reporter', () => {
  it('sends each channel once with the page it happened on', () => {
    const { target, sent } = start()
    /** Uncaught error. */
    const uncaught = new TypeError('x is undefined')
    target.dispatchEvent(event('error', { error: uncaught, message: uncaught.message }))
    target.dispatchEvent(event('unhandledrejection', { reason: new Error('lost promise') }))
    /** Unmatched app error, also forwarded to runtime listeners without a sink. */
    const failed = Object.assign(new Error('HTTP 500'), { source: 'part.runtime', code: 'HTTP' })
    reportAppError(failed)
    reportError(new Error('persist failed'))
    errorOutlet.push(new Error('render broke'))
    expect(sent.map((p) => [p.kind, p.message])).toEqual([
      ['error', 'x is undefined'],
      ['rejection', 'lost promise'],
      ['app', 'HTTP 500'],
      ['runtime', 'persist failed'],
      ['render', 'render broke']
    ])
    expect(sent[2]).toMatchObject({ code: 'HTTP', source: 'part.runtime', page: '/orders', ts: 5 })
  })

  it('caps a burst', () => {
    const { target, sent } = start(2)
    for (let i = 0; i < 5; i += 1)
      target.dispatchEvent(event('error', { error: new Error(`e${i}`), message: `e${i}` }))
    expect(sent).toHaveLength(2)
  })

  it('stops listening when stopped', () => {
    const { target, sent } = start()
    running.pop()?.stop()
    target.dispatchEvent(event('error', { error: new Error('after stop'), message: 'after stop' }))
    reportAppError(new Error('after stop'))
    expect(sent).toEqual([])
  })
})
