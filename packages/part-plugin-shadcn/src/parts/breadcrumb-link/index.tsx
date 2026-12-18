/**
 * Shadcn breadcrumb link part (`shadcn:breadcrumb-link`): one ancestor in the trail as a real link.
 * A plain left click stays in the app and reports `href` on `navigate`; a click with a modifier key
 * or another button keeps the browser default, such as opening a new tab. `current` marks the crumb
 * of the page being shown. A crumb without an address is `shadcn:breadcrumb-item`.
 */
import type { MouseEvent } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnBreadcrumbLink`. */
type IShadcnBreadcrumbLinkProps = {
  readonly href?: string
  readonly text?: string
  readonly current?: boolean
  readonly testId?: string
  readonly onNavigate?: (href: string) => void
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  styles: ['shadcn:header-bar'],
  component: 'ShadcnBreadcrumbLink',
  props: {
    href: 'string',
    text: 'string',
    current: 'boolean',
    className: 'string',
    testId: 'string'
  },
  events: ['navigate'],
  eventPayloads: { navigate: { type: 'string' } },
  editor: {
    preview: { parents: [{ part: 'shadcn:breadcrumb' }] },
    category: 'navigation',
    title: { zh: '路径链接', en: 'Crumb link' },
    label: 'Crumb link',
    description: {
      zh: '面包屑中带地址的上级路径项；点击上报地址，按住修饰键可在新标签页打开',
      en: 'Ancestor crumb with an address; a click reports it on navigate, a modified click opens it.'
    },
    examples: [
      {
        href: '/orders',
        text: { zh: '订单', en: 'Orders' },
        current: false,
        className: 'gap-1',
        testId: 'shadcn-breadcrumb-link'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/**
 * Handles a click on the link. A plain left click is kept in the app and reported; a click with a
 * modifier key or another button is left to the browser.
 */
function followLink(event: MouseEvent<HTMLAnchorElement>, props: IShadcnBreadcrumbLinkProps): void {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  props.onNavigate?.(props.href ?? '')
}

/** List entry with a link to `href` showing `text`. */
export function ShadcnBreadcrumbLink(props: IShadcnBreadcrumbLinkProps) {
  return (
    <li
      data-slot="breadcrumb-link"
      className={`inline-flex items-center gap-1.5 ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      <a
        href={props.href}
        aria-current={props.current === true ? 'page' : undefined}
        className="transition-colors hover:text-foreground"
        onClick={(event) => followLink(event, props)}
      >
        {props.text}
      </a>
    </li>
  )
}
