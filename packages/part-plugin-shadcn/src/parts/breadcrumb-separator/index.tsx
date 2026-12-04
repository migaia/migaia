/**
 * Shadcn breadcrumb separator part (`shadcn:breadcrumb-separator`): the mark between two crumbs,
 * `text` or a chevron. A separator that opens the list is hidden, so a template can emit one before
 * every crumb.
 */
import { ChevronRight } from 'lucide-react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnBreadcrumbSeparator`. */
type IShadcnBreadcrumbSeparatorProps = {
  readonly text?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnBreadcrumbSeparator',
  props: { text: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:breadcrumb' }] },
    category: 'navigation',
    title: { zh: '分隔符', en: 'Crumb separator' },
    label: 'Crumb separator',
    description: {
      zh: '两个路径项之间的分隔符，默认显示箭头；位于开头时隐藏',
      en: 'Mark between crumbs, a chevron by default; hidden when it opens the list.'
    },
    examples: [{ text: '/', className: 'px-0.5', testId: 'shadcn-breadcrumb-separator' }],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Presentational list entry showing `text`, or a chevron when no text is set. */
export function ShadcnBreadcrumbSeparator(props: IShadcnBreadcrumbSeparatorProps) {
  return (
    <li
      role="presentation"
      aria-hidden="true"
      data-slot="breadcrumb-separator"
      className={`text-muted-foreground/70 first:hidden ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.text ?? <ChevronRight className="size-3.5" />}
    </li>
  )
}
