/**
 * Shadcn table caption part (`shadcn:table-caption`): the caption of the enclosing `shadcn:table`,
 * read by screen readers as the table's name.
 */
import { TableCaption } from '../../ui/table.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnTableCaption`. */
type IShadcnTableCaptionProps = {
  readonly text?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnTableCaption',
  props: { text: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:table' }] },
    category: 'display',
    title: { zh: '表格标题', en: 'Table caption' },
    label: 'Table caption',
    description: {
      zh: '表格的标题，读屏软件会把它当作表格名称',
      en: 'Caption naming the table for screen readers.'
    },
    examples: [
      {
        text: { zh: '近期订单', en: 'Recent orders' },
        className: 'caption-top',
        testId: 'shadcn-table-caption'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Native caption showing `text`. */
export function ShadcnTableCaption(props: IShadcnTableCaptionProps) {
  return (
    <TableCaption
      className={props.className}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.text}
    </TableCaption>
  )
}
