/**
 * Shared shadcn Breadcrumb root part (`shadcn:breadcrumb`): the navigation landmark and list of a
 * path trail. Metadata composes `shadcn:breadcrumb-item`, `-page` and `-separator` parts inside it,
 * usually through a template over the path entries.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnBreadcrumb`. */
type IShadcnBreadcrumbProps = {
  readonly ariaLabel?: string
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnBreadcrumb',
  container: true,
  props: { ariaLabel: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    category: 'navigation',
    title: { zh: '面包屑', en: 'Breadcrumb' },
    label: 'Breadcrumb',
    description: {
      zh: '面包屑根节点；路径项、当前页与分隔符由 shadcn:breadcrumb-* 组合',
      en: 'Breadcrumb root; compose its crumbs, page and separators from shadcn:breadcrumb-* parts.'
    },
    examples: [
      {
        ariaLabel: { zh: '路径', en: 'Breadcrumb' },
        className: 'py-1',
        testId: 'shadcn-breadcrumb'
      }
    ],
    dropConstraints: {
      accepts: ['shadcn:breadcrumb-item', 'shadcn:breadcrumb-page', 'shadcn:breadcrumb-separator']
    }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Navigation landmark labelled `ariaLabel` around the ordered crumb list. */
export function ShadcnBreadcrumb(props: IShadcnBreadcrumbProps) {
  return (
    <nav
      aria-label={props.ariaLabel}
      data-slot="breadcrumb"
      className={props.className}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
        {props.children}
      </ol>
    </nav>
  )
}
