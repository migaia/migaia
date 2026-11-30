/**
 * Grouped palette container (`studio:palette-group`): renders categorized palette tiers with
 * optional search (`⌘P`), Recent & Favourites filters, and hover preview cards.
 */
import { useState, type ReactNode } from 'react'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { Input } from '@migaia/part-plugin-shadcn/ui/input'
import { definePart, type IRootProps } from '@migaia/part-host'
import { StudioTip } from '../../studio-helpers/studio-tooltip.tsx'
import type { IPaletteItem } from '../../studio-helpers/types.ts'
import type { IPaletteGroup } from '../../studio-helpers/types-ext.ts'
import { StudioPaletteItem } from '../palette-item/index.tsx'

/** LocalStorage key for user-pinned favourite part ids. */
const FAVS_KEY = 'tianshu:palette-favourites'
/** LocalStorage key for recently dragged part ids. */
const RECENT_KEY = 'tianshu:palette-recent'

/** Reads a persisted string array from `localStorage`, returning `[]` on SSR/error. */
function readStoredIds(key: string): string[] {
  try {
    if (typeof localStorage === 'undefined') return []
    const raw = localStorage.getItem(key)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}

/** Persists a string array to `localStorage` best-effort. */
function writeStoredIds(key: string, ids: readonly string[]): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, JSON.stringify(ids))
  } catch {
    // Ignore storage quota errors.
  }
}

/** Props accepted by `StudioPaletteGroup`. */
type IPaletteGroupProps = {
  readonly groups?: readonly IPaletteGroup[]
  readonly scopeTitle?: string
  readonly defaultOpen?: boolean
  readonly emptyLabel?: string
  readonly testId?: string
  readonly searchable?: boolean
  readonly searchPlaceholder?: string
  readonly locale?: 'en' | 'zh'
  readonly onDragStart?: (id: string) => void
  readonly onDragEnd?: () => void
} & IRootProps

/** Renders one categorized palette subsection without nested callbacks. */
function renderSourceGroup(
  group: IPaletteGroup,
  items: readonly IPaletteItem[],
  favSet: ReadonlySet<string>,
  locale: 'en' | 'zh',
  onToggleFavourite: (id: string) => void,
  onDragStart: (id: string) => void,
  onDragEnd?: () => void
): ReactNode {
  if (items.length === 0) return null
  return (
    <div key={group.key} data-palette-source={group.source} className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
        <span className="truncate">{group.title}</span>
        <span className="font-mono text-[9px]">{items.length}</span>
      </div>
      <div className="flex flex-col gap-1">
        {items.map((item) => (
          <StudioPaletteItem
            key={item.id}
            id={item.id}
            isCell={item.isCell}
            badge={item.badge}
            materialUrl={item.materialUrl}
            label={item.label}
            category={item.category}
            description={item.description}
            propNames={item.propNames}
            isContainer={item.isContainer}
            example={item.example}
            locale={locale}
            isFavourite={favSet.has(item.id)}
            onToggleFavourite={onToggleFavourite}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
          />
        ))}
      </div>
    </div>
  )
}

export default definePart({
  examples: [{ groups: [], emptyLabel: 'No components', searchable: true }],
  library: 'studio',
  component: 'StudioPaletteGroup',
  props: {
    groups: 'array',
    scopeTitle: 'string',
    defaultOpen: 'boolean',
    emptyLabel: 'string',
    testId: 'string',
    searchable: 'boolean',
    searchPlaceholder: 'string',
    locale: 'string'
  },
  events: ['dragStart', 'dragEnd'],
  eventPayloads: { dragStart: 'studio-action', dragEnd: 'studio-action' }
})

