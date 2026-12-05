/**
 * A column header bound to a message (`{ $t }`) shows its text in the UI locale, never the raw
 * binding object. Typing a new header writes a literal header as before; for a message header it
 * updates the message in the UI locale, keeps the other locale and the key, and addresses the
 * header inside the `columns` prop (`[index, 'header']`).
 */
import { describe, expect, it } from 'vitest'
import { computeColumnView } from '../metadata/derives/column-view.ts'
import { editTarget } from '../metadata/effects/apply-i18n-text.ts'
import { literalTextValue } from '../metadata/helpers/nested-text.ts'
import { normalizePropFieldPatch } from '../metadata/helpers/prop-field-patch.ts'
import { initial as uiInitial } from '../metadata/stores/ui.ts'
import type { IPage, IState } from '../metadata/types.ts'

/** Project whose `app` messages unit holds the header text. */
const STATE = {
  units: [
    {
      kind: 'messages',
      id: 'app',
      path: 'messages/app',
      config: {
        kind: 'messages',
        catalogs: { zh: { colCustomer: '客户' }, en: { colCustomer: 'Customer' } }
      }
    }
  ],
  storeShapes: {}
} as unknown as IState

/** Page with a table whose second column header is a message. */
const PAGE = {
  id: 'orders',
  root: {
    id: 'orders-table',
    part: 'shadcn:data-table',
    props: {
      columns: [
        { field: 'id', header: 'ID' },
        { field: 'customer', header: { $t: 'app:colCustomer' } }
      ]
    }
  }
} as unknown as IPage

/** Header typed into no column. */
const NO_DRAFT = { nodeId: '', index: -1, text: '' }

/** Column view of the table in `locale`, with header `typed` being typed. */
function columnView(locale: 'en' | 'zh', typed = NO_DRAFT) {
  return computeColumnView({
    draft: { page: PAGE, selected: 'orders-table' },
    project: {
      projectId: 'p',
      projects: [{ id: 'p', name: 'P', readOnly: false }] as never,
      state: STATE
    },
    ui: {
      locale,
      columnCellDraft: NO_DRAFT,
      columnHeaderDraft: typed,
      columnLabelDraft: uiInitial.columnLabelDraft
    }
  })
}

describe('column header text', () => {
  it('shows a message header as its text in the UI locale', () => {
    expect(columnView('zh').rows[1]).toMatchObject({
      headerText: '客户',
      headerPatch: { key: 'app:colCustomer', zh: '客户', en: 'Customer', locale: 'zh' }
    })
    expect(columnView('en').rows[1]).toMatchObject({ headerText: 'Customer' })
    expect(columnView('en').rows[0]).toMatchObject({
      headerText: 'ID',
      headerPatch: { key: '', zh: 'ID', en: 'ID', locale: 'en' }
    })
  })

  it('shows the header being typed and marks it changed only when it differs', () => {
    /** View while column 1 is typed. */
    const typing = columnView('zh', { nodeId: 'orders-table', index: 1, text: '买家' })
    expect(typing.rows[1]).toMatchObject({ headerText: '买家', headerChanged: true })
    expect(typing.rows[0]).toMatchObject({ headerText: 'ID', headerChanged: false })
    expect(
      columnView('zh', { nodeId: 'orders-table', index: 1, text: '客户' }).rows[1]
    ).toMatchObject({ headerText: '客户', headerChanged: false })
    expect(
      columnView('zh', { nodeId: 'other-table', index: 1, text: '买家' }).rows[1]
    ).toMatchObject({ headerText: '客户', headerChanged: false })
  })

  it('writes a typed literal header as a column update', () => {
    expect(
      normalizePropFieldPatch({
        op: 'column-header',
        index: 0,
        header: { key: '', zh: 'ID', en: 'ID', locale: 'en' },
        text: 'No.'
      })
    ).toEqual({ op: 'column-update', index: 0, patch: { header: 'No.' } })
  })

  it('writes a typed message header to the message in the UI locale only', () => {
    expect(
      normalizePropFieldPatch({
        op: 'column-header',
        index: 1,
        header: { key: 'app:colCustomer', zh: '客户', en: 'Customer', locale: 'zh' },
        text: '买家'
      })
    ).toEqual({
      op: 'i18n-text',
      kind: 'prop',
      name: 'columns',
      path: [1, 'header'],
      key: 'app:colCustomer',
      zh: '买家',
      en: 'Customer'
    })
  })

  it('sends the header path with a prop text edit', () => {
    expect(
      editTarget({ kind: 'prop', name: 'columns', path: [1, 'header'], zh: '甲', en: 'A' })
    ).toEqual({ kind: 'prop', name: 'columns', path: [1, 'header'] })
    expect(editTarget({ kind: 'prop', name: 'text', zh: '甲', en: 'A' })).toEqual({
      kind: 'prop',
      name: 'text'
    })
  })

  it('keeps a typed header on an unsaved layout as plain text in the UI locale', () => {
    /** Header edit of the second column. */
    const detail = {
      kind: 'prop',
      name: 'columns',
      path: [1, 'header'],
      key: 'app:colCustomer',
      zh: '买家',
      en: 'Customer'
    } as const
    expect(literalTextValue(PAGE, 'orders-table', detail, 'zh')).toEqual([
      { field: 'id', header: 'ID' },
      { field: 'customer', header: '买家' }
    ])
    expect(
      literalTextValue(PAGE, 'orders-table', { ...detail, path: [7, 'header'] }, 'zh')
    ).toBeUndefined()
    expect(
      literalTextValue(
        PAGE,
        'orders-table',
        { kind: 'aria', name: 'label', zh: '表', en: 'Table' },
        'zh'
      )
    ).toEqual({ zh: '表', en: 'Table' })
  })
})
