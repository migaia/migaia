import type { MouseEvent, ReactElement } from 'react'
import { cn } from '../lib/utils.ts'
import type { ITianshuCrumb } from './types.ts'

/** Prevents full-page reload on plain primary-button breadcrumb clicks when an SPA handler is bound. */
function handleCrumbClick(e: MouseEvent<HTMLAnchorElement>, handler?: () => void): void {
  if (handler === undefined) return
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
  e.preventDefault()
  handler()
}

/** Props for `TianshuCrumbs`. */
export type ITianshuCrumbsProps = {
  readonly items: readonly ITianshuCrumb[]
  readonly ariaLabel?: string
  readonly className?: string
}

/** Connected-point breadcrumb trail rendered inside the 56px header or 48px editor bar. */
export function TianshuCrumbs(props: ITianshuCrumbsProps): ReactElement {
  return (
    <nav className={cn('ts-crumbs', props.className)} aria-label={props.ariaLabel}>
      {props.items.map((item, idx) => (
        <span key={item.id} className="inline-flex items-center gap-[var(--s2)]">
          {idx > 0 ? <span className="ts-link" aria-hidden="true" /> : null}
          {item.href !== undefined ? (
            <a
              href={item.href}
              onClick={(e) => handleCrumbClick(e, item.onClick)}
              className={cn('ts-seg', item.current ? 'ts-seg-cur' : undefined)}
              aria-current={item.current ? 'page' : undefined}
            >
              <span className="ts-dot" aria-hidden="true" />
              {item.label}
            </a>
          ) : (
            <span className={cn('ts-seg', item.current ? 'ts-seg-cur' : undefined)}>
              <span className="ts-dot" aria-hidden="true" />
              {item.label}
            </span>
          )}
        </span>
      ))}
    </nav>
  )
}
