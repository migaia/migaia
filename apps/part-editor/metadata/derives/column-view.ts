/**
 * DataTable column rows projection: one template row per column of the selected node with its
 * fields, moves, template link, format, alignment and custom cell settings, plus the option lists
 * the row selects offer.
 */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { cellPropsFields } from '../helpers/column-cell-props.ts'
import { columnHeaderFields } from '../helpers/column-header-patch.ts'
import { columnLabelFields } from '../helpers/column-label.ts'
import { isProjectReadOnly } from '../helpers/project-access.ts'
import { UNSET } from '../helpers/selection-rows.ts'
import { COLUMN_FORMATS, countNodes, locate } from '../helpers/tree.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IColumnCellDraft, IColumnLabelDraft } from '../stores/ui.ts'
import type { IColumn, INode, IPage, IProjectSummary, IState, IUnit } from '../types.ts'

/** Marks of the icon buttons of a column row. Stable because the row buttons read them as labels. */
const COLUMN_MARKS = { up: '↑', down: '↓', remove: '×' } as const

/** Message catalog of one UI locale. */
type ICatalog = (typeof studioMessages)[keyof typeof studioMessages]

/** One choice of a row select. */
type ISelectChoice = { readonly value: string; readonly label: string }

/** Column alignments with the message key of their label. */
const COLUMN_ALIGNS = [
  ['left', 'columnAlignLeft'],
  ['center', 'columnAlignCenter'],
  ['right', 'columnAlignRight']
] as const

/** What every row of one view reads besides its column. */
type IRowContext = {
  readonly node: INode
  readonly count: number
  readonly readOnly: boolean
  readonly catalog: ICatalog
  readonly defaultCell: string | undefined
  readonly draft: IColumnCellDraft
  readonly headerDraft: IColumnCellDraft
  readonly labelDraft: IColumnLabelDraft
  readonly units: readonly IUnit[] | undefined
  readonly locale: 'en' | 'zh'
}

/** Template row of column `index`. */
function columnRow(column: IColumn, index: number, context: IRowContext) {
  /** Nodes of the column's cell template; 0 without one. */
  const templateCount = column.template ? countNodes(column.template) : 0
  return {
    key: `${context.node.id}-col-${index}`,
    nodeId: context.node.id,
    index,
    field: column.field,
    header: column.header,
    ...columnHeaderFields(column.header, index, context),
    format: column.format ?? 'text',
    align: column.align ?? 'left',
    upDisabled: context.readOnly || index === 0,
    downDisabled: context.readOnly || index === context.count - 1,
    hasTemplate: column.template !== undefined,
    templateText: column.template
      ? context.catalog.columnTemplateNodes.replace('{count}', String(templateCount))
      : '',
    templateId: column.template?.id ?? '',
    isCustom: column.format === 'custom',
    isButton: column.format === 'button',
    // A button column and a custom cell (a row action cell) both read the label and action.
    showAction: column.format === 'button' || column.format === 'custom',
    ...columnLabelFields(column.label, index, context),
    action: column.action ?? '',
    defaultCell: column.cell ?? context.defaultCell,
    cellValue: column.cell ?? UNSET,
    ...cellPropsFields(column, index, context)
  }
}

/** Cell part options: none first, then every project part declared as a table cell. */
function cellOptions(state: IState | undefined, catalog: ICatalog) {
  /** Options in project order. */
  const options: ISelectChoice[] = [{ value: UNSET, label: catalog.columnCellNone }]
  for (const unit of state?.units ?? []) {
    if (unit.kind === 'part' && unit.config?.role === 'cell') {
      options.push({ value: unit.id, label: unit.id })
    }
  }
  return options
}

/** Column rows view model of the selected node, with the select option lists. */
export function computeColumnView(stores: {
  readonly draft: { readonly page: IPage | undefined; readonly selected: string | undefined }
  readonly project: {
    readonly projectId: string
    readonly projects: readonly IProjectSummary[]
    readonly state: IState | undefined
  }
  readonly ui: {
    readonly locale: 'en' | 'zh'
    readonly columnCellDraft: IColumnCellDraft
    readonly columnHeaderDraft: IColumnCellDraft
    readonly columnLabelDraft: IColumnLabelDraft
  }
}) {
  const { page, selected } = stores.draft
  /** UI locale of the editor. */
  const locale = normalizeUiLocale(stores.ui.locale)
  const catalog = studioMessages[locale]
  /** Selected node, if the page holds it. */
  const node = page && selected ? locate(page.root, selected)?.node : undefined
  /** Columns of the node; none unless it declares a column list. */
  const columns = Array.isArray(node?.props?.columns) ? (node.props.columns as IColumn[]) : []
  /** Cell part choices. */
  const cells = cellOptions(stores.project.state, catalog)
  /** What each row reads. */
  const context = node && {
    node,
    count: columns.length,
    readOnly: isProjectReadOnly(stores.project),
    catalog,
    defaultCell: cells[1]?.value,
    draft: stores.ui.columnCellDraft,
    headerDraft: stores.ui.columnHeaderDraft,
    labelDraft: stores.ui.columnLabelDraft,
    units: stores.project.state?.units,
    locale
  }
  return {
    rows: context ? columns.map((column, index) => columnRow(column, index, context)) : [],
    readOnly: isProjectReadOnly(stores.project),
    upMark: COLUMN_MARKS.up,
    downMark: COLUMN_MARKS.down,
    removeMark: COLUMN_MARKS.remove,
    cellUnsetPatch: { cell: undefined },
    formatOptions: COLUMN_FORMATS.map((format) => ({ value: format, label: format })),
    // Bounded: COLUMN_ALIGNS is a 3-entry `as const` list.
    alignOptions: COLUMN_ALIGNS.map(([value, key]) => ({ value, label: catalog[key] })),
    cellOptions: cells
  }
}

export default defineDerive({
  reads: [
    'draft.page',
    'draft.selected',
    'project.projectId',
    'project.projects',
    'project.state',
    'ui.locale',
    'ui.columnCellDraft',
    'ui.columnHeaderDraft',
    'ui.columnLabelDraft'
  ],
  compute: 'computeColumnView'
})
