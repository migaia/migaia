/**
 * Shadcn pagination list part (`shadcn:pagination-content`): the list of page entries inside a
 * `shadcn:pagination`, between its previous and next steps. Metadata fills it with
 * `shadcn:pagination-link` and `shadcn:pagination-ellipsis` children, usually through a template.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnPaginationContent`. */
type IShadcnPaginationContentProps = {
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnPaginationContent',
  container: true,
  props: { className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:pagination' }] },
    category: 'navigation',
    title: { zh: '页码列表', en: 'Page list' },
    label: 'Page list',
    description: {
      zh: '分页中放页码和省略页的列表',
      en: 'List holding the page links and gaps of a pagination.'
    },
    examples: [{ className: 'gap-2', testId: 'shadcn-pagination-content' }]
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Horizontal list of page entries. */
export function ShadcnPaginationContent(props: IShadcnPaginationContentProps) {
  return (
    <ul
      data-slot="pagination-content"
      className={`flex items-center gap-1 ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.children}
    </ul>
  )
}
