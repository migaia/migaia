/**
 * Shadcn navigation link part (`shadcn:navigation-menu-item`): one link of the enclosing
 * `shadcn:navigation-menu`. Following it reports its `value` on `navigate` instead of loading
 * `href`; a disabled link reports nothing.
 */
import type { MouseEvent } from 'react'
import * as NavPrimitive from '@radix-ui/react-navigation-menu'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnNavigationMenuItem`. */
type IShadcnNavigationMenuItemProps = {
  readonly value?: string
  readonly text?: string
  readonly href?: string
  readonly active?: boolean
  readonly disabled?: boolean
  readonly testId?: string
  readonly onNavigate?: (value: string) => void
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix NavigationMenu link', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnNavigationMenuItem',
  props: {
    value: 'string',
    text: 'string',
    href: 'string',
    active: 'boolean',
    disabled: 'boolean',
    className: 'string',
    testId: 'string'
  },
  events: ['navigate'],
  eventPayloads: { navigate: { type: 'string' } },
  editor: {
    preview: { parents: [{ part: 'shadcn:navigation-menu' }] },
    category: 'navigation',
    title: { zh: '导航链接', en: 'Navigation link' },
    label: 'Navigation link',
    description: {
      zh: '导航菜单中的一个链接，点击上报其取值',
      en: 'One link; following it reports its value on navigate.'
    },
    examples: [
      {
        value: 'orders',
        text: { zh: '订单', en: 'Orders' },
        href: '/orders',
        active: true,
        disabled: false,
        className: 'px-4',
        testId: 'shadcn-navigation-menu-item'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Reports `props.value` for a click on an enabled link and keeps the browser from following it. */
function followLink(props: IShadcnNavigationMenuItemProps, event: MouseEvent): void {
  event.preventDefault()
  if (props.disabled === true) return
  props.onNavigate?.(props.value ?? '')
}

/** Radix navigation item and link showing `text`, marked current while `active`. */
export function ShadcnNavigationMenuItem(props: IShadcnNavigationMenuItemProps) {
  return (
    <NavPrimitive.Item
      data-slot="navigation-menu-item"
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      <NavPrimitive.Link
        href={props.href ?? '#'}
        active={props.active}
        aria-disabled={props.disabled}
        onClick={(event) => followLink(props, event)}
        className={`inline-flex h-8 items-center rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground data-[active]:bg-accent data-[active]:text-accent-foreground aria-disabled:pointer-events-none aria-disabled:opacity-50 ${props.className ?? ''}`}
      >
        {props.text}
      </NavPrimitive.Link>
    </NavPrimitive.Item>
  )
}
