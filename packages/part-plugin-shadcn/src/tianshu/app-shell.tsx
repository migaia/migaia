import type { ReactElement, ReactNode } from 'react'
import { cn } from '../lib/utils.ts'
import { TianshuCrumbs } from './crumbs.tsx'
import { TianshuIcon } from './icons.tsx'
import type { ITianshuCrumb } from './types.ts'

/** Props for `TianshuHeaderBar`. */
export type ITianshuHeaderBarProps = {
  readonly crumbs: readonly ITianshuCrumb[]
  readonly crumbsAriaLabel?: string
  readonly searchPlaceholder?: string
  readonly searchShortcut?: string
  readonly onSearchClick?: () => void
  readonly rightSlot?: ReactNode
  readonly children?: ReactNode
  readonly className?: string
}

/**
 * Normative sticky 56px header bar with connected-point crumbs, search trigger, and utility
 * controls.
 */
export function TianshuHeaderBar(props: ITianshuHeaderBarProps): ReactElement {
  return (
    <header className={cn('ts-header', props.className)}>
      <TianshuCrumbs items={props.crumbs} ariaLabel={props.crumbsAriaLabel} />
      {props.searchPlaceholder !== undefined ? (
        <button type="button" className="ts-search" onClick={props.onSearchClick}>
          <TianshuIcon name="search" />
          <span>{props.searchPlaceholder}</span>
          {props.searchShortcut !== undefined ? (
            <span className="ts-kbd">{props.searchShortcut}</span>
          ) : null}
        </button>
      ) : null}
      {props.rightSlot ?? props.children}
    </header>
  )
}

/** Props for `TianshuPageHead`. */
export type ITianshuPageHeadProps = {
  readonly title: string
  readonly subtitle?: ReactNode
  readonly secondaryAction?: ReactNode
  readonly primaryAction?: ReactNode
  readonly children?: ReactNode
  readonly className?: string
}

/**
 * Normative page head: 24px/600 title, subtitle, and right-aligned actions with a single primary
 * slot.
 */
export function TianshuPageHead(props: ITianshuPageHeadProps): ReactElement {
  const hasActions =
    props.secondaryAction !== undefined ||
    props.primaryAction !== undefined ||
    props.children !== undefined
  return (
    <div className={cn('ts-page-head', props.className)}>
      <div>
        <h1>{props.title}</h1>
        {props.subtitle !== undefined ? <p>{props.subtitle}</p> : null}
      </div>
      {hasActions ? (
        <div className="ts-actions">
          {props.secondaryAction}
          {props.primaryAction}
          {props.children}
        </div>
      ) : null}
    </div>
  )
}

/** Props for `TianshuAppShell`. */
export type ITianshuAppShellProps = {
  readonly rail: ReactNode
  readonly header: ReactNode
  readonly children?: ReactNode
  readonly className?: string
}

/**
 * Normative two-column app shell (`248px` rail + sticky header + `1180px` max-width content
 * column).
 */
export function TianshuAppShell(props: ITianshuAppShellProps): ReactElement {
  return (
    <div className={cn('ts-app', props.className)}>
      {props.rail}
      <main className="ts-main">
        {props.header}
        <div className="ts-page">{props.children}</div>
      </main>
    </div>
  )
}
