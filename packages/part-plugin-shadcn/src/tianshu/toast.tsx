import { useEffect, type ReactElement } from 'react'
import { cn } from '../lib/utils.ts'
import { toneDotClass } from './shell.tsx'
import type { ITianshuToastItem } from './types.ts'

/** Default transient toast auto-dismiss duration in milliseconds. */
const DEFAULT_TOAST_DURATION_MS = 4000

/** Props for one transient toast item inside `TianshuToastStack`. */
type ITianshuToastRowProps = {
  readonly item: ITianshuToastItem
  readonly onDismiss?: (id: string) => void
  readonly dismissLabel?: string
}

/** Single bottom-right transient toast item with optional auto-dismiss timer. */
function TianshuToastRow(props: ITianshuToastRowProps): ReactElement {
  /** Duration in ms before auto-dismiss (0 disables timer). */
  const duration = props.item.durationMs ?? DEFAULT_TOAST_DURATION_MS
  useEffect(() => {
    if (duration <= 0 || props.onDismiss === undefined) return
    const timer = setTimeout(() => props.onDismiss?.(props.item.id), duration)
    return () => clearTimeout(timer)
  }, [duration, props.item.id, props.onDismiss])

  return (
    <div
      className={cn(
        'ts-toast',
        props.item.tone === 'danger' ? 'ts-toast-danger' : undefined,
        props.item.tone === 'warn' ? 'ts-toast-warn' : undefined
      )}
      role="status"
      aria-live="polite"
    >
      <span className={toneDotClass(props.item.tone ?? 'ok')} aria-hidden="true" />
      <span className="grid min-w-0 flex-1 gap-[2px]">
        {props.item.lead !== undefined ? <b>{props.item.lead}</b> : null}
        <span>{props.item.message}</span>
      </span>
      {props.onDismiss !== undefined ? (
        <button
          type="button"
          className="ts-toast-close"
          aria-label={props.dismissLabel ?? '×'}
          onClick={() => props.onDismiss?.(props.item.id)}
        >
          ×
        </button>
      ) : null}
    </div>
  )
}

/** Props for `TianshuToastStack`. */
export type ITianshuToastStackProps = {
  readonly items: readonly ITianshuToastItem[]
  readonly onDismiss?: (id: string) => void
  readonly dismissLabel?: string
  readonly className?: string
}

/**
 * Normative bottom-right transient toast stack: floats over the viewport with zero layout shift and
 * auto-dismisses so success confirmations never behave as persistent page banners.
 */
export function TianshuToastStack(props: ITianshuToastStackProps): ReactElement | null {
  if (props.items.length === 0) return null
  return (
    <div className={cn('ts-toast-stack', props.className)}>
      {props.items.map((item) => (
        <TianshuToastRow
          key={item.id}
          item={item}
          onDismiss={props.onDismiss}
          dismissLabel={props.dismissLabel}
        />
      ))}
    </div>
  )
}