/** Renders one categorized tier of palette groups with optional search, recent & favourites. */
export function StudioPaletteGroup(props: IPaletteGroupProps) {
  const [open, setOpen] = useState(props.defaultOpen !== false)
  const [query, setQuery] = useState('')
  const [filterMode, setFilterMode] = useState<'all' | 'recent' | 'favs'>('all')
  const [favs, setFavs] = useState<string[]>(() => readStoredIds(FAVS_KEY))
  const [recent, setRecent] = useState<string[]>(() => readStoredIds(RECENT_KEY))

  const groups = props.groups ?? []
  const locale: 'en' | 'zh' = props.locale === 'zh' ? 'zh' : 'en'
  const isZh = locale === 'zh'
  const testAttr = props.testId ? { 'data-testid': props.testId } : undefined
  const favSet = new Set(favs)
  const recentSet = new Set(recent)
  const needle = query.trim().toLowerCase()
  const totalCount = groups.reduce((acc, g) => acc + g.items.length, 0)

  const handleToggleFav = (id: string) => {
    const next = favSet.has(id) ? favs.filter((f) => f !== id) : [id, ...favs].slice(0, 24)
    setFavs(next)
    writeStoredIds(FAVS_KEY, next)
  }

  const handleDragStart = (id: string) => {
    const next = [id, ...recent.filter((r) => r !== id)].slice(0, 12)
    setRecent(next)
    writeStoredIds(RECENT_KEY, next)
    props.onDragStart?.(id)
  }

  const filteredGroups = groups.map((group) => ({
    group,
    items: group.items.filter((item) => {
      if (filterMode === 'favs' && !favSet.has(item.id)) return false
      if (filterMode === 'recent' && !recentSet.has(item.id)) return false
      if (needle === '') return true
      return (
        item.id.toLowerCase().includes(needle) ||
        (item.label ?? '').toLowerCase().includes(needle) ||
        (item.category ?? '').toLowerCase().includes(needle) ||
        (item.description ?? '').toLowerCase().includes(needle)
      )
    })
  }))

  const hasVisible = filteredGroups.some((entry) => entry.items.length > 0)

  return (
    <div
      {...(props.attrs as object)}
      {...testAttr}
      style={props.style}
      className="flex flex-col gap-1.5 rounded-md border border-border/60 bg-card/40 p-2"
    >
      {props.scopeTitle ? (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="flex h-6 w-full items-center justify-between gap-2 px-1 text-left text-[11px] font-semibold text-foreground hover:text-primary"
        >
          <span className="flex items-center gap-1.5 truncate">
            <span aria-hidden="true" className="text-[9px] text-muted-foreground">
              {open ? '▾' : '▸'}
            </span>
            <span className="truncate">{props.scopeTitle}</span>
          </span>
          <span className="shrink-0 font-mono text-[10px] font-normal text-muted-foreground">
            {totalCount}
          </span>
        </Button>
      ) : null}
      {open ? (
        <div className="flex flex-col gap-2">
          {props.searchable ? (
            <div className="flex flex-col gap-1.5">
              <Input
                data-testid="palette-search-input"
                aria-label={props.searchPlaceholder ?? 'Search parts'}
                placeholder={props.searchPlaceholder ?? 'Search parts… (⌘P)'}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="h-7 text-xs"
              />
              <div className="flex items-center gap-1">
                <StudioTip
                  name={isZh ? '全部组件' : 'All parts'}
                  description={isZh ? '显示此分组中的全部组件' : 'Show every part in this tier'}
                >
                  <Button
                    type="button"
                    size="sm"
                    variant={filterMode === 'all' ? 'secondary' : 'ghost'}
                    className="h-6 px-2 text-[10px]"
                    onClick={() => setFilterMode('all')}
                  >
                    {isZh ? '全部' : 'All'}
                  </Button>
                </StudioTip>
                <StudioTip
                  name={isZh ? '最近使用' : 'Recent'}
                  description={isZh ? '显示最近拖入画布的组件' : 'Show recently dragged parts'}
                >
                  <Button
                    type="button"
                    size="sm"
                    variant={filterMode === 'recent' ? 'secondary' : 'ghost'}
                    className="h-6 px-2 text-[10px]"
                    onClick={() => setFilterMode('recent')}
                  >
                    {isZh ? `最近 (${recent.length})` : `Recent (${recent.length})`}
                  </Button>
                </StudioTip>
                <StudioTip
                  name={isZh ? '收藏夹' : 'Favourites'}
                  description={isZh ? '显示已收藏的常用组件' : 'Show starred favourite parts'}
                >
                  <Button
                    type="button"
                    size="sm"
                    variant={filterMode === 'favs' ? 'secondary' : 'ghost'}
                    className="h-6 px-2 text-[10px]"
                    onClick={() => setFilterMode('favs')}
                  >
                    ★ ({favs.length})
                  </Button>
                </StudioTip>
              </div>
            </div>
          ) : null}
          {!hasVisible ? (
            <div className="px-1 py-0.5 text-[11px] text-muted-foreground">
              {props.emptyLabel ?? (isZh ? '无' : 'None')}
            </div>
          ) : (
            filteredGroups.map(({ group, items }) =>
              renderSourceGroup(
                group,
                items,
                favSet,
                locale,
                handleToggleFav,
                handleDragStart,
                props.onDragEnd
              )
            )
          )}
        </div>
      ) : null}
    </div>
  )
}
