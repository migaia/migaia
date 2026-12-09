/**
 * Linking a local folder needs a one-time code from the service. When the service refuses to mint
 * one, the dialog must say so instead of showing a command without a code.
 */
import { describe, expect, it } from 'vitest'
import { runOpenLinkFolder } from '../metadata/effects/open-link-folder.ts'

/** Store handle over a plain record. */
function store(state: Record<string, unknown>) {
  return {
    get: () => state,
    setField: (key: string, value: unknown) => {
      state[key] = value
    }
  }
}

/** Runs the effect against a catalog answering `answer`; returns the UI state. */
async function open(answer: unknown) {
  /** UI state, with an error left from an earlier open. */
  const ui: Record<string, unknown> = { linkCodeError: 'old' }
  await runOpenLinkFolder({
    stores: {
      session: store({ locale: 'en', activeTenant: 't', activeWorkspace: 'w', activeProject: 'p' }),
      ui: store(ui)
    },
    resources: { catalog: { mutate: async () => answer } }
  } as never)
  return ui
}

describe('link folder dialog', () => {
  it('shows the minted command and no error', async () => {
    const ui = await open({ ok: true, command: 'partom link --code abc' })
    expect([ui.linkCommandText, ui.linkCodeError]).toEqual(['partom link --code abc', ''])
  })

  it('says why no code was minted', async () => {
    const ui = await open({ ok: false, error: { code: 'FORBIDDEN', message: 'no' } })
    expect(ui.linkCommandText).toBe('')
    expect(String(ui.linkCodeError)).not.toBe('')
  })
})
