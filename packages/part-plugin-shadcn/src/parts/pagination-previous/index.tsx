/**
 * Shadcn pagination step part (`shadcn:pagination-previous`): steps the enclosing
 * `shadcn:pagination` to `page`. Metadata binds `page` and `disabled` from the page window.
 */
import { useContext } from 'react'
import { ChevronLeft } from 'lucide-react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { PaginationScope } from '../../pagination-state.ts'

/** Props accepted by `ShadcnPaginationPrevious`. */
type IShadcnPaginationPreviousProps = {
  readonly page?: number
  readonly text?: string
  readonly ariaLabel?: string
  readonly disabled?: boolean
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnPaginationPrevious',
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
    title: { zh: '上一页', en: 'Previous page' },
    label: 'Previous page',
    description: {
      zh: '跳到前一页的按钮，到第一页时应禁用',
      en: 'Steps to the page before; disable it on the first page.'
    },
    examples: [
      {
        page: 2,
        text: { zh: '上一页', en: 'Previous' },
        ariaLabel: { zh: '上一页', en: 'Previous page' },
        disabled: false,
        className: 'px-3',
        testId: 'shadcn-pagination-previous'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Button showing `text` and an arrow; pressing it picks `page`. */
export function ShadcnPaginationPrevious(props: IShadcnPaginationPreviousProps) {
  /** Enclosing pagination. */
  const scope = useContext(PaginationScope)
  return (
    <button
      type="button"
      data-slot="pagination-previous"
      aria-label={props.ariaLabel}
      disabled={props.disabled === true || scope.disabled}
      className={`inline-flex h-8 items-center gap-1 rounded-md border px-2.5 text-xs hover:bg-accent disabled:pointer-events-none disabled:opacity-40 ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
      onClick={() => scope.select(props.page ?? 0)}
    >
      <ChevronLeft aria-hidden className="size-3.5" />
      <span>{props.text}</span>
    </button>
  )
}
