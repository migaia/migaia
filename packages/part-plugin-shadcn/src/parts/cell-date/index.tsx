/**
 * Editable date table cell part (`shadcn:cell-date`) emitting `{ rowKey, column, value }` on
 * change.
 */
import { Input } from '../../ui/input.tsx'
import { definePart, type IColumn, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Detail payload emitted when an editable date cell changes value. */
type ICellDateChangeDetail = {
  readonly rowKey: string | number
  readonly column: string
  readonly value: string
}

/** Props accepted by `ShadcnCellDate`. */
type IShadcnCellDateProps = {
  readonly rowKey?: string | number
  readonly row?: Readonly<Record<string, unknown>>
  readonly column?: string | IColumn
  readonly value?: string
  readonly min?: string
  readonly max?: string
  readonly disabled?: boolean
  readonly testId?: string
  readonly onChange?: (detail: ICellDateChangeDetail) => void
} & IRootProps

/** Resolves a canonical column key from either a string name or an `IColumn` descriptor. */
function resolveColumnKey(column: string | IColumn | undefined): string {
  if (typeof column === 'string') return column
  return column?.field ?? ''
}

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnCellDate',
  role: 'cell',
  props: {
    rowKey: 'any',
    column: 'string',
    value: 'string',
    min: 'string',
    max: 'string',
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
    title: { zh: '日期单元格', en: 'Cell Date' },
    label: 'Cell Date',
    description: {
      zh: '数据表格中的日期格式化单元格',
      en: 'Inline editable date table cell emitting { rowKey, column, value } on change.'
    },
    examples: [
      { rowKey: 'sku-1', column: 'launchDate', value: '2026-11-25' },
      { min: '2026-01-01', max: '2026-12-31', disabled: true, testId: 'shadcn-cell-date' }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Inline editable ISO date cell for data tables and SKU grids. */
export function ShadcnCellDate(props: IShadcnCellDateProps) {
  /** Stable row identifier falling back to `row.id` when used as a DataTable cell renderer. */
  const rowKey = props.rowKey ?? (props.row?.id as string | number | undefined) ?? ''
  /** Stable column field key. */
  const colKey = resolveColumnKey(props.column)
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  return (
    <Input
      type="date"
      value={props.value ?? ''}
      min={props.min}
      max={props.max}
      disabled={props.disabled}
      data-slot="cell-date"
      data-row-key={String(rowKey)}
      data-column={colKey}
      onChange={(e) => props.onChange?.({ rowKey, column: colKey, value: e.target.value })}
      className={`h-7 px-2 text-xs tabular-nums ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testAttr}
    />
  )
}
