/** Shared shadcn Command palette part (`shadcn:command`) with search filtering and selectable items. */
import { useState, type ReactNode } from 'react'
import { Check, Search } from 'lucide-react'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  normalizeNamedOptions,
  readDelegatedAttr,
  testIdAttr,
  type INamedOption,
  type IRawOption,
  type IShadcnPartInput
} from '../../helpers.ts'

/** Props accepted by `ShadcnCommand`. */
type IShadcnCommandProps = {
  readonly items?: readonly IRawOption[]
  readonly query?: string
  readonly placeholder?: string
  readonly emptyText?: string
  readonly selectedValues?: readonly string[]
  readonly testId?: string
  readonly children?: ReactNode
  readonly onSelect?: (value: string) => void
  readonly onSearchChange?: (query: string) => void
} & IRootProps

/** Filters normalized command items case-insensitively in one O(n) pass. */
function filterCommandItems(
  items: readonly INamedOption[],
  query: string
): readonly INamedOption[] {
  /** Trimmed lowercase needle. */
  const needle = query.trim().toLowerCase()
  if (needle.length === 0) return items
  /** Matching command entries. */
  const matched: INamedOption[] = []
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]
    if (
      item.label.toLowerCase().includes(needle) ||
      item.value.toLowerCase().includes(needle) ||
      (item.group?.toLowerCase().includes(needle) ?? false)
    ) {
      matched.push(item)
    }
  }
  return matched
}

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnCommand',
  container: true,
  props: {
    items: 'array',
    query: 'string',
    placeholder: 'string',
    emptyText: 'string',
    selectedValues: 'array',
    testId: 'string'
  },
  events: ['select', 'searchChange'],
  eventPayloads: { select: { type: 'string' }, searchChange: { type: 'string' } },
  editor: {
    category: 'menu',
    title: { zh: '命令面板', en: 'Command' },
    label: 'Command',
    description: {
      zh: '支持快速检索与执行的命令面板',
      en: 'Searchable command list emitting select and searchChange events.'
    },
    examples: [
      {
        placeholder: { zh: '输入命令…', en: 'Type a command...' },
        emptyText: { zh: '未找到匹配项。', en: 'No results found.' },
        items: [
          { value: 'open', label: { zh: '打开', en: 'Open' } },
          { value: 'save', label: { zh: '保存', en: 'Save' } },
          { value: 'export', label: { zh: '导出', en: 'Export' } }
        ]
      },
      { query: 'query', selectedValues: [], testId: 'shadcn-command' }
    ],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn searchable command menu with delegated O(1) item selection. */
export function ShadcnCommand(props: IShadcnCommandProps) {
  /** Local query fallback when `props.query` is uncontrolled. */
  const [localQuery, setLocalQuery] = useState('')
  /** Active filter query string. */
  const activeQuery = props.query ?? localQuery
  /** Normalized items filtered by `activeQuery`. */
  const visible = filterCommandItems(normalizeNamedOptions(props.items), activeQuery)
  /** O(1) lookup set for checked/selected item values. */
  const selectedSet = new Set(props.selectedValues ?? [])
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  return (
    <div
      data-slot="command"
      className={`flex w-full flex-col overflow-hidden rounded-lg border bg-popover text-popover-foreground ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testAttr}
      onClick={(e) => {
        /** Delegated selected item value. */
        const val = readDelegatedAttr(e.target, 'cmd-value')
        if (val !== undefined) props.onSelect?.(val)
      }}
    >
      <div className="flex items-center gap-2 border-b px-2.5 py-1.5">
        <Search className="size-3.5 shrink-0 text-muted-foreground" />
        <input
          type="text"
          value={activeQuery}
          placeholder={props.placeholder ?? 'Search...'}
          onChange={(e) => {
            setLocalQuery(e.target.value)
            props.onSearchChange?.(e.target.value)
          }}
          className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
      </div>
      <div role="listbox" className="max-h-60 overflow-y-auto p-1">
        {visible.length === 0 ? (
          <div className="py-4 text-center text-xs text-muted-foreground">
            {props.emptyText ?? 'No results found.'}
          </div>
        ) : (
          visible.map((item) => (
            <button
              key={item.value}
              type="button"
              role="option"
              aria-selected={selectedSet.has(item.value)}
              disabled={item.disabled}
              data-cmd-value={item.value}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent hover:text-accent-foreground disabled:opacity-50"
            >
              {selectedSet.has(item.value) ? <Check className="size-3.5 shrink-0" /> : null}
              <span className="flex-1 truncate">{item.label}</span>
              {item.shortcut ? (
                <span className="text-xs text-muted-foreground">{item.shortcut}</span>
              ) : null}
            </button>
          ))
        )}
        {props.children}
      </div>
    </div>
  )
}
