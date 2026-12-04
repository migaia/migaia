/**
 * Shadcn pagination part (`shadcn:pagination`): the navigation landmark holding the current page.
 * Metadata composes a `shadcn:pagination-previous` step, a `shadcn:pagination-content` list of page
 * links and gaps, and a `shadcn:pagination-next` step; picking a page in any of them reports it on
 * `change`.
 */
import { useMemo, type ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { PaginationScope, type IPaginationScope } from '../../pagination-state.ts'

/** Props accepted by `ShadcnPagination`. */
type IShadcnPaginationProps = {
  readonly page?: number
  readonly ariaLabel?: string
  readonly disabled?: boolean
  readonly testId?: string
  readonly children?: ReactNode
  readonly onChange?: (page: number) => void
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnPagination',
  container: true,
  props: {
    page: 'number',
    ariaLabel: 'string',
    disabled: 'boolean',
    className: 'string',
    testId: 'string'
  },
  events: ['change'],
  eventPayloads: { change: { type: 'number' } },
  editor: {
    category: 'navigation',
    title: { zh: '分页', en: 'Pagination' },
    label: 'Pagination',
    description: {
      zh: '列表与表格的翻页导航，选中某页时上报页码',
      en: 'Page navigation landmark; picking a page reports its 1-based number on change.'
    },
    examples: [
      {
        page: 2,
        ariaLabel: { zh: '分页', en: 'Pagination' },
        disabled: false,
        className: 'justify-end',
        testId: 'shadcn-pagination'
      }
    ]
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/**
 * Reports `next` through `props.onChange` unless the pagination is disabled, `next` is out of range
 * or `next` is already the current page.
 */
function selectPage(props: IShadcnPaginationProps, next: number): void {
  if (props.disabled === true || next < 1 || next === props.page) return
  props.onChange?.(next)
}

/** Navigation landmark sharing the current page with its item children. */
export function ShadcnPagination(props: IShadcnPaginationProps) {
  /** Scope handed to item children; rebuilt when the page, disabled flag or listener changes. */
  const scope = useMemo<IPaginationScope>(
    () => ({
      page: props.page ?? 0,
      disabled: props.disabled === true,
      select: (next) => selectPage(props, next)
    }),
    [props.page, props.disabled, props.onChange]
  )
  return (
    <PaginationScope.Provider value={scope}>
      <nav
        data-slot="pagination"
        aria-label={props.ariaLabel}
        className={`flex items-center gap-1 ${props.className ?? ''}`}
        style={props.style}
        {...(props.attrs as object)}
        {...testIdAttr(props.testId)}
      >
        {props.children}
      </nav>
    </PaginationScope.Provider>
  )
}
