import type { ReactElement } from 'react'
import { cn } from '../lib/utils.ts'
import { toneDotClass } from './mark.tsx'
import type { ITianshuTone } from './types.ts'

/** Props for `TianshuIntegrationCard`. */
export type ITianshuIntegrationCardProps = {
  readonly name: string
  readonly category: string
  readonly version: string
  readonly statusLabel: string
  readonly statusTone?: ITianshuTone
  readonly packages?: readonly string[]
  readonly usedByLabel?: string
  readonly enabled?: boolean
  readonly toggleLabel?: string
  readonly disabled?: boolean
  readonly disabledReason?: string
  readonly onToggle?: () => void
  readonly configureLabel?: string
  readonly onConfigure?: () => void
  readonly className?: string
}

/** Normative platform/project integration registry card with enable/disable and status tag. */
export function TianshuIntegrationCard(props: ITianshuIntegrationCardProps): ReactElement {
  return (
    <article className={cn('ts-card', props.className)}>
      <div className="ts-card-head">
        <div className="grid gap-[2px] min-w-0">
          <h3 className="truncate">{props.name}</h3>
          <span className="ts-mono">
            {props.category} · {props.version}
          </span>
        </div>
        <span className="ts-tag">
          <span className={toneDotClass(props.statusTone ?? 'ok')} aria-hidden="true" />
          {props.statusLabel}
        </span>
      </div>
      {props.packages !== undefined && props.packages.length > 0 ? (
        <div className="flex flex-wrap gap-[var(--s1)]">
          {props.packages.map((pkg) => (
            <code key={pkg} className="ts-tag ts-mono">
              {pkg}
            </code>
          ))}
        </div>
      ) : null}
      <div className="ts-card-foot">
        {props.usedByLabel !== undefined ? <span>{props.usedByLabel}</span> : null}
        <div className="ml-auto flex items-center gap-[var(--s2)]">
          {props.onConfigure !== undefined && props.configureLabel !== undefined ? (
            <button
              type="button"
              className="ts-btn ts-btn-sm ts-btn-ghost"
              onClick={props.onConfigure}
            >
              {props.configureLabel}
            </button>
          ) : null}
          {props.onToggle !== undefined && props.toggleLabel !== undefined ? (
            <button
              type="button"
              disabled={props.disabled}
              title={props.disabledReason}
              aria-pressed={props.enabled === true}
              className={cn(
                'ts-btn ts-btn-sm',
                props.enabled === true ? undefined : 'ts-btn-ghost'
              )}
              onClick={props.onToggle}
            >
              {props.toggleLabel}
            </button>
          ) : null}
        </div>
      </div>
    </article>
  )
}
