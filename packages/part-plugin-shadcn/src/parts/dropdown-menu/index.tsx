/** Shared shadcn DropdownMenu part (`shadcn:dropdown-menu`) backed by Radix DropdownMenu. */
import type { ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { Button } from '../../ui/button.tsx'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger
} from '../../ui/dropdown-menu.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import { TriggerSlot } from '../../ui/trigger-slot.tsx'
import {
  normalizeNamedOptions,
  testIdAttr,
  type IRawOption,
  type IShadcnPartInput
} from '../../helpers.ts'

/** Props accepted by `ShadcnDropdownMenu`. */
type IShadcnDropdownMenuProps = {
  readonly triggerLabel?: string
  /** Node of the `trigger` slot, rendered as the trigger instead of the `triggerLabel` button. */
  readonly trigger?: ReactNode
  readonly triggerVariant?: 'default' | 'outline' | 'secondary' | 'ghost' | 'destructive'
  readonly triggerSize?: 'default' | 'sm' | 'lg' | 'icon'
  readonly items?: readonly IRawOption[]
  readonly align?: 'start' | 'center' | 'end'
  readonly testId?: string
  readonly children?: ReactNode
  readonly onSelect?: (value: string) => void
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix DropdownMenu', kind: 'third-party' },
  library: 'shadcn',
  slots: ['trigger'],
  component: 'ShadcnDropdownMenu',
  container: true,
  props: {
    triggerLabel: 'string',
    triggerVariant: {
      type: 'string',
      options: ['default', 'outline', 'secondary', 'ghost', 'destructive']
    },
    triggerSize: { type: 'string', options: ['default', 'sm', 'lg', 'icon'] },
    items: 'array',
    align: { type: 'string', options: ['start', 'center', 'end'] },
    testId: 'string'
  },
  events: ['select'],
  eventPayloads: { select: { type: 'string' } },
  editor: {
    category: 'menu',
    title: { zh: '下拉菜单', en: 'Dropdown Menu' },
    label: 'Dropdown Menu',
    description: {
      zh: '点击按钮展开的下拉操作菜单',
      en: 'Action menu triggered by a button and backed by Radix DropdownMenu.'
    },
    examples: [
      {
        triggerLabel: { zh: '更多操作', en: 'Actions' },
        items: [
          { zh: '导出 CSV', en: 'Export CSV' },
          { zh: '导出 JSON', en: 'Export JSON' },
          { zh: '删除', en: 'Delete' }
        ]
      },
      {
        triggerVariant: 'default',
        triggerSize: 'default',
        align: 'start',
        testId: 'shadcn-dropdown-menu'
      }
    ],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn DropdownMenu emitting chosen item values on `select`. */
export function ShadcnDropdownMenu(props: IShadcnDropdownMenuProps) {
  /** Normalized menu item definitions. */
  const items = normalizeNamedOptions(props.items)
  /** Rendered menu item elements built in a flat 1-level loop. */
  const itemNodes: ReactNode[] = []
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]
    if (item.separator) {
      itemNodes.push(<DropdownMenuSeparator key={`sep-${i}`} />)
      continue
    }
    itemNodes.push(
      <DropdownMenuItem
        key={`${i}-${item.value}`}
        disabled={item.disabled}
        variant={item.destructive ? 'destructive' : 'default'}
        onSelect={() => props.onSelect?.(item.value)}
      >
        <span>{item.label}</span>
        {item.shortcut ? <DropdownMenuShortcut>{item.shortcut}</DropdownMenuShortcut> : null}
      </DropdownMenuItem>
    )
  }
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {props.trigger !== undefined ? (
          <TriggerSlot
            className={props.className}
            style={props.style}
            {...(props.attrs as object)}
            {...testAttr}
          >
            {props.trigger}
          </TriggerSlot>
        ) : (
          <Button
            variant={props.triggerVariant ?? 'outline'}
            size={props.triggerSize ?? 'default'}
            className={props.className}
            style={props.style}
            {...(props.attrs as object)}
            {...testAttr}
          >
            <span>{props.triggerLabel ?? 'Menu'}</span>
            <ChevronDown className="ml-1 size-3.5 opacity-70" />
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align={props.align ?? 'start'}>
        {itemNodes}
        {props.children}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
