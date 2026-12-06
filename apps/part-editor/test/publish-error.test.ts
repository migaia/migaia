/**
 * A refused publish in the editor: when the status has no own text, the bar shows the service's
 * fallback message from `TS-Error-Message`, also when the body is not the service's JSON.
 */
import { TsHeader } from '@migaia/part-contract'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { publishBuild } from '../metadata/effects/publish-build.ts'

afterEach(() => {
  vi.unstubAllGlobals()
})

/** UI store with the `get`/`update` surface the effect uses. */
class UiStore {
  /** Current value. */
  value: Record<string, unknown> = { locale: 'en' }
  /** Current value. */
  get(): Record<string, unknown> {
    return this.value
  }
  /** Replaces the value with `fn(value)`. */
  update(fn: (value: Record<string, unknown>) => Record<string, unknown>): void {
    this.value = fn(this.value)
  }
}

describe('editor publish refusal', () => {
  it('shows the fallback message of the TS headers', async () => {
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response('busy', {
          status: 409,
          headers: {
            [TsHeader.errorCode]: 'BUILD_BUSY',
            [TsHeader.errorMessage]: 'A%20build%20is%20running'
          }
        })
    )
    /** UI store of the editor. */
    const ui = new UiStore()
    await publishBuild({ stores: { ui } } as unknown as Parameters<typeof publishBuild>[0])
    /** Write status after the refusal. */
    const status = ui.value.writeStatus as { readonly phase: string; readonly error: string }
    expect(status.phase).toBe('error')
    expect(status.error).toContain('A build is running')
  })
})
