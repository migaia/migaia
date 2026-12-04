/**
 * Shadcn dropdown menu trigger part (`shadcn:dropdown-menu-trigger`): makes the node metadata
 * composes inside it open the dropdown menu.
 */
import type { ReactNode } from 'react'
import { DropdownMenuTrigger } from '../../ui/dropdown-menu.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { TriggerSlot } from '../../ui/trigger-slot.tsx'

/** Props accepted by `ShadcnDropdownMenuTrigger`. */
type IShadcnDropdownMenuTriggerProps = {
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix DropdownMenu trigger', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnDropdownMenuTrigger',
  marker: 'attrs',
  container: true,
  props: { className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:dropdown-menu' }] },
    category: 'menu',
    title: { zh: '下拉菜单触发器', en: 'Dropdown menu trigger' },
    label: 'Dropdown menu trigger',
    description: { zh: '点击或悬停时打开下拉菜单的节点', en: 'Node that opens the dropdown menu.' },
    examples: [{ className: 'inline-flex', testId: 'shadcn-dropdown-menu-trigger' }],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Makes the node metadata composes inside it open the dropdown menu. */
export function ShadcnDropdownMenuTrigger(props: IShadcnDropdownMenuTriggerProps) {
  return (
    <DropdownMenuTrigger asChild>
      <TriggerSlot
        className={props.className}
        style={props.style}
        {...(props.attrs as object)}
        {...testIdAttr(props.testId)}
      >
        {props.children}
      </TriggerSlot>
    </DropdownMenuTrigger>
  )
}
