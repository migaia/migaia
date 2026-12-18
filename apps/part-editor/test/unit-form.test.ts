/**
 * The Data tab unit config editor offers a row form for the units whose config is a list of named
 * entries: model fields, context fields and error codes. Each row edits one entry; the form writes
 * the edited config back as the config text being typed, so the existing save button saves it.
 */
import { describe, expect, it } from 'vitest'
import { computeUnitFormView } from '../metadata/derives/unit-form-view.ts'
import { unitFormEdit } from '../metadata/effects/unit-form-edit.ts'
import { applyUnitFormOp } from '../metadata/helpers/unit-form-ops.ts'
import { initial as uiInitial } from '../metadata/stores/ui.ts'
import type { IUiState } from '../metadata/stores/ui.ts'
import type { IState } from '../metadata/types.ts'
import { readComposed } from '../../part-console/test/composed-metadata.ts'

/** Project with a model, a context, an error catalog and two stores. */
const STATE = {
  units: [
    {
      kind: 'model',
      id: 'user',
      path: 'models/user.ts',
      config: {
        kind: 'model',
        fields: {
          name: { type: 'string', label: 'Name', required: true },
          role: { type: 'enum', options: ['admin', 'member'] }
        }
      }
    },
    {
      kind: 'context',
      id: 'session',
      path: 'contexts/session.ts',
      config: { kind: 'context', fields: { user: { store: 'auth', select: 'user' } } }
    },
    {
      kind: 'errors',
      id: 'app',
      path: 'errors/app.ts',
      config: {
        kind: 'errors',
        source: 'app',
        codes: { NOT_FOUND: { message: 'Missing', severity: 'warning', report: false } }
      }
    },
    { kind: 'store', id: 'auth', path: 'stores/auth.ts', config: { kind: 'store' } },
    { kind: 'store', id: 'cart', path: 'stores/cart.ts', config: { kind: 'store' } },
    { kind: 'derive', id: 'totals', path: 'derives/totals.ts', config: { kind: 'derive' } }
  ],
  storeShapes: {}
} as unknown as IState

/** Form view for `kind`/`id`, with typed text when given. */
function viewOf(kind: string, id: string, text?: string, locale: 'en' | 'zh' = 'en') {
  return computeUnitFormView({
    project: { projectId: 'p', projects: [], state: STATE },
    ui: {
      locale,
      unitConfigKind: kind,
      unitConfigId: id,
      unitConfigDraft: text === undefined ? { kind: '', id: '', text: '' } : { kind, id, text }
    }
  })
}

