import type { ReactElement } from 'react'
import { cn } from '../lib/utils.ts'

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
            onClick={() => {
              item.onSelect?.()
              props.onSelect?.(item.id)
            }}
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
