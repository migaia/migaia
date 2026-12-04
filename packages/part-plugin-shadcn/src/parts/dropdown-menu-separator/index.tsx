/** Shadcn dropdown separator part (`shadcn:dropdown-menu-separator`): a rule between item groups. */
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { DropdownMenuSeparator } from '../../ui/dropdown-menu.tsx'

/** Props accepted by `ShadcnDropdownMenuSeparator`. */
type IShadcnDropdownMenuSeparatorProps = { readonly testId?: string } & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix DropdownMenu separator', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnDropdownMenuSeparator',
  marker: 'attrs',
  props: { className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: {
      parents: [
        { part: 'shadcn:dropdown-menu', props: { open: true } },
        { part: 'shadcn:dropdown-menu-content' }
      ]
    },
    category: 'menu',
    title: { zh: '下拉菜单分隔线', en: 'Dropdown menu separator' },
    label: 'Dropdown menu separator',
    description: { zh: '菜单项分组之间的分隔线', en: 'Rule between groups of menu items.' },
    examples: [{ className: 'my-1', testId: 'shadcn-dropdown-menu-separator' }]
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Radix menu separator. */
export function ShadcnDropdownMenuSeparator(props: IShadcnDropdownMenuSeparatorProps) {
  return (
    <DropdownMenuSeparator
      className={props.className}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    />
  )
}
