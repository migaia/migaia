/**
 * Editable numeric table cell part (`shadcn:cell-number`) emitting `{ rowKey, column, value }` on
 * change.
 */
import { Input } from '../../ui/input.tsx'
import { definePart, type IColumn, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Detail payload emitted when an editable numeric cell changes value. */
type ICellNumberChangeDetail = {
  readonly rowKey: string | number
  readonly column: string
  readonly value: number
}

/** Props accepted by `ShadcnCellNumber`. */
type IShadcnCellNumberProps = {
  readonly rowKey?: string | number
  readonly row?: Readonly<Record<string, unknown>>
  readonly column?: string | IColumn
  readonly value?: number | string
  readonly min?: number
  readonly max?: number
  readonly step?: number
  readonly disabled?: boolean
  readonly testId?: string
  readonly onChange?: (detail: ICellNumberChangeDetail) => void
} & IRootProps

/** Resolves a canonical column key from either a string name or an `IColumn` descriptor. */
function resolveColumnKey(column: string | IColumn | undefined): string {
  if (typeof column === 'string') return column
  return column?.field ?? ''
}

/** Parses a numeric cell string into a finite bounded number. */
function parseCellNumber(raw: string, min: number | undefined, max: number | undefined): number {
  if (raw.trim() === '') return min ?? 0
  /** Parsed floating-point candidate. */
  const parsed = Number(raw)
  if (!Number.isFinite(parsed)) return min ?? 0
  /** Lower-bound clamped value. */
  const lo = min !== undefined ? Math.max(min, parsed) : parsed
  return max !== undefined ? Math.min(max, lo) : lo
}

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnCellNumber',
  role: 'cell',
  props: {
    rowKey: 'any',
    column: 'string',
    value: 'number',
    min: 'number',
    max: 'number',
    step: 'number',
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
        value: 'number'
      }
    }
  },
  editor: {
    category: 'table-cell',
    title: { zh: '数字单元格', en: 'Cell Number' },
    label: 'Cell Number',
    description: {
      zh: '数据表格中的数值与货币单元格',
      en: 'Inline editable numeric table cell emitting { rowKey, column, value } on change.'
    },
    examples: [
      { rowKey: 'sku-1', column: 'price', value: 19.99, min: 0, step: 0.01 },
      { max: 1, disabled: true, testId: 'shadcn-cell-number' }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Inline editable numeric cell for SKU pricing, inventory, and quantity columns. */
export function ShadcnCellNumber(props: IShadcnCellNumberProps) {
  /** Stable row identifier falling back to `row.id` when used as a DataTable cell renderer. */
  const rowKey = props.rowKey ?? (props.row?.id as string | number | undefined) ?? ''
  /** Stable column field key. */
  const colKey = resolveColumnKey(props.column)
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  return (
    <Input
      type="number"
      value={props.value !== undefined && props.value !== null ? String(props.value) : ''}
      min={props.min}
      max={props.max}
      step={props.step}
      disabled={props.disabled}
      data-slot="cell-number"
      data-row-key={String(rowKey)}
      data-column={colKey}
      onChange={(e) => {
        const next = parseCellNumber(e.target.value, props.min, props.max)
        props.onChange?.({ rowKey, column: colKey, value: next })
      }}
      className={`h-7 px-2 text-right font-mono text-xs tabular-nums ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testAttr}
    />
  )
}
