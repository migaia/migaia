/**
 * Shadcn breadcrumb current-page part (`shadcn:breadcrumb-page`): the last entry of the trail,
 * marked as the current page and not clickable.
 */
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnBreadcrumbPage`. */
type IShadcnBreadcrumbPageProps = {
  readonly text?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  styles: ['shadcn:header-bar'],
  component: 'ShadcnBreadcrumbPage',
  props: { text: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:breadcrumb' }] },
    category: 'navigation',
    title: { zh: '当前页', en: 'Current page' },
    label: 'Current page',
    description: {
      zh: '面包屑末尾的当前页，不可点击',
      en: 'Last crumb, marked as the current page.'
    },
    examples: [
      {
        text: { zh: '订单详情', en: 'Order detail' },
        className: 'font-medium',
        testId: 'shadcn-breadcrumb-page'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** List entry showing `text` as the current page. */
export function ShadcnBreadcrumbPage(props: IShadcnBreadcrumbPageProps) {
  return (
    <li
      data-slot="breadcrumb-page"
      className={`inline-flex items-center ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      <span aria-current="page" className="font-normal text-foreground">
        {props.text}
      </span>
    </li>
  )
}