describe('unit form view', () => {
  it('lists model fields as rows with type, label, required and enum options', () => {
    const view = viewOf('model', 'user')
    expect(view.hasForm).toBe(true)
    expect(view.hasFlag).toBe(true)
    expect(view.hasExtra).toBe(true)
    expect(
      view.rows.map((r) => [r.name, r.choice, r.text, r.flag, r.extra, r.extraDisabled])
    ).toEqual([
      ['name', 'string', 'Name', true, '', true],
      ['role', 'enum', '', false, 'admin, member', false]
    ])
    expect(view.rows[0]?.choices.map((c) => c.value)).toEqual([
      'string',
      'enum',
      'number',
      'boolean',
      'date',
      'array',
      'object'
    ])
  })

  it('offers the project stores as the source of a context field', () => {
    const view = viewOf('context', 'session')
    expect(view.hasFlag).toBe(false)
    expect(view.hasExtra).toBe(false)
    expect(view.rows.map((r) => [r.name, r.choice, r.text])).toEqual([['user', 'auth', 'user']])
    expect(view.rows[0]?.choices.map((c) => c.value)).toEqual(['auth', 'cart'])
  })

  it('lists error codes with severity, message and report', () => {
    const view = viewOf('errors', 'app', undefined, 'zh')
    expect(view.rows.map((r) => [r.name, r.choice, r.text, r.flag])).toEqual([
      ['NOT_FOUND', 'warning', 'Missing', false]
    ])
    expect(view.nameLabel).toBe('错误码')
  })

  it('shows the name typed into a row until it is committed', () => {
    const view = computeUnitFormView({
      project: { projectId: 'p', projects: [], state: STATE },
      ui: {
        locale: 'en',
        unitConfigKind: 'model',
        unitConfigId: 'user',
        unitConfigDraft: { kind: '', id: '', text: '' },
        unitFormCellDraft: { kind: 'model', id: 'user', index: 1, field: 'name', text: 'ro' }
      }
    })
    expect(view.rows.map((r) => [r.key, r.name])).toEqual([
      ['name', 'name'],
      ['role', 'ro']
    ])
  })

  it('follows the typed config text, and hides the form when the text is broken', () => {
    expect(viewOf('model', 'user', '{"fields":{"a":{"type":"date"}}}').rows[0]?.choice).toBe('date')
    expect(viewOf('model', 'user', '{ broken').hasForm).toBe(false)
  })

  it('shows a refused edit only on the unit it was about', () => {
    /** View of model `user` with an error recorded for `kind`:`id`. */
    const withError = (kind: string, id: string) =>
      computeUnitFormView({
        project: { projectId: 'p', projects: [], state: STATE },
        ui: {
          locale: 'en',
          unitConfigKind: 'model',
          unitConfigId: 'user',
          unitConfigDraft: { kind: '', id: '', text: '' },
          unitFormError: { kind, id, text: 'No' }
        }
      })
    expect([withError('model', 'user').errorText, withError('model', 'order').errorText]).toEqual([
      'No',
      ''
    ])
  })

  it('locks the enum options of every row in a read-only project', () => {
    const view = computeUnitFormView({
      project: { projectId: 'p', projects: [{ id: 'p', readOnly: true }] as never, state: STATE },
      ui: {
        locale: 'en',
        unitConfigKind: 'model',
        unitConfigId: 'user',
        unitConfigDraft: { kind: '', id: '', text: '' }
      }
    })
    expect(view.rows.map((r) => r.extraDisabled)).toEqual([true, true])
  })

  it('starts a new context field on the first project store', () => {
    expect(viewOf('context', 'session').defaultStore).toBe('auth')
  })

  it('has no form for kinds edited as code or as plain config', () => {
    expect(viewOf('derive', 'totals').hasForm).toBe(false)
  })
})

describe('unit form operations', () => {
  /** Model config the operations start from. */
  const MODEL = {
    fields: { a: { type: 'string' }, b: { type: 'number' }, c: { type: 'boolean' } }
  }

  it('renames an entry in place, keeping the entry order', () => {
    const result = applyUnitFormOp('model', MODEL, { op: 'rename', key: 'b', value: 'beta' })
    expect(result.refusal).toBe('')
    expect(Object.keys(result.config.fields as object)).toEqual(['a', 'beta', 'c'])
  })

  it('refuses a rename onto another entry or to an empty name', () => {
    expect(applyUnitFormOp('model', MODEL, { op: 'rename', key: 'b', value: 'a' }).refusal).toBe(
      'duplicate'
    )
    expect(applyUnitFormOp('model', MODEL, { op: 'rename', key: 'b', value: ' ' }).refusal).toBe(
      'empty'
    )
  })

  it('adds an entry with a free name and kind defaults, and removes one', () => {
    const added = applyUnitFormOp('model', MODEL, { op: 'add' })
    expect(Object.entries(added.config.fields as object).at(-1)).toEqual([
      'field4',
      { type: 'string' }
    ])
    const removed = applyUnitFormOp('model', MODEL, { op: 'remove', key: 'a' })
    expect(Object.keys(removed.config.fields as object)).toEqual(['b', 'c'])
    const field = applyUnitFormOp('context', { fields: {} }, { op: 'add', seedStore: 'auth' })
    expect(field.config).toEqual({ fields: { field1: { store: 'auth', select: '' } } })
    const code = applyUnitFormOp('errors', { source: 'app', codes: {} }, { op: 'add' })
    expect(code.config).toEqual({
      source: 'app',
      codes: { CODE_1: { message: '', severity: 'error', report: false } }
    })
  })

  it('sets the type, label, required flag and enum options of a model field', () => {
    let config: Readonly<Record<string, unknown>> = MODEL
    config = applyUnitFormOp('model', config, {
      op: 'set',
      key: 'a',
      field: 'choice',
      value: 'enum'
    }).config
    config = applyUnitFormOp('model', config, {
      op: 'set',
      key: 'a',
      field: 'text',
      value: 'A'
    }).config
    config = applyUnitFormOp('model', config, {
      op: 'set',
      key: 'a',
      field: 'flag',
      value: true
    }).config
    config = applyUnitFormOp('model', config, {
      op: 'set',
      key: 'a',
      field: 'extra',
      value: 'x, y ,,z'
    }).config
    expect((config.fields as Record<string, unknown>).a).toEqual({
      type: 'enum',
      label: 'A',
      required: true,
      options: ['x', 'y', 'z']
    })
    config = applyUnitFormOp('model', config, {
      op: 'set',
      key: 'a',
      field: 'text',
      value: ''
    }).config
    config = applyUnitFormOp('model', config, {
      op: 'set',
      key: 'a',
      field: 'flag',
      value: false
    }).config
    expect((config.fields as Record<string, unknown>).a).toEqual({
      type: 'enum',
      options: ['x', 'y', 'z']
    })
  })

  it('sets the store and selected field of a context field', () => {
    const result = applyUnitFormOp(
      'context',
      { fields: { user: { store: 'auth', select: 'user' } } },
      { op: 'set', key: 'user', field: 'choice', value: 'cart' }
    )
    expect(result.config).toEqual({ fields: { user: { store: 'cart', select: 'user' } } })
  })
})

