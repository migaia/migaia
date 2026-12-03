/**
 * Shadcn table primitive part (`shadcn:table-header`): Table header section (<thead>) holding the
 * column heading row.
 */
import type { ReactNode } from 'react'
import { TableHeader } from '../../ui/table.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnTableHeader`. */
type IShadcnTableHeaderProps = {
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnTableHeader',
  container: true,
  marker: 'attrs',
  props: {
    testId: 'string'
  },
  events: [],
  editor: {
    examples: [{ testId: 'orders-header' }],
    preview: {
      wrapper: 'table',
      wrapperClassName: 'w-full border-collapse text-xs',
      children: [
        {
          tag: 'tr',
          children: [
            {
              tag: 'th',
              className: 'border-b border-border px-2 py-1 text-left font-medium',
              text: { zh: '订单号', en: 'Order ID' }
            },
            {
              tag: 'th',
              className: 'border-b border-border px-2 py-1 text-left font-medium',
              text: { zh: '状态', en: 'Status' }
            }
          ]
        }
      ]
    },
    category: 'display',
    title: { zh: '表头', en: 'Table Header' },
    label: 'Table header',
    description: {
      zh: '表格的表头区域容器',
      en: 'Table header section (<thead>) holding the column heading row. Parent: shadcn:table.'
    },
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Renders the shadcn `TableHeader` element with root attrs, style and children. */
export function ShadcnTableHeader(props: IShadcnTableHeaderProps) {
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined
  return (
    <TableHeader
      {...(props.attrs as object)}
      {...testAttr}
      style={props.style}
      className={props.className}
    >
      {props.children}
    </TableHeader>
  )
}
