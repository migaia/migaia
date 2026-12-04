/**
 * Shared shadcn NavigationMenu root part (`shadcn:navigation-menu`) backed by Radix NavigationMenu:
 * the landmark and link list. Metadata composes one `shadcn:navigation-menu-item` per link.
 */
import type { ReactNode } from 'react'
import * as NavPrimitive from '@radix-ui/react-navigation-menu'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnNavigationMenu`. */
type IShadcnNavigationMenuProps = {
  readonly orientation?: 'horizontal' | 'vertical'
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix NavigationMenu', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnNavigationMenu',
  container: true,
  props: {
    orientation: { type: 'string', options: ['horizontal', 'vertical'] },
    className: 'string',
    testId: 'string'
  },
  events: [],
  editor: {
    category: 'navigation',
    title: { zh: '导航菜单', en: 'Navigation Menu' },
    label: 'Navigation Menu',
    description: {
      zh: '导航菜单根节点；每个链接由 shadcn:navigation-menu-item 组合',
      en: 'Navigation menu root; compose one shadcn:navigation-menu-item per link.'
    },
    examples: [{ orientation: 'horizontal', className: 'gap-2', testId: 'shadcn-navigation-menu' }],
    dropConstraints: { accepts: ['shadcn:navigation-menu-item'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Radix navigation landmark around the link list metadata composes. */
export function ShadcnNavigationMenu(props: IShadcnNavigationMenuProps) {
  return (
    <NavPrimitive.Root
      data-slot="navigation-menu"
      orientation={props.orientation ?? 'horizontal'}
      className={`relative flex items-center ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      <NavPrimitive.List className="flex flex-wrap items-center gap-1 data-[orientation=vertical]:flex-col data-[orientation=vertical]:items-stretch">
        {props.children}
      </NavPrimitive.List>
    </NavPrimitive.Root>
  )
}
