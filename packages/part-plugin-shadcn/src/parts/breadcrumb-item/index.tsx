/**
 * Shadcn breadcrumb link part (`shadcn:breadcrumb-item`): one ancestor in the trail. Following it
 * reports its `value` on `navigate`.
 */
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnBreadcrumbItem`. */
type IShadcnBreadcrumbItemProps = {
  readonly value?: string
  readonly text?: string
  readonly testId?: string
  readonly onNavigate?: (value: string) => void
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnBreadcrumbItem',
  props: { value: 'string', text: 'string', className: 'string', testId: 'string' },
  events: ['navigate'],
  eventPayloads: { navigate: { type: 'string' } },
  editor: {
    preview: { parents: [{ part: 'shadcn:breadcrumb' }] },
    category: 'navigation',
    title: { zh: '路径项', en: 'Crumb' },
    label: 'Crumb',
    description: {
      zh: '面包屑中可跳转的上级路径项，点击上报其取值',
      en: 'Ancestor crumb; following it reports its value on navigate.'
    },
    examples: [
      {
        value: '/orders',
        text: { zh: '订单', en: 'Orders' },
        className: 'gap-1',
        testId: 'shadcn-breadcrumb-item'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** List entry with a button showing `text`; clicking it reports `value`. */
export function ShadcnBreadcrumbItem(props: IShadcnBreadcrumbItemProps) {
  return (
    <li
      data-slot="breadcrumb-item"
      className={`inline-flex items-center gap-1.5 ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      <button
        type="button"
        className="transition-colors hover:text-foreground"
        onClick={() => props.onNavigate?.(props.value ?? '')}
      >
        {props.text}
      </button>
    </li>
  )
}
