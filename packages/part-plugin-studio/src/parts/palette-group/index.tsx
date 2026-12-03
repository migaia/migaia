/**
 * Grouped palette container (`studio:palette-group`): renders search (`⌘P`) and Recent/Favourites
 * filter tabs at the top, followed by one or more collapsible scope tiers with localized category
 * subsections and hover preview cards.
 */
import { useState, type ReactNode } from 'react'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { Input } from '@migaia/part-plugin-shadcn/ui/input'
import { definePart, normalizeUiLocale, type IRootProps } from '@migaia/part-host'
import { studioMessages } from '../../studio-helpers/messages.ts'
import { StudioTip } from '../../studio-helpers/studio-tooltip.tsx'
import type { IPaletteItem } from '../../studio-helpers/types.ts'
import type { IPaletteGroup, IPaletteScopeTier } from '../../studio-helpers/types-ext.ts'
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

/** Filter mode applied across palette items. */
type IPaletteFilterMode = 'all' | 'recent' | 'favs'

/** Props accepted by `StudioPaletteGroup`. */
type IPaletteGroupProps = {
  readonly scopes?: readonly IPaletteScopeTier[]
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

/** Filters palette groups by active filter mode and search query in O(N). */
function filterPaletteGroups(
  groups: readonly IPaletteGroup[],
  filterMode: IPaletteFilterMode,
  needle: string,
  favSet: ReadonlySet<string>,
  recentSet: ReadonlySet<string>
): readonly { readonly group: IPaletteGroup; readonly items: readonly IPaletteItem[] }[] {
  const out: { readonly group: IPaletteGroup; readonly items: readonly IPaletteItem[] }[] = []
  for (const group of groups) {
    const matched: IPaletteItem[] = []
    for (const item of group.items) {
      if (filterMode === 'favs' && !favSet.has(item.id)) continue
      if (filterMode === 'recent' && !recentSet.has(item.id)) continue
      if (needle !== '') {
        const hit =
          item.id.toLowerCase().includes(needle) ||
          (item.label ?? '').toLowerCase().includes(needle) ||
          (item.category ?? '').toLowerCase().includes(needle) ||
          (item.description ?? '').toLowerCase().includes(needle)
        if (!hit) continue
      }
      matched.push(item)
    }
    out.push({ group, items: matched })
  }
  return out
}

/** Renders one categorized palette subsection without nested callbacks or duplicate scope titles. */
function renderSourceGroup(
  group: IPaletteGroup,
  items: readonly IPaletteItem[],
  scopeTitle: string | undefined,
  favSet: ReadonlySet<string>,
  locale: 'en' | 'zh',
  onToggleFavourite: (id: string) => void,
  onDragStart: (id: string) => void,
  onDragEnd?: () => void
): ReactNode {
  if (items.length === 0) return null
  /** Suppresses a redundant subgroup title when it matches the enclosing scope header. */
  const showHeader = group.title.length > 0 && group.title !== scopeTitle
  return (
    <div key={group.key} data-palette-source={group.source} className="flex flex-col gap-1">
      {showHeader ? (
        <div className="flex items-center justify-between text-[10px] font-semibold tracking-wide text-muted-foreground">
          <span className="truncate">{group.title}</span>
          <span className="font-mono text-[9px]">{items.length}</span>
        </div>
      ) : null}
      <div className="flex flex-col gap-1">
        {items.map((item) => (
          <StudioPaletteItem
            key={item.id}
            id={item.id}
            isCell={item.isCell}
            badge={item.badge}
            materialUrl={item.materialUrl}
            label={item.label}
            hasTitle={item.hasTitle}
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

/** Renders one collapsible scope section containing its category subgroups. */
function ScopeTierCard(props: {
  readonly tier: IPaletteScopeTier
  readonly filterMode: IPaletteFilterMode
  readonly needle: string
  readonly favSet: ReadonlySet<string>
  readonly recentSet: ReadonlySet<string>
  readonly locale: 'en' | 'zh'
  readonly noneLabel: string
  readonly onToggleFavourite: (id: string) => void
  readonly onDragStart: (id: string) => void
  readonly onDragEnd?: () => void
}): ReactNode {
  const [open, setOpen] = useState(props.tier.defaultOpen !== false)
  /** Filtered category groups belonging to this scope. */
  const filtered = filterPaletteGroups(
    props.tier.groups,
    props.filterMode,
    props.needle,
    props.favSet,
    props.recentSet
  )
  /** Total item count across all groups in this scope. */
  const totalCount = props.tier.groups.reduce((acc, g) => acc + g.items.length, 0)
  /** True when at least one item passes the active search and filter criteria. */
  const hasVisible = filtered.some((entry) => entry.items.length > 0)
  /** Optional `data-testid` attribute for this scope card. */
  const testAttr = props.tier.testId ? { 'data-testid': props.tier.testId } : undefined

  return (
    <div
      {...testAttr}
      className="flex flex-col gap-1.5 rounded-md border border-border/60 bg-card/40 p-2"
    >
      {props.tier.scopeTitle ? (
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
            <span className="truncate">{props.tier.scopeTitle}</span>
          </span>
          <span className="shrink-0 font-mono text-[10px] font-normal text-muted-foreground">
            {totalCount}
          </span>
        </Button>
      ) : null}
      {open ? (
        <div className="flex flex-col gap-2">
          {!hasVisible ? (
            <div className="px-1 py-0.5 text-[11px] text-muted-foreground">
              {props.tier.emptyLabel ?? props.noneLabel}
            </div>
          ) : (
            filtered.map(({ group, items }) =>
              renderSourceGroup(
                group,
                items,
                props.tier.scopeTitle,
                props.favSet,
                props.locale,
                props.onToggleFavourite,
                props.onDragStart,
                props.onDragEnd
              )
            )
          )}
        </div>
      ) : null}
    </div>
  )
}

export default definePart({
  examples: [{ groups: [], emptyLabel: { zh: '暂无组件', en: 'No components' }, searchable: true }],
  library: 'studio',
  component: 'StudioPaletteGroup',
  props: {
    scopes: 'array',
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

/** Renders top search/filter controls followed by one or more collapsible scope tiers. */
export function StudioPaletteGroup(props: IPaletteGroupProps) {
  const [query, setQuery] = useState('')
  const [filterMode, setFilterMode] = useState<IPaletteFilterMode>('all')
  const [favs, setFavs] = useState<string[]>(() => readStoredIds(FAVS_KEY))
  const [recent, setRecent] = useState<string[]>(() => readStoredIds(RECENT_KEY))

  /** Active studio locale tag. */
  const locale = normalizeUiLocale(props.locale)
  /** Active studio message catalog. */
  const msg = studioMessages[locale]
  /** Lookup set of starred part ids. */
  const favSet = new Set(favs)
  /** Lookup set of recently dragged part ids. */
  const recentSet = new Set(recent)
  /** Lowercased search needle. */
  const needle = query.trim().toLowerCase()

  /** Normalized list of scope tiers (multi-scope panel or single-scope fallback). */
  const tiers: readonly IPaletteScopeTier[] =
    props.scopes && props.scopes.length > 0
      ? props.scopes
      : [
          {
            key: props.testId ?? 'single-scope',
            testId: props.testId,
            scopeTitle: props.scopeTitle ?? '',
            emptyLabel: props.emptyLabel,
            defaultOpen: props.defaultOpen,
            groups: props.groups ?? []
          }
        ]

  /** Toggles favourite state for one part id and persists it. */
  const handleToggleFav = (id: string) => {
    const next = favSet.has(id) ? favs.filter((f) => f !== id) : [id, ...favs].slice(0, 24)
    setFavs(next)
    writeStoredIds(FAVS_KEY, next)
  }

  /** Records a recently dragged part id and forwards `onDragStart`. */
  const handleDragStart = (id: string) => {
    const next = [id, ...recent.filter((r) => r !== id)].slice(0, 12)
    setRecent(next)
    writeStoredIds(RECENT_KEY, next)
    props.onDragStart?.(id)
  }

  return (
    <div {...(props.attrs as object)} style={props.style} className="flex flex-col gap-2">
      {props.searchable ? (
        <div className="flex flex-col gap-1.5">
          <Input
            data-testid="palette-search-input"
            aria-label={props.searchPlaceholder ?? msg.paletteTitle}
            placeholder={props.searchPlaceholder ?? msg.paletteTitle}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="h-7 text-xs"
          />
          <div className="flex items-center gap-1">
            <StudioTip name={msg.paletteAllTitle} description={msg.paletteAllDesc}>
              <Button
                type="button"
                size="sm"
                variant={filterMode === 'all' ? 'secondary' : 'ghost'}
                className="h-6 px-2 text-[10px]"
                onClick={() => setFilterMode('all')}
              >
                {msg.paletteAll}
              </Button>
            </StudioTip>
            <StudioTip name={msg.paletteRecent} description={msg.paletteRecentDesc}>
              <Button
                type="button"
                size="sm"
                variant={filterMode === 'recent' ? 'secondary' : 'ghost'}
                className="h-6 px-2 text-[10px]"
                onClick={() => setFilterMode('recent')}
              >
                {`${msg.paletteRecent} (${recent.length})`}
              </Button>
            </StudioTip>
            <StudioTip name={msg.paletteFavsTitle} description={msg.paletteFavsDesc}>
              <Button
                type="button"
                size="sm"
                variant={filterMode === 'favs' ? 'secondary' : 'ghost'}
                className="h-6 px-2 text-[10px]"
                onClick={() => setFilterMode('favs')}
              >
                {`★ (${favs.length})`}
              </Button>
            </StudioTip>
          </div>
        </div>
      ) : null}
      {tiers.map((tier) => (
        <ScopeTierCard
          key={tier.key}
          tier={tier}
          filterMode={filterMode}
          needle={needle}
          favSet={favSet}
          recentSet={recentSet}
          locale={locale}
          noneLabel={msg.paletteNone}
          onToggleFavourite={handleToggleFav}
          onDragStart={handleDragStart}
          onDragEnd={props.onDragEnd}
        />
      ))}
    </div>
  )
}
