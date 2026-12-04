/**
 * Shadcn pagination gap part (`shadcn:pagination-ellipsis`): stands for pages the enclosing
 * `shadcn:pagination` skips. Sighted users see an ellipsis icon; screen readers hear `label`.
 */
import { MoreHorizontal } from 'lucide-react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnPaginationEllipsis`. */
type IShadcnPaginationEllipsisProps = {
  readonly label?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnPaginationEllipsis',
  props: { label: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:pagination' }] },
    category: 'navigation',
    title: { zh: '省略页', en: 'Page gap' },
    label: 'Page gap',
    description: {
      zh: '分页中被省略的页码，读屏软件读出它的说明',
      en: 'Stands for skipped pages; screen readers announce its label.'
    },
    examples: [
      {
        label: { zh: '更多页', en: 'More pages' },
        className: 'text-muted-foreground',
        testId: 'shadcn-pagination-ellipsis'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** List entry with an ellipsis icon and a label only screen readers see. */
export function ShadcnPaginationEllipsis(props: IShadcnPaginationEllipsisProps) {
  return (
    <li
      data-slot="pagination-ellipsis"
      className={`inline-flex size-8 items-center justify-center ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      <MoreHorizontal aria-hidden className="size-4" />
      <span className="sr-only">{props.label}</span>
    </li>
  )
}
