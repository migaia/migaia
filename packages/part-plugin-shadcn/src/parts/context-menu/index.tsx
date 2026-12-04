/** Shared shadcn ContextMenu part (`shadcn:context-menu`) backed by Radix ContextMenu. */
import type { ReactNode } from 'react'
import * as ContextMenuPrimitive from '@radix-ui/react-context-menu'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  normalizeNamedOptions,
  testIdAttr,
  type IRawOption,
  type IShadcnPartInput
} from '../../helpers.ts'

/** Props accepted by `ShadcnContextMenu`. */
type IShadcnContextMenuProps = {
  readonly items?: readonly IRawOption[]
  readonly triggerLabel?: string
  /** Node of the `trigger` slot, rendered as the trigger instead of the `triggerLabel` button. */
  readonly trigger?: ReactNode
  readonly testId?: string
  readonly children?: ReactNode
  readonly onSelect?: (value: string) => void
  /** Called with the new open state when the menu opens or closes. */
  readonly onOpenChange?: (open: boolean) => void
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix ContextMenu', kind: 'third-party' },
  library: 'shadcn',
  slots: ['trigger'],
  component: 'ShadcnContextMenu',
  container: true,
  props: {
    items: 'array',
    triggerLabel: 'string',
    testId: 'string'
  },
  events: ['select', 'openChange'],
  eventPayloads: { select: { type: 'string' }, openChange: { type: 'boolean' } },
  editor: {
    category: 'menu',
    title: { zh: '右键菜单', en: 'Context Menu' },
    label: 'Context Menu',
    description: {
      zh: '右键触发的上下文操作菜单',
      en: 'Right-click context menu backed by Radix ContextMenu.'
    },
    examples: [
      {
        testId: 'shadcn-context-menu',
        triggerLabel: { zh: '在此处右键点击', en: 'Right click here' },
        items: [
          { zh: '重命名', en: 'Rename' },
          { zh: '复制', en: 'Duplicate' },
          { zh: '删除', en: 'Delete' }
        ]
      }
    ],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn Radix ContextMenu emitting item values on `select`. */
export function ShadcnContextMenu(props: IShadcnContextMenuProps) {
  /** Normalized menu entries. */
  const items = normalizeNamedOptions(props.items)
  /** Rendered menu item elements constructed in a 1-level loop. */
  const itemNodes: ReactNode[] = []
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]
    if (item.separator) {
      itemNodes.push(
        <ContextMenuPrimitive.Separator key={`sep-${i}`} className="-mx-1 my-1 h-px bg-border" />
      )
      continue
    }
    itemNodes.push(
      <ContextMenuPrimitive.Item
        key={`${i}-${item.value}`}
        disabled={item.disabled}
        onSelect={() => props.onSelect?.(item.value)}
        className={`relative flex cursor-default items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-disabled:opacity-50 ${
          item.destructive ? 'text-destructive focus:text-destructive' : ''
        }`}
      >
        <span>{item.label}</span>
        {item.shortcut ? (
          <span className="text-xs text-muted-foreground">{item.shortcut}</span>
        ) : null}
      </ContextMenuPrimitive.Item>
    )
  }
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  return (
    <ContextMenuPrimitive.Root onOpenChange={(open) => props.onOpenChange?.(open)}>
      <ContextMenuPrimitive.Trigger asChild>
        <div
          data-slot="context-menu-trigger"
          className={props.className}
          style={props.style}
          {...(props.attrs as object)}
          {...testAttr}
        >
          {props.trigger ?? props.children ?? (
            <span className="text-sm text-muted-foreground">
              {props.triggerLabel ?? 'Right-click'}
            </span>
          )}
        </div>
      </ContextMenuPrimitive.Trigger>
      <ContextMenuPrimitive.Portal>
        <ContextMenuPrimitive.Content
          data-slot="context-menu-content"
          className="z-50 min-w-36 overflow-hidden rounded-lg border bg-popover p-1 text-popover-foreground shadow-md"
        >
          {itemNodes}
        </ContextMenuPrimitive.Content>
      </ContextMenuPrimitive.Portal>
    </ContextMenuPrimitive.Root>
  )
}
