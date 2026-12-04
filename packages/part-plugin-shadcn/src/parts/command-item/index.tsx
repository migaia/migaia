/**
 * Shadcn command entry part (`shadcn:command-item`): one command of the enclosing `shadcn:command`.
 * It is left out while the command's query matches neither its text nor its value, is checked while
 * its value is selected, and reports its value when picked.
 */
import { useContext } from 'react'
import { Check } from 'lucide-react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { CommandScope, matchesCommandQuery } from '../../command-scope.ts'

/** Props accepted by `ShadcnCommandItem`. */
type IShadcnCommandItemProps = {
  readonly value?: string
  readonly text?: string
  readonly shortcut?: string
  readonly disabled?: boolean
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnCommandItem',
  props: {
    value: 'string',
    text: 'string',
    shortcut: 'string',
    disabled: 'boolean',
    className: 'string',
    testId: 'string'
  },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:command' }] },
    category: 'menu',
    title: { zh: '命令项', en: 'Command item' },
    label: 'Command item',
    description: {
      zh: '命令列表中的一项，不匹配搜索词时隐藏，点击时上报取值',
      en: 'One command; hidden while the query does not match it, reports its value when picked.'
    },
    examples: [
      {
        value: 'save',
        text: { zh: '保存', en: 'Save' },
        shortcut: '⌘S',
        disabled: false,
        className: 'font-medium',
        testId: 'shadcn-command-item'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Option row with a check mark, `text` and `shortcut`; nothing while filtered out. */
export function ShadcnCommandItem(props: IShadcnCommandItemProps) {
  /** Enclosing command. */
  const scope = useContext(CommandScope)
  /** Value this item reports. */
  const value = props.value ?? ''
  if (!matchesCommandQuery(scope.query, props.text ?? '', value)) return null
  return (
    <button
      type="button"
      role="option"
      data-slot="command-item"
      aria-selected={scope.selected.has(value)}
      disabled={props.disabled}
      className={`group flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent hover:text-accent-foreground disabled:opacity-50 ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
      onClick={() => scope.select(value)}
    >
      <Check aria-hidden className="size-3.5 shrink-0 opacity-0 group-aria-selected:opacity-100" />
      <span className="flex-1 truncate">{props.text}</span>
      <span className="text-xs text-muted-foreground">{props.shortcut}</span>
    </button>
  )
}
