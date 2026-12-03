/**
 * Shared shadcn Pagination part (`shadcn:pagination`) providing Previous/Next and numbered page
 * controls.
 */
import { ChevronLeft, ChevronRight, MoreHorizontal } from 'lucide-react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { readDelegatedAttr, testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnPagination`. */
type IShadcnPaginationProps = {
  readonly page?: number
  readonly totalPages?: number
  readonly total?: number
  readonly pageSize?: number
  readonly prevLabel?: string
  readonly nextLabel?: string
  readonly disabled?: boolean
  readonly testId?: string
  readonly onChange?: (page: number) => void
} & IRootProps

/** Computes visible page tokens (1-based page numbers or `'ellipsis'`) in O(1) bounded size. */
function computePageTokens(current: number, totalPages: number): readonly (number | 'ellipsis')[] {
  if (totalPages <= 7) {
    const out: number[] = []
    for (let i = 1; i <= totalPages; i += 1) out.push(i)
    return out
  }
  const tokens: (number | 'ellipsis')[] = [1]
  const start = Math.max(2, current - 1)
  const end = Math.min(totalPages - 1, current + 1)
  if (start > 2) tokens.push('ellipsis')
  for (let i = start; i <= end; i += 1) tokens.push(i)
  if (end < totalPages - 1) tokens.push('ellipsis')
  tokens.push(totalPages)
  return tokens
}

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnPagination',
  props: {
    page: 'number',
    totalPages: 'number',
    total: 'number',
    pageSize: 'number',
    prevLabel: 'string',
    nextLabel: 'string',
    disabled: 'boolean',
    testId: 'string'
  },
  events: ['change'],
  eventPayloads: { change: { type: 'number' } },
  editor: {
    category: 'navigation',
    title: { zh: '分页', en: 'Pagination' },
    label: 'Pagination',
    description: {
      zh: '列表与表格的分页切换控件',
      en: 'Accessible page navigation bar emitting 1-based page indices on change.'
    },
    examples: [
      {
        page: 1,
        totalPages: 5,
        prevLabel: { zh: '上一页', en: 'Prev' },
        nextLabel: { zh: '下一页', en: 'Next' }
      },
      { total: 1, pageSize: 1, disabled: true, testId: 'shadcn-pagination' }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn Pagination bar supporting either `totalPages` or `total` + `pageSize`. */
export function ShadcnPagination(props: IShadcnPaginationProps) {
  /** Effective page count derived from `totalPages` or `total / pageSize`. */
  const derivedTotal =
    props.totalPages !== undefined
      ? Math.max(1, Math.floor(props.totalPages))
      : props.total !== undefined
        ? Math.max(1, Math.ceil(props.total / Math.max(1, props.pageSize ?? 10)))
        : 1
  /** Clamped 1-based active page index. */
  const current = Math.max(1, Math.min(derivedTotal, Math.floor(props.page ?? 1)))
  /** Bounded sequence of page numbers and ellipsis markers. */
  const tokens = computePageTokens(current, derivedTotal)
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  return (
    <nav
      role="navigation"
      aria-label="pagination"
      data-slot="pagination"
      className={`flex items-center gap-1 ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testAttr}
      onClick={(e) => {
        if (props.disabled) return
        /** Delegated 1-based target page number. */
        const raw = readDelegatedAttr(e.target, 'page-num')
        if (raw === undefined) return
        const next = Number(raw)
        if (Number.isFinite(next) && next >= 1 && next <= derivedTotal && next !== current) {
          props.onChange?.(next)
        }
      }}
    >
      <button
        type="button"
        aria-label="Previous page"
        disabled={props.disabled || current <= 1}
        data-page-num={current - 1}
        className="inline-flex h-8 items-center gap-1 rounded-md border px-2.5 text-xs hover:bg-accent disabled:pointer-events-none disabled:opacity-40"
      >
        <ChevronLeft className="size-3.5" />
        <span>{props.prevLabel ?? 'Prev'}</span>
      </button>
      {tokens.map((token, idx) =>
        token === 'ellipsis' ? (
          <span
            key={`e-${idx}`}
            className="inline-flex size-8 items-center justify-center text-muted-foreground"
          >
            <MoreHorizontal className="size-4" />
          </span>
        ) : (
          <button
            key={token}
            type="button"
            data-page-num={token}
            disabled={props.disabled}
            aria-current={token === current ? 'page' : undefined}
            className={`inline-flex size-8 items-center justify-center rounded-md text-xs tabular-nums ${
              token === current ? 'bg-primary text-primary-foreground' : 'border hover:bg-accent'
            } disabled:pointer-events-none disabled:opacity-40`}
          >
            {token}
          </button>
        )
      )}
      <button
        type="button"
        aria-label="Next page"
        disabled={props.disabled || current >= derivedTotal}
        data-page-num={current + 1}
        className="inline-flex h-8 items-center gap-1 rounded-md border px-2.5 text-xs hover:bg-accent disabled:pointer-events-none disabled:opacity-40"
      >
        <span>{props.nextLabel ?? 'Next'}</span>
        <ChevronRight className="size-3.5" />
      </button>
    </nav>
  )
}
