/**
 * Shadcn table primitive part (`shadcn:table-head`): Column heading cell (<th>) with optional text
 * and alignment.
 */
import type { ReactNode } from 'react'
import { TableHead } from '../../ui/table.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnTableHead`. */
type IShadcnTableHeadProps = {
  readonly text?: string
  readonly align?: 'left' | 'center' | 'right'
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnTableHead',
  container: true,
  marker: 'attrs',
  props: {
    text: 'string',
    align: { type: 'string', options: ['left', 'center', 'right'] },
    testId: 'string'
  },
  events: [],
  editor: {
    examples: [
      { text: { zh: '订单号', en: 'Order ID' } },
      { align: 'left', testId: 'shadcn-table-head' }
    ],
    preview: {
      wrapper: 'table > thead > tr',
      wrapperClassName: 'w-full border-collapse text-xs',
      placeholder: false
    },
    category: 'display',
    title: { zh: '表头列', en: 'Column Heading' },
    label: 'Column heading',
    description: {
      zh: '表格列标题单元格',
      en: 'Column heading cell (<th>) with optional text and alignment. Parent: shadcn:table-row.'
    },
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Renders the shadcn `TableHead` element with root attrs, style and children. */
export function ShadcnTableHead(props: IShadcnTableHeadProps) {
  /** Text alignment utility for the cell. */
  const alignClass =
    props.align === 'right' ? 'text-right' : props.align === 'center' ? 'text-center' : ''
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined
  return (
    <TableHead
      {...(props.attrs as object)}
      {...testAttr}
      style={props.style}
      className={`${alignClass} ${props.className ?? ''}`}
    >
      {props.text}
      {props.children}
    </TableHead>
  )
}
