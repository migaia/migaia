/**
 * A flow names its start step and, in each step's next list, the steps it goes to. Renaming a step
 * in the row form renames it there too; removing a step drops the moves to it, and the start step
 * cannot be removed, since a flow without its start step does not load.
 */
import { describe, expect, it } from 'vitest'
import { unitFormEdit } from '../metadata/effects/unit-form-edit.ts'
import { studioMessages } from '../metadata/messages/studio.ts'
import { initial as uiInitial } from '../metadata/stores/ui.ts'
import type { IUiState } from '../metadata/stores/ui.ts'

/** Flow config of the refund approval example. */
const CONFIG = {
  kind: 'flow',
  start: 'submit',
  steps: {
    submit: { next: [{ to: 'approve', when: 'over-threshold' }, { to: 'execute' }] },
    approve: { next: [{ to: 'execute' }] },
    execute: {}
  }
}

/** Runs the row form effect on flow `refund` with `op`, after `typed` was typed into a cell. */
async function edit(op: Record<string, unknown>, typed?: Partial<IUiState['unitFormCellDraft']>) {
  let ui: IUiState = {
    ...(uiInitial as IUiState),
    locale: 'en',
    ...(typed === undefined
      ? {}
      : {
          unitFormCellDraft: {
            ...uiInitial.unitFormCellDraft,
            kind: 'flow',
            id: 'refund',
            ...typed
          }
        })
  }
  await unitFormEdit({
    detail: { kind: 'flow', id: 'refund', text: JSON.stringify(CONFIG), ...op },
    stores: {
      ui: {
        get: () => ui,
        update: (change: (s: IUiState) => IUiState) => {
          ui = change(ui)
        }
      }
    }
  } as never)
  return ui
}

describe('flow step references', () => {
  it('renames the start step and every move to a renamed step', async () => {
    /** UI after renaming the start step. */
    const first = await edit(
      { op: 'rename', key: 'submit', index: 0 },
      { field: 'name', index: 0, text: 'send' }
    )
    expect(JSON.parse(first.unitConfigDraft.text).start).toBe('send')
    /** UI after renaming a step moved to. */
    const second = await edit(
      { op: 'rename', key: 'execute', index: 2 },
      { field: 'name', index: 2, text: 'pay' }
    )
    expect(JSON.parse(second.unitConfigDraft.text).steps).toEqual({
      submit: { next: [{ to: 'approve', when: 'over-threshold' }, { to: 'pay' }] },
      approve: { next: [{ to: 'pay' }] },
      pay: {}
    })
  })

  it('drops the moves to a removed step', async () => {
    /** UI after removing `approve`. */
    const ui = await edit({ op: 'remove', key: 'approve' })
    expect(JSON.parse(ui.unitConfigDraft.text).steps).toEqual({
      submit: { next: [{ to: 'execute' }] },
      execute: {}
    })
  })

  it('refuses to remove the start step and says why', async () => {
    /** UI after the refused removal. */
    const ui = await edit({ op: 'remove', key: 'submit' })
    expect([ui.unitConfigDraft.text, ui.unitFormError.text]).toEqual([
      '',
      studioMessages.en.unitFormStartStep
    ])
  })
})
