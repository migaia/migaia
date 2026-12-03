/**
 * Shared titled panel/inspector section container (`shadcn:section`) with optional badge and
 * collapsible toggle.
 */
import { useState, type ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { cn } from '../../lib/utils.ts'

/** Props accepted by `ShadcnSection`. */
type IShadcnSectionProps = {
  readonly title?: string
  readonly badge?: string
  readonly collapsible?: boolean
  readonly defaultOpen?: boolean
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnSection',
  marker: 'attrs',
  container: true,
  props: {
    title: 'string',
    badge: 'string',
    collapsible: 'boolean',
    defaultOpen: 'boolean',
    testId: 'string'
  },
  events: [],
  editor: {
    category: 'layout',
    title: { zh: '分区容器', en: 'Section' },
    label: 'Section',
    description: {
      zh: '用于组织页面模块的语义化分区容器',
      en: 'Titled panel section with optional badge and collapsible body.'
    },
    examples: [
      { title: { zh: '详细信息', en: 'Details' }, collapsible: true },
      { badge: 'badge', defaultOpen: true, testId: 'shadcn-section' }
    ],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared titled section container supporting an optional pill badge and collapsible body. */
export function ShadcnSection(props: IShadcnSectionProps) {
  /** Tracks expanded state when `collapsible` is enabled. */
  const [open, setOpen] = useState(props.defaultOpen ?? true)
  /** Effective visibility of child content. */
  const isExpanded = props.collapsible ? open : true
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined
  /** Whether a section heading bar should be rendered. */
  const hasHeader = Boolean(props.title || props.badge)

  return (
    <section
      {...(props.attrs as object)}
      {...testAttr}
      style={props.style}
      className={cn('flex flex-col gap-1.5', props.className)}
    >
      {hasHeader ? (
        props.collapsible ? (
          <button
            type="button"
            aria-expanded={isExpanded}
            onClick={() => setOpen(!open)}
            className="flex w-full items-center justify-between gap-2 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            <span>{props.title}</span>
            <span className="inline-flex items-center gap-1.5">
              {props.badge ? (
                <span className="rounded-full bg-secondary px-1.5 py-0.5 font-mono text-[10px] font-medium normal-case text-secondary-foreground">
                  {props.badge}
                </span>
              ) : null}
              <span aria-hidden="true">{isExpanded ? '▾' : '▸'}</span>
            </span>
          </button>
        ) : (
          <div className="flex items-center justify-between gap-2">
            {props.title ? (
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {props.title}
              </h3>
            ) : null}
            {props.badge ? (
              <span className="rounded-full bg-secondary px-1.5 py-0.5 font-mono text-[10px] font-medium text-secondary-foreground">
                {props.badge}
              </span>
            ) : null}
          </div>
        )
      ) : null}
      {isExpanded ? props.children : null}
    </section>
  )
}
