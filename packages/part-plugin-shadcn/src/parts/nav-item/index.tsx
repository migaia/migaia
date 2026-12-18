/**
 * Shadcn nav item part (`shadcn:nav-item`): one link row of a side navigation or a menu list, with
 * an optional glyph, a label and an optional count. `current` marks the page the reader is on. A
 * plain click goes to `press`, so the app navigates without a page load; a click with a modifier
 * key keeps the browser's own behaviour (a new tab or window).
 */
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { NavItemBody, navCurrent, pressNavLink } from '../../nav-item-body.tsx'

/** Props accepted by `ShadcnNavItem`. */
type IShadcnNavItemProps = {
  readonly label?: string
  readonly href?: string
  readonly icon?: string
  /** Whether the row's page is the one shown, announced as the current page. */
  readonly current?: boolean
  readonly count?: string
  /** Nesting depth: 0 for a top row, 1 for a row inside an opened group. */
  readonly depth?: number
  readonly ariaLabel?: string
  readonly testId?: string
  readonly onPress?: () => void
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  styles: ['shadcn:side-nav'],
  component: 'ShadcnNavItem',
  props: {
    label: 'string',
    href: 'string',
    icon: {
      type: 'string',
      options: [
        'search',
        'chevrons',
        'close',
        'undo',
        'redo',
        'info',
        'plus',
        'trash',
        'back',
        'dashboard',
        'users',
        'sliders',
        'palette',
        'logic',
        'layout',
        'languages',
        'audit',
        'settings',
        'projects',
        'map',
        'box',
        'package',
        'database',
        'rocket',
        'history',
        'org',
        'user',
        'shield',
        'logout',
        'open',
        'panel'
      ]
    },
    current: 'boolean',
    count: 'string',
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
      zh: '侧边导航的一行链接：图标、名称和可选的数量，并标出当前页面',
      en: 'One side-navigation link: glyph, name and an optional count; marks the current page.'
    },
    examples: [
      {
        label: { zh: '成员', en: 'Members' },
        href: '/members',
        icon: 'users',
        current: true,
        count: '3',
        depth: 1,
        ariaLabel: { zh: '成员', en: 'Members' },
        className: 'w-56',
        testId: 'shadcn-nav-item'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** One link row of a side navigation. */
export function ShadcnNavItem(props: IShadcnNavItemProps) {
  return (
    <a
      data-slot="nav-item"
      data-depth={props.depth}
      href={props.href}
      aria-current={navCurrent(props.current)}
      aria-label={props.ariaLabel}
      className={props.className}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
      onClick={(event) => pressNavLink(event, props.onPress)}
    >
      <NavItemBody icon={props.icon} label={props.label} count={props.count} />
    </a>
  )
}
