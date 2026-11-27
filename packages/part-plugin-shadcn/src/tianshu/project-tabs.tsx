import type { MouseEvent, ReactElement } from 'react'
import { cn } from '../lib/utils.ts'

/** Prevents full-page reload on plain primary-button tab clicks and invokes SPA selection handlers. */
function handleTabAnchorClick(
  e: MouseEvent<HTMLAnchorElement>,
  item: ITianshuProjectTabItem,
  onSelect?: (id: string) => void
): void {
  if (item.onSelect === undefined && onSelect === undefined) return
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
  e.preventDefault()
  item.onSelect?.()
  onSelect?.(item.id)
}

/** One tab entry in `TianshuProjectTabs`. */
export type ITianshuProjectTabItem = {
  readonly id: string
  readonly label: string
  readonly href?: string
  readonly active?: boolean
  readonly onSelect?: () => void
}

/** Props for `TianshuProjectTabs`. */
export type ITianshuProjectTabsProps = {
  readonly items: readonly ITianshuProjectTabItem[]
  readonly activeId?: string
  readonly ariaLabel?: string
  readonly onSelect?: (id: string) => void
  readonly className?: string
}

/** Normative horizontal project tab bar with 2px accent underline on the active tab. */
export function TianshuProjectTabs(props: ITianshuProjectTabsProps): ReactElement {
  return (
    <nav className={cn('ts-tabs', props.className)} role="tablist" aria-label={props.ariaLabel}>
      {props.items.map((item) => {
        /** Whether this tab is currently active. */
        const active = item.active === true || item.id === props.activeId
        return item.href !== undefined ? (
          <a
            key={item.id}
            href={item.href}
            role="tab"
            aria-selected={active}
            className={cn('ts-tab', active ? 'ts-tab-on' : undefined)}
            onClick={(e) => handleTabAnchorClick(e, item, props.onSelect)}
          >
            {item.label}
          </a>
        ) : (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            className={cn('ts-tab', active ? 'ts-tab-on' : undefined)}
            onClick={() => {
              item.onSelect?.()
              props.onSelect?.(item.id)
            }}
          >
            {item.label}
          </button>
        )
      })}
    </nav>
  )
}
