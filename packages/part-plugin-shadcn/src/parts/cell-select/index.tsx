/**
 * Editable select table cell part (`shadcn:cell-select`) emitting `{ rowKey, column, value }` on
 * change.
 */
import { definePart, type IColumn, type IRootProps } from '@migaia/part-host'
import {
  normalizeNamedOptions,
  testIdAttr,
  type IRawOption,
  type IShadcnPartInput
} from '../../helpers.ts'

/** Detail payload emitted when an editable select cell changes value. */
type ICellSelectChangeDetail = {
  readonly rowKey: string | number
  readonly column: string
  readonly value: string
}

/** Props accepted by `ShadcnCellSelect`. */
type IShadcnCellSelectProps = {
  readonly rowKey?: string | number
  readonly row?: Readonly<Record<string, unknown>>
  readonly column?: string | IColumn
  readonly value?: string
  readonly options?: readonly IRawOption[]
  readonly disabled?: boolean
  readonly testId?: string
  readonly onChange?: (detail: ICellSelectChangeDetail) => void
} & IRootProps

/** Resolves a canonical column key from either a string name or an `IColumn` descriptor. */
function resolveColumnKey(column: string | IColumn | undefined): string {
  if (typeof column === 'string') return column
  return column?.field ?? ''
}

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnCellSelect',
  role: 'cell',
  props: {
    rowKey: 'any',
    column: 'string',
    value: 'string',
    options: 'array',
    disabled: 'boolean',
    testId: 'string'
  },
  events: ['change'],
  eventPayloads: {
    change: {
      type: 'shape',
      fields: {
        rowKey: { type: 'string', reason: 'a row key may be a number' },
        column: 'string',
        value: 'string'
      }
    }
  },
  editor: {
    category: 'table-cell',
    title: { zh: '选择单元格', en: 'Cell Select' },
    label: 'Cell Select',
    description: {
      zh: '数据表格中的下拉选择单元格',
      en: 'Inline editable select table cell emitting { rowKey, column, value } on change.'
    },
    examples: [
      {
        rowKey: 'sku-1',
        column: 'status',
        value: 'active',
        options: ['active', 'draft', 'archived']
      },
      { disabled: true, testId: 'shadcn-cell-select' }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Inline editable select cell for data tables and SKU grids. */
export function ShadcnCellSelect(props: IShadcnCellSelectProps) {
  /** Stable row identifier falling back to `row.id` when used as a DataTable cell renderer. */
  const rowKey = props.rowKey ?? (props.row?.id as string | number | undefined) ?? ''
  /** Stable column field key. */
  const colKey = resolveColumnKey(props.column)
  /** Normalized option list for the cell selector. */
  const options = normalizeNamedOptions(props.options)
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  return (
    <select
      value={props.value ?? ''}
      disabled={props.disabled}
      data-slot="cell-select"
      data-row-key={String(rowKey)}
      data-column={colKey}
      onChange={(e) => props.onChange?.({ rowKey, column: colKey, value: e.target.value })}
      className={`h-7 w-full rounded-md border border-input bg-background px-2 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-50 ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testAttr}
    >
      {options.map((opt) => (
        <option key={opt.value} value={opt.value} disabled={opt.disabled}>
          {opt.label}
        </option>
      ))}
    </select>
  )
}
