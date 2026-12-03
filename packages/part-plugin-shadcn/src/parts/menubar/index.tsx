/** Shared shadcn Menubar part (`shadcn:menubar`) backed by Radix Menubar. */
import type { ReactNode } from 'react'
import * as MenubarPrimitive from '@radix-ui/react-menubar'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  normalizeNamedOptions,
  testIdAttr,
  type IRawOption,
  type IShadcnPartInput
} from '../../helpers.ts'

/** One top-level menu group inside `ShadcnMenubar`. */
type IMenubarGroup = {
  readonly label: string
  readonly items?: readonly IRawOption[]
}

/** Props accepted by `ShadcnMenubar`. */
type IShadcnMenubarProps = {
  readonly menus?: readonly IMenubarGroup[]
  readonly testId?: string
  readonly children?: ReactNode
  readonly onSelect?: (value: string) => void
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Menubar', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnMenubar',
  container: true,
  props: {
    menus: 'array',
    testId: 'string'
  },
  events: ['select'],
  eventPayloads: { select: { type: 'string' } },
  editor: {
    category: 'menu',
    title: { zh: '菜单栏', en: 'Menubar' },
    label: 'Menubar',
    description: {
      zh: '桌面风格顶部应用菜单栏',
      en: 'Desktop-style horizontal application menubar backed by Radix Menubar.'
    },
    examples: [
      {
        testId: 'shadcn-menubar',
        menus: [
          {
            label: { zh: '文件', en: 'File' },
            items: [
              { zh: '新建', en: 'New' },
              { zh: '保存', en: 'Save' }
            ]
          },
          {
            label: { zh: '编辑', en: 'Edit' },
            items: [
              { zh: '撤销', en: 'Undo' },
              { zh: '重做', en: 'Redo' }
            ]
          }
        ]
      }
    ],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/**
 * Shared shadcn Radix Menubar rendering top-level menus and emitting chosen item values on
 * `select`.
 */
export function ShadcnMenubar(props: IShadcnMenubarProps) {
  /** Configured menubar groups. */
  const menus = props.menus ?? []
  /** Rendered Radix Menubar.Menu nodes constructed without nested callbacks. */
  const menuNodes: ReactNode[] = []
  for (let m = 0; m < menus.length; m += 1) {
    const group = menus[m]
    const items = normalizeNamedOptions(group.items)
    const entryNodes: ReactNode[] = []
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i]
      if (item.separator) {
        entryNodes.push(
          <MenubarPrimitive.Separator key={`sep-${i}`} className="-mx-1 my-1 h-px bg-border" />
        )
        continue
      }
      entryNodes.push(
        <MenubarPrimitive.Item
          key={`${i}-${item.value}`}
          disabled={item.disabled}
          onSelect={() => props.onSelect?.(item.value)}
          className="relative flex cursor-default items-center justify-between gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-disabled:opacity-50"
        >
          <span>{item.label}</span>
          {item.shortcut ? (
            <span className="text-xs text-muted-foreground">{item.shortcut}</span>
          ) : null}
        </MenubarPrimitive.Item>
      )
    }
    menuNodes.push(
      <MenubarPrimitive.Menu key={`${m}-${group.label}`}>
        <MenubarPrimitive.Trigger className="flex items-center rounded-sm px-2.5 py-1 text-sm font-medium outline-hidden select-none hover:bg-accent data-[state=open]:bg-accent">
          {group.label}
        </MenubarPrimitive.Trigger>
        <MenubarPrimitive.Portal>
          <MenubarPrimitive.Content
            align="start"
            sideOffset={6}
            className="z-50 min-w-36 overflow-hidden rounded-lg border bg-popover p-1 text-popover-foreground shadow-md"
          >
            {entryNodes}
          </MenubarPrimitive.Content>
        </MenubarPrimitive.Portal>
      </MenubarPrimitive.Menu>
    )
  }
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  return (
    <MenubarPrimitive.Root
      data-slot="menubar"
      className={`flex h-9 items-center gap-1 rounded-md border bg-background p-1 ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testAttr}
    >
      {menuNodes}
      {props.children}
    </MenubarPrimitive.Root>
  )
}
