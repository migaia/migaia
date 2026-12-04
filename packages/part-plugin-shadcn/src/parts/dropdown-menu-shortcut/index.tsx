/** Shadcn menu shortcut part (`shadcn:dropdown-menu-shortcut`): the menu shortcut text. */
import { DropdownMenuShortcut } from '../../ui/dropdown-menu.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnDropdownMenuShortcut`. */
type IShadcnDropdownMenuShortcutProps = {
  readonly text?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix DropdownMenu content', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnDropdownMenuShortcut',
  marker: 'attrs',
  props: { text: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    category: 'menu',
    title: { zh: '菜单快捷键', en: 'Menu shortcut' },
    label: 'Menu shortcut',
    description: { zh: '菜单快捷键文字', en: 'Menu shortcut text.' },
    examples: [{ text: '⌘K', className: 'max-w-xs', testId: 'shadcn-dropdown-menu-shortcut' }]
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** The menu shortcut text. */
export function ShadcnDropdownMenuShortcut(props: IShadcnDropdownMenuShortcutProps) {
  return (
    <DropdownMenuShortcut
      className={props.className}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.text}
    </DropdownMenuShortcut>
  )
}
