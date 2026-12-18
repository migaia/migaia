/**
 * Comma-separated and `to when derive` cells read as lists, so a half-typed value such as
 * `approve,` or `b when ` would lose its tail if every key were written back through the config.
 * The text and list cells keep the typed text in the UI store while the user types and write it on
 * blur or Enter; leaving a cell nothing was typed into writes nothing.
 */
import { describe, expect, it } from 'vitest'
import { computeUnitFormView } from '../metadata/derives/unit-form-view.ts'
import { unitFormEdit } from '../metadata/effects/unit-form-edit.ts'
import { initial as uiInitial } from '../metadata/stores/ui.ts'
import type { IUiState } from '../metadata/stores/ui.ts'
import type { IState } from '../metadata/types.ts'
import { readComposed } from '../../part-console/test/composed-metadata.ts'

/** Flow with one step. */
const CONFIG = { kind: 'flow', start: 'submit', steps: { submit: {} } }

/** Project with that flow. */
const STATE = {
  units: [{ kind: 'flow', id: 'refund', path: 'flows/refund.ts', config: CONFIG }],
  storeShapes: {}
} as unknown as IState

/** Cell draft typed into row 0's next steps. */
const TYPED = { kind: 'flow', id: 'refund', index: 0, field: 'text', text: 'approve, ' } as const

/** Runs the row form effect with UI `ui`; returns the UI after it. */
async function run(ui: IUiState, op: Record<string, unknown>) {
  let state = ui
  await unitFormEdit({
    detail: { kind: 'flow', id: 'refund', text: JSON.stringify(CONFIG), ...op },
    stores: {
      ui: {
        get: () => state,
        update: (change: (s: IUiState) => IUiState) => {
          state = change(state)
        }
      }
    }
  } as never)
  return state
}

/** Node `id` of the editor page. */
function node(id: string): Record<string, unknown> {
  /** Page tree. */
  const page = JSON.parse(
    readComposed(new URL('../metadata/pages/editor.json', import.meta.url))
  ) as unknown
  /** Nodes left to visit. */
  const stack: unknown[] = [page]
  while (stack.length > 0) {
    /** Next value. */
    const cur = stack.pop()
    if (cur === null || typeof cur !== 'object') continue
    if ((cur as { id?: unknown }).id === id) return cur as Record<string, unknown>
    stack.push(...Object.values(cur))
  }
  throw new Error(id)
}

describe('row form text cells while typing', () => {
  it('shows the typed text of a cell, tail included', () => {
    /** Form view with the typed draft. */
    const v = computeUnitFormView({
      project: { projectId: 'p', projects: [], state: STATE },
      ui: {
        locale: 'en',
        unitConfigKind: 'flow',
        unitConfigId: 'refund',
        unitConfigDraft: { kind: '', id: '', text: '' },
        unitFormCellDraft: TYPED
      }
    })
    expect(v.rows[0]?.text).toBe('approve, ')
  })

  it('writes the typed text on blur and forgets it', async () => {
    /** UI after the blur. */
    const ui = await run(
      {
        ...(uiInitial as IUiState),
        locale: 'en',
        unitFormCellDraft: { ...TYPED, text: 'approve, execute when ok' }
      },
      {
        op: 'set',
        key: 'submit',
        field: 'text',
        typed: true,
        index: 0
      }
    )
    expect(JSON.parse(ui.unitConfigDraft.text).steps.submit.next).toEqual([
      { to: 'approve' },
      { to: 'execute', when: 'ok' }
    ])
    expect(ui.unitFormCellDraft.index).toBe(-1)
  })

  it('writes nothing when a cell is left without typing', async () => {
    /** UI after a blur with no draft. */
    const ui = await run(
      { ...(uiInitial as IUiState), locale: 'en' },
      {
        op: 'set',
        key: 'submit',
        field: 'text',
        typed: true,
        index: 0
      }
    )
    expect(ui.unitConfigDraft.text).toBe('')
  })

  it('keeps typing in the store and writes on blur and Enter', () => {
    for (const id of ['unit-form-row-text', 'unit-form-row-extra']) {
      /** Cell input. */
      const on = node(id).on as Record<string, { steps: Record<string, unknown>[] }>
      expect(on.change?.steps[0]?.set).toEqual({ store: 'ui', select: 'unitFormCellDraft' })
      for (const event of ['blur', 'submit'] as const) {
        expect(on[event]?.steps[0]).toMatchObject({
          effect: 'unit-form-edit',
          args: { op: 'set', typed: true }
        })
      }
    }
  })

  it('drops the typed cell when a row is added or removed, since rows may move', async () => {
    /** UI after adding a step. */
    const ui = await run(
      { ...(uiInitial as IUiState), locale: 'en', unitFormCellDraft: TYPED },
      { op: 'add' }
    )
    expect(ui.unitFormCellDraft.index).toBe(-1)
  })

  it('drops the typed cell when a row is removed', async () => {
    /** Flow with a second step, removed while row 0 holds typed text. */
    let ui: IUiState = { ...(uiInitial as IUiState), locale: 'en', unitFormCellDraft: TYPED }
    await unitFormEdit({
      detail: {
        kind: 'flow',
        id: 'refund',
        text: JSON.stringify({ ...CONFIG, steps: { submit: {}, done: {} } }),
        op: 'remove',
        key: 'done'
      },
      stores: {
        ui: {
          get: () => ui,
          update: (change: (s: IUiState) => IUiState) => {
            ui = change(ui)
          }
        }
      }
    } as never)
    expect(Object.keys(JSON.parse(ui.unitConfigDraft.text).steps)).toEqual(['submit'])
    expect(ui.unitFormCellDraft.index).toBe(-1)
  })

  it('keeps the typed cell when an edit that types nothing is refused', async () => {
    /** UI after the refused removal of the start step. */
    const ui = await run(
      { ...(uiInitial as IUiState), locale: 'en', unitFormCellDraft: TYPED },
      { op: 'remove', key: 'submit' }
    )
    expect(ui.unitFormCellDraft).toEqual(TYPED)
  })

  it('forgets the typed cell when the hook section changes', () => {
    /** Section select steps. */
    const steps = (node('unit-form-section').on as Record<string, { steps: unknown[] }>).change
      ?.steps
    expect(steps).toContainEqual({
      set: { store: 'ui', select: 'unitFormCellDraft' },
      value: uiInitial.unitFormCellDraft
    })
  })
})
