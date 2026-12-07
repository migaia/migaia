/**
 * Stopping `part-editor serve` with Ctrl+C or a kill signal stops the server first, so each opened
 * project's temporary workspace and preview dev server are removed instead of left behind.
 */
import { EventEmitter } from 'node:events'
import { describe, expect, it } from 'vitest'
import { stopOnSignal } from '../src/stop-on-signal.ts'

/** Fake process: signal events plus the exit code it was asked to exit with. */
class FakeProcess extends EventEmitter {
  /** Exit code passed to `exit`, undefined until called. */
  exitCode: number | undefined
  /** Records the exit code instead of exiting. */
  exit(code: number): void {
    this.exitCode = code
  }
}

describe('serve stops the editor on a signal', () => {
  it.each(['SIGINT', 'SIGTERM'] as const)('stops the server, then exits on %s', async (signal) => {
    /** Calls seen, in order. */
    const calls: string[] = []
    /** Fake process under test. */
    const proc = new FakeProcess()
    /** Settles when the server stop finished. */
    const stopped = Promise.withResolvers<void>()
    stopOnSignal(
      {
        stop: async () => {
          calls.push('stop')
          stopped.resolve()
        }
      },
      proc
    )
    proc.emit(signal)
    await stopped.promise
    await Promise.resolve()
    expect(calls).toEqual(['stop'])
    expect(proc.exitCode).toBe(0)
  })
})
