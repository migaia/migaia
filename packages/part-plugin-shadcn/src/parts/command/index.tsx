/**
 * Shadcn command part (`shadcn:command`): a searchable list of commands. Metadata composes a
 * `shadcn:command-input` and a `shadcn:command-list` of `shadcn:command-item` and
 * `shadcn:command-empty` children. Items filter by `query`; typing reports the new query on
 * `searchChange`, which metadata writes back to the store `query` is bound to. A picked item
 * reports its value on `select`.
 */
import { useMemo, type ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { CommandScope, type ICommandScope } from '../../command-scope.ts'

/** Props accepted by `ShadcnCommand`. */
type IShadcnCommandProps = {
  readonly query?: string
  readonly selectedValues?: readonly string[]
  readonly testId?: string
  readonly children?: ReactNode
  readonly onSelect?: (value: string) => void
  readonly onSearchChange?: (query: string) => void
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnCommand',
  container: true,
  props: { query: 'string', selectedValues: 'array', className: 'string', testId: 'string' },
  events: ['select', 'searchChange'],
  eventPayloads: { select: { type: 'string' }, searchChange: { type: 'string' } },
  editor: {
    category: 'menu',
    title: { zh: '命令面板', en: 'Command' },
    label: 'Command',
    description: {
      zh: '可搜索的命令列表，输入时上报查询词，选中时上报取值',
      en: 'Searchable command list reporting the query on searchChange and a pick on select.'
    },
    examples: [
      { query: 'sa', selectedValues: ['save'], className: 'max-w-sm', testId: 'shadcn-command' }
    ]
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Panel sharing the query and selection with its composed children. */
export function ShadcnCommand(props: IShadcnCommandProps) {
  /** Scope for children; rebuilt when the query, selection or listeners change. */
  const scope = useMemo<ICommandScope>(
    () => ({
      query: props.query ?? '',
      selected: new Set(props.selectedValues ?? []),
      search: (next) => props.onSearchChange?.(next),
      select: (value) => props.onSelect?.(value)
    }),
    [props.query, props.selectedValues, props.onSearchChange, props.onSelect]
  )
  return (
    <CommandScope.Provider value={scope}>
      <div
        data-slot="command"
        className={`flex w-full flex-col overflow-hidden rounded-lg border bg-popover text-popover-foreground ${props.className ?? ''}`}
        style={props.style}
        {...(props.attrs as object)}
        {...testIdAttr(props.testId)}
      >
        {props.children}
      </div>
    </CommandScope.Provider>
  )
}
