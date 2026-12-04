/**
 * Shadcn table primitive part (`shadcn:table-row`): One table row (<tr>) holding head or data
 * cells. A row reports `press` when clicked, for example to open the record it shows.
 */
import type { ReactNode } from 'react'
import { TableRow } from '../../ui/table.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnTableRow`. */
type IShadcnTableRowProps = {
  readonly testId?: string
  readonly children?: ReactNode
  readonly onPress?: () => void
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnTableRow',
  container: true,
  marker: 'attrs',
  props: {
    testId: 'string'
  },
  events: ['press'],
  editor: {
    examples: [{ testId: 'order-row-1' }],
    preview: {
      wrapper: 'table > tbody',
      wrapperClassName: 'w-full border-collapse text-xs',
      children: [
        { tag: 'td', className: 'px-2 py-1', text: 'ORD-1001' },
        { tag: 'td', className: 'px-2 py-1', text: { zh: '已支付', en: 'Paid' } }
      ]
    },
    category: 'display',
    title: { zh: '表格行', en: 'Table Row' },
    label: 'Table row',
    description: {
      zh: '表格中的单行容器',
      en: 'One table row (<tr>) holding head or data cells. Parent: shadcn:table-header, shadcn:table-body.'
    },
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Renders the shadcn `TableRow` element with root attrs, style and children; reports clicks. */
export function ShadcnTableRow(props: IShadcnTableRowProps) {
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined
  return (
    <TableRow
      {...(props.attrs as object)}
      {...testAttr}
      style={props.style}
      className={props.className}
      onClick={() => props.onPress?.()}
    >
      {props.children}
    </TableRow>
  )
}
