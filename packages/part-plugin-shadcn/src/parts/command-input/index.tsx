/**
 * Shadcn command search part (`shadcn:command-input`): the search box of the enclosing
 * `shadcn:command`. Typing updates the command's query.
 */
import { useContext } from 'react'
import { Search } from 'lucide-react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { CommandScope } from '../../command-scope.ts'

/** Props accepted by `ShadcnCommandInput`. */
type IShadcnCommandInputProps = {
  readonly placeholder?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnCommandInput',
  props: { placeholder: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:command' }] },
    category: 'menu',
    title: { zh: '命令搜索框', en: 'Command search' },
    label: 'Command search',
    description: {
      zh: '命令面板顶部的搜索框，输入内容会筛选命令',
      en: 'Search box of a command; typing filters its items.'
    },
    examples: [
      {
        placeholder: { zh: '输入命令…', en: 'Type a command...' },
        className: 'h-10',
        testId: 'shadcn-command-input'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Search icon and text box bound to the command's query. */
export function ShadcnCommandInput(props: IShadcnCommandInputProps) {
  /** Enclosing command. */
  const scope = useContext(CommandScope)
  return (
    <div
      data-slot="command-input"
      className={`flex items-center gap-2 border-b px-2.5 py-1.5 ${props.className ?? ''}`}
      style={props.style}
    >
      <Search aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      <input
        type="text"
        value={scope.query}
        placeholder={props.placeholder}
        className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        {...(props.attrs as object)}
        {...testIdAttr(props.testId)}
        onChange={(event) => scope.search(event.target.value)}
      />
    </div>
  )
}
