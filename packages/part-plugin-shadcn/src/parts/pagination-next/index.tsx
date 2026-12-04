/**
 * Shadcn pagination step part (`shadcn:pagination-next`): steps the enclosing `shadcn:pagination`
 * to `page`. Metadata binds `page` and `disabled` from the page window.
 */
import { useContext } from 'react'
import { ChevronRight } from 'lucide-react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { PaginationScope } from '../../pagination-state.ts'

/** Props accepted by `ShadcnPaginationNext`. */
type IShadcnPaginationNextProps = {
  readonly page?: number
  readonly text?: string
  readonly ariaLabel?: string
  readonly disabled?: boolean
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnPaginationNext',
  props: {
    page: 'number',
    text: 'string',
    ariaLabel: 'string',
    disabled: 'boolean',
    className: 'string',
    testId: 'string'
  },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:pagination' }] },
    category: 'navigation',
    title: { zh: '下一页', en: 'Next page' },
    label: 'Next page',
    description: {
      zh: '跳到后一页的按钮，到最后一页时应禁用',
      en: 'Steps to the page after; disable it on the last page.'
    },
    examples: [
      {
        page: 2,
        text: { zh: '下一页', en: 'Next' },
        ariaLabel: { zh: '下一页', en: 'Next page' },
        disabled: false,
        className: 'px-3',
        testId: 'shadcn-pagination-next'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Button showing `text` and an arrow; pressing it picks `page`. */
export function ShadcnPaginationNext(props: IShadcnPaginationNextProps) {
  /** Enclosing pagination. */
  const scope = useContext(PaginationScope)
  return (
    <button
      type="button"
      data-slot="pagination-next"
      aria-label={props.ariaLabel}
      disabled={props.disabled === true || scope.disabled}
      className={`inline-flex h-8 items-center gap-1 rounded-md border px-2.5 text-xs hover:bg-accent disabled:pointer-events-none disabled:opacity-40 ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
      onClick={() => scope.select(props.page ?? 0)}
    >
      <span>{props.text}</span>
      <ChevronRight aria-hidden className="size-3.5" />
    </button>
  )
}
