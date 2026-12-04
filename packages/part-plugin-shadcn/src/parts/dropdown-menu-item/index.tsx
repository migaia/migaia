/**
 * Shadcn dropdown item part (`shadcn:dropdown-menu-item`): one menu entry that reports its `value`
 * through `select`. Metadata may compose a `shadcn:dropdown-menu-shortcut` or icon inside it.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { DropdownMenuItem } from '../../ui/dropdown-menu.tsx'

/** Props accepted by `ShadcnDropdownMenuItem`. */
type IShadcnDropdownMenuItemProps = {
  readonly text?: string
  readonly value?: string
  readonly disabled?: boolean
  readonly variant?: 'default' | 'destructive'
  readonly testId?: string
  readonly children?: ReactNode
  readonly onSelect?: (value: string) => void
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix DropdownMenu item', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnDropdownMenuItem',
  marker: 'attrs',
  container: true,
  props: {
    text: 'string',
    value: 'string',
    disabled: 'boolean',
    variant: { type: 'string', options: ['default', 'destructive'] },
    className: 'string',
    testId: 'string'
  },
  events: ['select'],
  eventPayloads: { select: { type: 'string' } },
  editor: {
    preview: {
      parents: [
        { part: 'shadcn:dropdown-menu', props: { open: true } },
        { part: 'shadcn:dropdown-menu-content' }
      ]
    },
    category: 'menu',
    title: { zh: '下拉菜单项', en: 'Dropdown menu item' },
    label: 'Dropdown menu item',
    description: {
      zh: '一个菜单项，选中时上报 value',
      en: 'One menu entry that reports its value when selected.'
    },
    examples: [
      { text: { zh: '导出 CSV', en: 'Export CSV' }, value: 'csv' },
      {
        text: { zh: '删除', en: 'Delete' },
        value: 'delete',
        variant: 'destructive',
        disabled: true,
        className: 'gap-2',
        testId: 'shadcn-dropdown-menu-item'
      }
    ],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Radix menu item that reports `value` (or an empty string) on select. */
export function ShadcnDropdownMenuItem(props: IShadcnDropdownMenuItemProps) {
  return (
    <DropdownMenuItem
      disabled={props.disabled}
      variant={props.variant ?? 'default'}
      onSelect={() => props.onSelect?.(props.value ?? '')}
      className={props.className}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      <span>{props.text}</span>
      {props.children}
    </DropdownMenuItem>
  )
}
