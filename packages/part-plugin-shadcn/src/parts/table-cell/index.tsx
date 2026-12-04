/**
 * Shadcn table primitive part (`shadcn:table-cell`): Data cell (<td>) holding any parts, with
 * optional text and alignment. `placeholder` stands in for empty text, such as a dash for a missing
 * value.
 */
import type { ReactNode } from 'react'
import { TableCell } from '../../ui/table.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnTableCell`. */
type IShadcnTableCellProps = {
  readonly text?: string
  readonly placeholder?: string
  readonly align?: 'left' | 'center' | 'right'
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnTableCell',
  container: true,
  marker: 'attrs',
  props: {
    text: 'string',
    placeholder: 'string',
    align: { type: 'string', options: ['left', 'center', 'right'] },
    testId: 'string'
  },
  events: [],
  editor: {
    examples: [
      { text: { zh: '已支付', en: 'Paid' } },
      { placeholder: '—', align: 'left', testId: 'shadcn-table-cell' }
    ],
    preview: {
      wrapper: 'table > tbody > tr',
      wrapperClassName: 'w-full border-collapse text-xs',
      placeholder: false
    },
    category: 'display',
    title: { zh: '表格单元格', en: 'Table Cell' },
    label: 'Table cell',
    description: {
      zh: '表格中的单个数据单元格',
      en: 'Data cell (<td>) holding any parts, with optional text and alignment. Parent: shadcn:table-row.'
    },
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Cell text: `text`, or `placeholder` when `text` is missing or empty. */
function cellText(props: IShadcnTableCellProps): string | undefined {
  return props.text === undefined || props.text === null || props.text === ''
    ? props.placeholder
    : props.text
}

/** Renders the shadcn `TableCell` element with root attrs, style and children. */
export function ShadcnTableCell(props: IShadcnTableCellProps) {
  /** Text alignment utility for the cell. */
  const alignClass =
    props.align === 'right' ? 'text-right' : props.align === 'center' ? 'text-center' : ''
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined
  return (
    <TableCell
      {...(props.attrs as object)}
      {...testAttr}
      style={props.style}
      className={`${alignClass} ${props.className ?? ''}`}
    >
      {cellText(props)}
      {props.children}
    </TableCell>
  )
}
