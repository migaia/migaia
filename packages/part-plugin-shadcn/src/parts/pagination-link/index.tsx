/**
 * Shadcn pagination page part (`shadcn:pagination-link`): one numbered page of the enclosing
 * `shadcn:pagination`, marked current when it is the pagination's page. Pressing it picks the
 * page.
 */
import { useContext } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { PaginationScope } from '../../pagination-state.ts'

/** Props accepted by `ShadcnPaginationLink`. */
type IShadcnPaginationLinkProps = {
  readonly page?: number
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnPaginationLink',
  props: { page: 'number', className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:pagination' }] },
    category: 'navigation',
    title: { zh: '页码', en: 'Page link' },
    label: 'Page link',
    description: {
      zh: '分页中的一个页码按钮，点击后切换到这一页',
      en: 'One numbered page; pressing it picks that page.'
    },
    examples: [{ page: 3, className: 'font-medium', testId: 'shadcn-pagination-link' }],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** List entry with a button showing `page`; the current page is filled and marked for readers. */
export function ShadcnPaginationLink(props: IShadcnPaginationLinkProps) {
  /** Enclosing pagination. */
  const scope = useContext(PaginationScope)
  /** True when this entry is the pagination's current page. */
  const current = scope.page === props.page
  return (
    <li
      data-slot="pagination-link"
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      <button
        type="button"
        disabled={scope.disabled}
        aria-current={current ? 'page' : undefined}
        data-active={current}
        className={`inline-flex size-8 items-center justify-center rounded-md border text-xs tabular-nums hover:bg-accent disabled:pointer-events-none disabled:opacity-40 data-[active=true]:border-transparent data-[active=true]:bg-primary data-[active=true]:text-primary-foreground ${props.className ?? ''}`}
        onClick={() => scope.select(props.page ?? 0)}
      >
        {props.page}
      </button>
    </li>
  )
}
