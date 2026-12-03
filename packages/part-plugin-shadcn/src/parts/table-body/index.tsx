/**
 * Shadcn table primitive part (`shadcn:table-body`): Table body section (<tbody>); put a `template`
 * here to render one row per record.
 */
import type { ReactNode } from 'react'
import { TableBody } from '../../ui/table.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnTableBody`. */
type IShadcnTableBodyProps = {
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnTableBody',
  container: true,
  marker: 'attrs',
  props: {
    testId: 'string'
  },
  events: [],
  editor: {
    examples: [{ testId: 'orders-body' }],
    preview: {
      wrapper: 'table',
      wrapperClassName: 'w-full border-collapse text-xs',
      children: [
        {
          tag: 'tr',
          children: [
            { tag: 'td', className: 'px-2 py-1', text: 'ORD-1001' },
            { tag: 'td', className: 'px-2 py-1', text: { zh: '已支付', en: 'Paid' } }
          ]
        }
      ]
    },
    category: 'display',
    title: { zh: '表格主体', en: 'Table Body' },
    label: 'Table body',
    description: {
      zh: '表格的数据行主体区域',
      en: 'Table body section (<tbody>); put a `template` here to render one row per record. Parent: shadcn:table.'
    },
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Renders the shadcn `TableBody` element with root attrs, style and children. */
export function ShadcnTableBody(props: IShadcnTableBodyProps) {
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined
  return (
    <TableBody
      {...(props.attrs as object)}
      {...testAttr}
      style={props.style}
      className={props.className}
    >
      {props.children}
    </TableBody>
  )
}
