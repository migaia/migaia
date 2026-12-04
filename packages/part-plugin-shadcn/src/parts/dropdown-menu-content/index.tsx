/** Shadcn dropdown content part (`shadcn:dropdown-menu-content`): the floating menu panel. */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { DropdownMenuContent } from '../../ui/dropdown-menu.tsx'

/** Props accepted by `ShadcnDropdownMenuContent`. */
type IShadcnDropdownMenuContentProps = {
  readonly align?: 'start' | 'center' | 'end'
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix DropdownMenu content', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnDropdownMenuContent',
  marker: 'attrs',
  container: true,
  props: {
    align: { type: 'string', options: ['start', 'center', 'end'] },
    className: 'string',
    testId: 'string'
  },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:dropdown-menu', props: { open: true } }] },
    category: 'menu',
    title: { zh: '下拉菜单内容', en: 'Dropdown menu content' },
    label: 'Dropdown menu content',
    description: { zh: '承载菜单项的浮动面板', en: 'Floating panel that holds the menu items.' },
    examples: [{ align: 'end', className: 'w-48', testId: 'shadcn-dropdown-menu-content' }],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Floating Radix menu panel around the item parts metadata composes. */
export function ShadcnDropdownMenuContent(props: IShadcnDropdownMenuContentProps) {
  return (
    <DropdownMenuContent
      align={props.align ?? 'start'}
      className={props.className}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.children}
    </DropdownMenuContent>
  )
}
