/**
 * Shadcn table part (`shadcn:table`): the bordered table frame. Metadata composes
 * `shadcn:table-caption`, `shadcn:table-header` and `shadcn:table-body` children, and the body's
 * rows usually come from a template.
 */
import type { ReactNode } from 'react'
import { Table } from '../../ui/table.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnTable`. */
type IShadcnTableProps = {
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnTable',
  container: true,
  props: { className: 'string', testId: 'string' },
  events: [],
  editor: {
    category: 'display',
    title: { zh: '表格', en: 'Table' },
    label: 'Table',
    description: {
      zh: '表格外框，里面放标题、表头和表体',
      en: 'Bordered table frame holding a caption, a header and a body.'
    },
    examples: [{ className: 'max-h-96', testId: 'shadcn-table' }],
    preview: {
      children: [
        {
          tag: 'thead',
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
        {
          tag: 'tbody',
          children: [
            {
              tag: 'tr',
              children: [
                { tag: 'td', className: 'px-2 py-1', text: 'ORD-1001' },
                { tag: 'td', className: 'px-2 py-1', text: { zh: '已支付', en: 'Paid' } }
              ]
            }
          ]
        }
      ]
    },
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Bordered frame around a native table holding the composed sections. */
export function ShadcnTable(props: IShadcnTableProps) {
  return (
    <div
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
      style={props.style}
      className={`rounded-lg border ${props.className ?? ''}`}
    >
      <Table>{props.children}</Table>
    </div>
  )
}
