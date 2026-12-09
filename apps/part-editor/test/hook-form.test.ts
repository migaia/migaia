/**
 * A hook unit declares the arguments a node passes to it and the values it returns. The Data tab
 * row form edits both lists: one row per argument or returned value, with its type and, for an
 * enum, its options. A section switch picks which list the rows show; edits go to that list only.
 */
import { describe, expect, it } from 'vitest'
import { computeUnitFormView } from '../metadata/derives/unit-form-view.ts'
import { unitFormEdit } from '../metadata/effects/unit-form-edit.ts'
import { initial as uiInitial } from '../metadata/stores/ui.ts'
import type { IUiState } from '../metadata/stores/ui.ts'
import type { IState } from '../metadata/types.ts'

/** Project with one hook: two arguments (one in shorthand) and one returned value. */
const STATE = {
  units: [
    {
      kind: 'hook',
      id: 'pager',
      path: 'hooks/pager.ts',
      config: {
        kind: 'hook',
        use: 'usePager',
        args: { size: 'number', mode: { type: 'enum', options: ['auto', 'manual'] } },
        result: { page: { type: 'number' } }
      }
    }
  ],
  storeShapes: {}
} as unknown as IState

/** Form view of hook `pager` showing `section`. */
function viewOf(section: 'args' | 'result', text?: string) {
  return computeUnitFormView({
    project: { projectId: 'p', projects: [], state: STATE },
    ui: {
      locale: 'en',
      unitConfigKind: 'hook',
      unitConfigId: 'pager',
      unitConfigDraft:
        text === undefined ? { kind: '', id: '', text: '' } : { kind: 'hook', id: 'pager', text },
      unitFormSection: section
    }
  })
}

/** Runs the row form effect on hook `pager` with `section` open; returns the config written. */
async function edit(section: 'args' | 'result', op: Record<string, unknown>) {
  let ui: IUiState = { ...(uiInitial as IUiState), locale: 'en', unitFormSection: section }
  await unitFormEdit({
    detail: {
      kind: 'hook',
      id: 'pager',
      text: JSON.stringify(STATE.units[0]!.config),
      ...op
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
  return JSON.parse(ui.unitConfigDraft.text) as Record<string, Record<string, unknown>>
}

describe('hook row form', () => {
  it('lists the arguments with their types and enum options, shorthand included', () => {
    const view = viewOf('args')
    expect(view.hasForm).toBe(true)
    expect(view.hasSections).toBe(true)
    expect(view.section).toBe('args')
    expect(view.hasText).toBe(false)
    expect(view.hasFlag).toBe(false)
    expect(view.hasExtra).toBe(true)
    expect(view.rows.map((r) => [r.name, r.choice, r.extra, r.extraDisabled])).toEqual([
      ['size', 'number', '', true],
      ['mode', 'enum', 'auto, manual', false]
    ])
    expect(view.rows[0]?.choices.map((c) => c.value)).toEqual([
      'string',
      'number',
      'boolean',
      'array',
      'object',
      'enum',
      'any'
    ])
  })

  it('lists the returned values when the result section is open', () => {
    expect(viewOf('result').rows.map((r) => [r.name, r.choice])).toEqual([['page', 'number']])
  })

  it('offers no section switch on units with one list', () => {
    /** View of a hook-less kind: no form at all. */
    const view = computeUnitFormView({
      project: { projectId: 'p', projects: [], state: STATE },
      ui: {
        locale: 'en',
        unitConfigKind: 'store',
        unitConfigId: 'x',
        unitConfigDraft: { kind: '', id: '', text: '' }
      }
    })
    expect(view.hasSections).toBe(false)
  })

  it('adds an argument and sets its type, leaving the returned values alone', async () => {
    /** Config after adding a row to the arguments. */
    const added = await edit('args', { op: 'add' })
    expect(Object.keys(added.args!)).toEqual(['size', 'mode', 'arg3'])
    expect(added.args!.arg3).toEqual({ type: 'string' })
    expect(added.result).toEqual({ page: { type: 'number' } })
    /** Config after making `size` a boolean. */
    const typed = await edit('args', { op: 'set', key: 'size', field: 'choice', value: 'boolean' })
    expect(typed.args!.size).toEqual({ type: 'boolean' })
  })

  it('edits only the returned values while that section is open', async () => {
    /** Config after renaming `page` in the result. */
    const ui: IUiState = { ...(uiInitial as IUiState) }
    expect(ui.unitFormSection).toBe('args')
    const removed = await edit('result', { op: 'remove', key: 'page' })
    expect(removed.result).toEqual({})
    expect(Object.keys(removed.args!)).toEqual(['size', 'mode'])
  })
})
