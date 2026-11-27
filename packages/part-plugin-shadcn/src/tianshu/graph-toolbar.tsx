import type { ReactElement } from 'react'
import { cn } from '../lib/utils.ts'

/** One toggleable metadata kind filter chip inside `TianshuGraphToolbar`. */
export type ITianshuGraphKindChip = {
  readonly id: string
  readonly label: string
  readonly count?: number
  readonly active?: boolean
}

/** Props for `TianshuGraphToolbar`. */
export type ITianshuGraphToolbarProps = {
  readonly searchValue?: string
  readonly searchPlaceholder?: string
  readonly searchAriaLabel?: string
  readonly onSearchChange?: (value: string) => void
  readonly kinds?: readonly ITianshuGraphKindChip[]
  readonly onToggleKind?: (id: string) => void
  readonly countLabel?: string
  readonly className?: string
}

/** Normative graph search input, kind filter chips, and node/edge count toolbar. */
export function TianshuGraphToolbar(props: ITianshuGraphToolbarProps): ReactElement {
  return (
    <div className={cn('ts-toolbar', props.className)}>
      {props.onSearchChange !== undefined ? (
        <input
          type="search"
          className="ts-input"
          value={props.searchValue ?? ''}
          placeholder={props.searchPlaceholder}
          aria-label={props.searchAriaLabel}
          onChange={(event) => props.onSearchChange?.(event.target.value)}
        />
      ) : null}
      {props.kinds !== undefined && props.kinds.length > 0 ? (
        <div className="flex flex-wrap items-center gap-[var(--s1)]">
          {props.kinds.map((kind) => (
            <button
              key={kind.id}
              type="button"
              aria-pressed={kind.active === true}
              className={cn(
                'ts-btn ts-btn-sm',
                kind.active === true ? 'border-[var(--accent)] text-[var(--text)]' : 'ts-btn-ghost'
              )}
              onClick={() => props.onToggleKind?.(kind.id)}
            >
              <span>{kind.label}</span>
              {kind.count !== undefined ? (
                <span className="ts-num ts-faint">{kind.count}</span>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}
      {props.countLabel !== undefined ? (
        <span className="ts-faint ts-num ml-auto text-[13px]">{props.countLabel}</span>
      ) : null}
    </div>
  )
}