describe('unit form edit effect', () => {
  /** Runs the effect against a UI store and returns the store after it. */
  async function run(detail: unknown, start: Partial<IUiState> = {}): Promise<IUiState> {
    let ui: IUiState = { ...(uiInitial as IUiState), locale: 'en' as const, ...start }
    await unitFormEdit({
      detail,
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

  it('writes the edited config as the typed text of that unit', async () => {
    const ui = await run({
      kind: 'model',
      id: 'user',
      text: '{"fields":{"a":{"type":"string"}}}',
      op: 'remove',
      key: 'a'
    })
    expect(ui.unitConfigDraft).toEqual({
      kind: 'model',
      id: 'user',
      text: JSON.stringify({ fields: {} }, null, 2)
    })
    expect(ui.unitFormError.text).toBe('')
  })

  /** Rename of entry 0 (`a`) committed from the name typed into its row. */
  const RENAME = {
    kind: 'model',
    id: 'user',
    text: '{"fields":{"a":{"type":"string"},"b":{"type":"string"}}}',
    op: 'rename',
    key: 'a',
    index: 0
  }

  it('renames an entry to the name typed into its row, then drops the typed name', async () => {
    const ui = await run(RENAME, {
      unitFormCellDraft: { kind: 'model', id: 'user', index: 0, field: 'name', text: 'alpha' }
    })
    expect(Object.keys(JSON.parse(ui.unitConfigDraft.text).fields)).toEqual(['alpha', 'b'])
    expect(ui.unitFormCellDraft.index).toBe(-1)
  })

  it('does nothing when no name was typed into that row', async () => {
    const ui = await run(RENAME, {
      unitFormCellDraft: { kind: 'model', id: 'user', index: 1, field: 'name', text: 'alpha' }
    })
    expect(ui.unitConfigDraft.text).toBe('')
    expect(ui.unitFormCellDraft.text).toBe('alpha')
  })

  it('reports a refused rename for that unit, and the row shows its saved name again', async () => {
    const ui = await run(RENAME, {
      unitFormCellDraft: { kind: 'model', id: 'user', index: 0, field: 'name', text: 'b' }
    })
    expect(ui.unitConfigDraft.text).toBe('')
    expect(ui.unitFormCellDraft.index).toBe(-1)
    expect(ui.unitFormError).toEqual({
      kind: 'model',
      id: 'user',
      text: 'Another entry already has this name.'
    })
  })

  it('clears the save status of the unit once its config is edited', async () => {
    const ui = await run(
      { ...RENAME, op: 'remove' },
      { unitConfigMsg: { kind: 'model', id: 'user', text: 'Saved' } }
    )
    expect(ui.unitConfigMsg.text).toBe('')
  })
})

describe('unit form page composition', () => {
  /** Editor page JSON text. */
  const page = readComposed(new URL('../metadata/pages/editor.json', import.meta.url))

  it('renders the rows inside the unit config editor and sends edits to the form effect', () => {
    expect(page).toContain('"id": "unit-form"')
    expect(page).toContain('"select": "rows"')
    expect(page).toContain('"effect": "unit-form-edit"')
    expect(page).toContain('"id": "unit-form-add"')
    expect(page).toContain('"id": "unit-form-row-remove"')
    expect(page).toContain('"select": "unitFormCellDraft"')
    expect(page).toContain('"select": "defaultStore"')
  })
})
