/** Shared shadcn Breadcrumb part (`shadcn:breadcrumb`) rendering semantic navigation trails. */
import type { ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  normalizeNamedOptions,
  readDelegatedAttr,
  testIdAttr,
  type IRawOption,
  type IShadcnPartInput
} from '../../helpers.ts'

/** Navigation detail payload emitted when a breadcrumb link is activated. */
type IBreadcrumbNavigateDetail = {
  readonly value: string
  readonly label: string
  readonly href?: string
}

/** Props accepted by `ShadcnBreadcrumb`. */
type IShadcnBreadcrumbProps = {
  readonly items?: readonly IRawOption[]
  readonly separator?: string
  readonly testId?: string
  readonly children?: ReactNode
  readonly onNavigate?: (detail: IBreadcrumbNavigateDetail) => void
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnBreadcrumb',
  container: true,
  props: {
    items: 'array',
    separator: 'string',
    testId: 'string'
  },
  events: ['navigate'],
  eventPayloads: {
    navigate: { type: 'shape', fields: { value: 'string', label: 'string', href: 'string' } }
  },
  editor: {
    category: 'navigation',
    title: { zh: '面包屑', en: 'Breadcrumb' },
    label: 'Breadcrumb',
    description: {
      zh: '展示当前页面层级路径的面包屑导航',
      en: 'Hierarchical path indicator emitting navigate events on parent links.'
    },
    examples: [
      {
        items: [
          { label: { zh: '首页', en: 'Home' }, value: '/' },
          { label: { zh: '订单', en: 'Orders' }, value: '/orders' }
        ]
      },
      { separator: 'separator', testId: 'shadcn-breadcrumb' }
    ],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn semantic Breadcrumb navigation trail with delegated link clicks. */
export function ShadcnBreadcrumb(props: IShadcnBreadcrumbProps) {
  /** Normalized breadcrumb items in display order. */
  const items = normalizeNamedOptions(props.items)
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  return (
    <nav
      aria-label="breadcrumb"
      data-slot="breadcrumb"
      className={props.className}
      style={props.style}
      {...(props.attrs as object)}
      {...testAttr}
      onClick={(e) => {
        /** Index read from the clicked breadcrumb button. */
        const rawIdx = readDelegatedAttr(e.target, 'crumb-index')
        if (rawIdx === undefined) return
        /** Matched breadcrumb entry. */
        const entry = items[Number(rawIdx)]
        if (entry) props.onNavigate?.({ value: entry.value, label: entry.label, href: entry.href })
      }}
    >
      <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
        {items.map((item, idx) => (
          <li key={`${idx}-${item.value}`} className="inline-flex items-center gap-1.5">
            {idx > 0 ? (
              <span role="presentation" aria-hidden="true" className="text-muted-foreground/70">
                {props.separator ?? <ChevronRight className="size-3.5" />}
              </span>
            ) : null}
            {idx === items.length - 1 ? (
              <span aria-current="page" className="font-normal text-foreground">
                {item.label}
              </span>
            ) : (
              <button
                type="button"
                data-crumb-index={idx}
                className="transition-colors hover:text-foreground"
              >
                {item.label}
              </button>
            )}
          </li>
        ))}
        {props.children}
      </ol>
    </nav>
  )
}
