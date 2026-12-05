/**
 * The button label of a button or row action column is page text in both languages, like a prop
 * text: the column row shows its zh and en text (a message label resolved, a literal label as
 * written in both), the text being typed while the stored label is still the one typing started
 * from, and leaving either field writes both texts to a message at `[index, 'label']` inside the
 * `columns` prop, so the English page does not show the Chinese label.
 */
import { describe, expect, it } from 'vitest'
import { computeColumnView } from '../metadata/derives/column-view.ts'
import { normalizePropFieldPatch } from '../metadata/helpers/prop-field-patch.ts'
import { initial as uiInitial } from '../metadata/stores/ui.ts'
import type { IPage, IState } from '../metadata/types.ts'

/** Project whose `app` messages unit holds the detail label. */
const STATE = {
  units: [
    {
      kind: 'messages',
      id: 'app',
      path: 'messages/app',
      config: {
        kind: 'messages',
        catalogs: { zh: { detail: '详情' }, en: { detail: 'Detail' } }
      }
    }
  ],
  storeShapes: {}
} as unknown as IState

/** Page with a literal-label button column and a message-label action column. */
const PAGE = {
  id: 'orders',
  root: {
    id: 'orders-table',
    part: 'shadcn:data-table',
    props: {
      columns: [
        { field: 'open', header: 'Open', format: 'button', label: 'Open', action: 'open' },
        {
          field: 'detail',
          header: '',
          format: 'custom',
          label: { $t: 'app:detail' },
          action: 'detail'
        }
      ]
    }
  }
} as unknown as IPage

/** Typed text of no column. */
const NO_DRAFT = { nodeId: '', index: -1, text: '' }

/** Column view of the table with label `typed` being typed. */
function columnView(typed = uiInitial.columnLabelDraft) {
  return computeColumnView({
    draft: { page: PAGE, selected: 'orders-table' },
    project: {
      projectId: 'p',
      projects: [{ id: 'p', name: 'P', readOnly: false }] as never,
      state: STATE
    },
    ui: {
      locale: 'zh',
      columnCellDraft: NO_DRAFT,
      columnHeaderDraft: NO_DRAFT,
      columnLabelDraft: typed
    }
  })
}

describe('column button label text', () => {
  it('starts with no label being typed', () => {
    expect(uiInitial.columnLabelDraft).toEqual({
      nodeId: '',
      index: -1,
      zh: '',
      en: '',
      base: { zh: '', en: '' }
    })
  })

  it('shows a message label in both languages and a literal label as written in both', () => {
    /** View with nothing typed. */
    const view = columnView()
    expect(view.rows[1]).toMatchObject({
      labelZh: '详情',
      labelEn: 'Detail',
      labelBase: { zh: '详情', en: 'Detail' },
      labelChanged: false
    })
    expect(view.rows[0]).toMatchObject({
      labelZh: 'Open',
      labelEn: 'Open',
      labelBase: { zh: 'Open', en: 'Open' },
      labelChanged: false
    })
  })

  it('shows the typed label while the stored label is the one typing started from', () => {
    /** Label typed into column 1 from its stored texts. */
    const typing = {
      nodeId: 'orders-table',
      index: 1,
      zh: '查看',
      en: 'Detail',
      base: { zh: '详情', en: 'Detail' }
    }
    expect(columnView(typing).rows[1]).toMatchObject({
      labelZh: '查看',
      labelEn: 'Detail',
      labelBase: { zh: '详情', en: 'Detail' },
      labelChanged: true
    })
    expect(columnView(typing).rows[0]).toMatchObject({ labelZh: 'Open', labelChanged: false })
    // The stored label moved on (the write landed, or an undo): the stored texts are shown.
    expect(columnView({ ...typing, base: { zh: '旧', en: 'Old' } }).rows[1]).toMatchObject({
      labelZh: '详情',
      labelEn: 'Detail',
      labelChanged: false
    })
  })

  it('writes both label texts to the label message of the column', () => {
    expect(
      normalizePropFieldPatch({ op: 'column-label', index: 1, zh: '详情', en: 'Detail' })
    ).toEqual({
      op: 'i18n-text',
      kind: 'prop',
      name: 'columns',
      path: [1, 'label'],
      zh: '详情',
      en: 'Detail'
    })
  })
})
