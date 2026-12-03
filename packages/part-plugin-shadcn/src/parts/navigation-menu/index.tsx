/** Shared shadcn NavigationMenu part (`shadcn:navigation-menu`) backed by Radix NavigationMenu. */
import type { ReactNode } from 'react'
import * as NavPrimitive from '@radix-ui/react-navigation-menu'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  normalizeNamedOptions,
  readDelegatedAttr,
  testIdAttr,
  type IRawOption,
  type IShadcnPartInput
} from '../../helpers.ts'

/** Navigation event payload emitted when a navigation item is selected. */
type INavSelectDetail = {
  readonly value: string
  readonly label: string
  readonly href?: string
}

/** Props accepted by `ShadcnNavigationMenu`. */
type IShadcnNavigationMenuProps = {
  readonly items?: readonly IRawOption[]
  readonly activeValue?: string
  readonly orientation?: 'horizontal' | 'vertical'
  readonly testId?: string
  readonly children?: ReactNode
  readonly onNavigate?: (detail: INavSelectDetail) => void
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix NavigationMenu', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnNavigationMenu',
  container: true,
  props: {
    items: 'array',
    activeValue: 'string',
    orientation: { type: 'string', options: ['horizontal', 'vertical'] },
    testId: 'string'
  },
  events: ['navigate'],
  eventPayloads: {
    navigate: { type: 'shape', fields: { value: 'string', label: 'string', href: 'string' } }
  },
  editor: {
    category: 'navigation',
    title: { zh: '导航菜单', en: 'Navigation Menu' },
    label: 'Navigation Menu',
    description: {
      zh: '支持多级展开的顶部导航菜单',
      en: 'Accessible top or vertical navigation menu backed by Radix NavigationMenu.'
    },
    examples: [
      {
        items: [
          { value: 'home', label: { zh: '首页', en: 'Home' } },
          { value: 'docs', label: { zh: '文档', en: 'Docs' } }
        ],
        activeValue: 'home'
      },
      { orientation: 'horizontal', testId: 'shadcn-navigation-menu' }
    ],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn Radix NavigationMenu emitting navigation payloads via delegated item activation. */
export function ShadcnNavigationMenu(props: IShadcnNavigationMenuProps) {
  /** Normalized navigation link entries. */
  const items = normalizeNamedOptions(props.items)
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  return (
    <NavPrimitive.Root
      data-slot="navigation-menu"
      orientation={props.orientation ?? 'horizontal'}
      className={`relative flex items-center ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testAttr}
      onClick={(e) => {
        /** Delegated navigation item index. */
        const rawIdx = readDelegatedAttr(e.target, 'nav-idx')
        if (rawIdx === undefined) return
        const entry = items[Number(rawIdx)]
        if (entry && !entry.disabled) {
          e.preventDefault()
          props.onNavigate?.({ value: entry.value, label: entry.label, href: entry.href })
        }
      }}
    >
      <NavPrimitive.List className="flex flex-wrap items-center gap-1">
        {items.map((item, idx) => {
          /** Whether this entry matches `activeValue`. */
          const active = props.activeValue === item.value
          return (
            <NavPrimitive.Item key={`${idx}-${item.value}`}>
              <NavPrimitive.Link
                href={item.href ?? '#'}
                active={active}
                data-nav-idx={idx}
                aria-disabled={item.disabled}
                className={`inline-flex h-8 items-center rounded-md px-3 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground ${
                  active ? 'bg-accent text-accent-foreground' : 'text-muted-foreground'
                } ${item.disabled ? 'pointer-events-none opacity-50' : ''}`}
              >
                {item.label}
              </NavPrimitive.Link>
            </NavPrimitive.Item>
          )
        })}
        {props.children}
      </NavPrimitive.List>
    </NavPrimitive.Root>
  )
}
