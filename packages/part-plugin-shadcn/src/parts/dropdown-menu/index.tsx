/**
 * Shared shadcn DropdownMenu root part (`shadcn:dropdown-menu`): holds the open state of a Radix
 * DropdownMenu. Metadata composes the `shadcn:dropdown-menu-*` trigger, content and items inside
 * it.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { DropdownMenu } from '../../ui/dropdown-menu.tsx'

/** Props accepted by `ShadcnDropdownMenu`. */
type IShadcnDropdownMenuProps = {
  readonly open?: boolean
  readonly defaultOpen?: boolean
  readonly children?: ReactNode
  readonly onOpenChange?: (open: boolean) => void
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix DropdownMenu', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnDropdownMenu',
  container: true,
  props: { open: 'boolean', defaultOpen: 'boolean' },
  events: ['openChange'],
  eventPayloads: { openChange: { type: 'boolean' } },
  editor: {
    category: 'menu',
    title: { zh: '下拉菜单', en: 'Dropdown Menu' },
    label: 'Dropdown Menu',
    description: {
      zh: '下拉菜单根节点；触发器、内容与菜单项由 shadcn:dropdown-menu-* 组合',
      en: 'Dropdown menu root; compose trigger, content and items from shadcn:dropdown-menu-* parts.'
    },
    examples: [{ defaultOpen: false }, { open: true }],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Radix DropdownMenu root around the trigger and content parts metadata composes. */
export function ShadcnDropdownMenu(props: IShadcnDropdownMenuProps) {
  return (
    <DropdownMenu
      open={props.open}
      defaultOpen={props.defaultOpen}
      onOpenChange={(next) => props.onOpenChange?.(next)}
    >
      {props.children}
    </DropdownMenu>
  )
}
