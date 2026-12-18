/**
 * Shadcn nav item part (`shadcn:nav-item`): the link of one navigation row. Its children are what
 * the row shows; the `shadcn:nav-row` fragment puts a glyph, a label and a count in it. `current`
 * marks the page the reader is on. A plain click goes to `press`, so the app navigates without a
 * page load; a click with a modifier key keeps the browser's own behaviour (a new tab or window).
 */
import type { MouseEvent, ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnNavItem`. */
type IShadcnNavItemProps = {
  readonly href?: string
  /** Whether the row's page is the one shown, announced as the current page. */
  readonly current?: boolean
  /** Nesting depth: 0 for a top row, 1 for a row inside an opened group. */
  readonly depth?: number
  readonly ariaLabel?: string
  readonly testId?: string
  readonly onPress?: () => void
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  styles: ['shadcn:side-nav'],
  component: 'ShadcnNavItem',
  container: true,
  props: {
    href: 'string',
    current: 'boolean',
    depth: 'number',
    ariaLabel: 'string',
    className: 'string',
    testId: 'string'
  },
  events: ['press'],
  eventPayloads: { press: { type: 'shape', fields: {} } },
  editor: {
    category: 'navigation',
    title: { zh: '导航项', en: 'Nav item' },
    label: 'Nav item',
    description: {
      zh: '导航中一行的链接，内容由子节点组成，并标出当前页面',
      en: 'Link of one navigation row, filled by its children; marks the current page.'
    },
    examples: [
      {
        href: '/members',
        current: true,
        depth: 1,
        ariaLabel: { zh: '成员', en: 'Members' },
        className: 'w-56',
        testId: 'shadcn-nav-item'
      }
    ]
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/**
 * Hands a plain left click to `onPress` instead of loading the page. A click with a modifier key or
 * another button opens a new tab or window, which the browser does on its own.
 */
function pressLink(event: MouseEvent<HTMLAnchorElement>, onPress: (() => void) | undefined): void {
  if (onPress === undefined || event.button !== 0) return
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  onPress()
}

/** Link of one navigation row around its children. */
export function ShadcnNavItem(props: IShadcnNavItemProps) {
  return (
    <a
      data-slot="nav-item"
      data-depth={props.depth}
      href={props.href}
      aria-current={props.current === true ? 'page' : undefined}
      aria-label={props.ariaLabel}
      className={props.className}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
      onClick={(event) => pressLink(event, props.onPress)}
    >
      {props.children}
    </a>
  )
}
