import type { ReactElement } from 'react'
import { cn } from '../lib/utils.ts'
import type { ITianshuSegmentOption } from './types.ts'

/** Props for `TianshuSegmentedControl`. */
export type ITianshuSegmentedControlProps = {
  readonly items: readonly ITianshuSegmentOption[]
  readonly value: string
  readonly onChange: (id: string) => void
  readonly ariaLabel?: string
  readonly className?: string
}

/** Normative compact segmented toggle group used in toolbars, menus, filters, and inspectors. */
export function TianshuSegmentedControl(props: ITianshuSegmentedControlProps): ReactElement {
  return (
    <div className={cn('ts-seg-ctl', props.className)} role="group" aria-label={props.ariaLabel}>
      {props.items.map((item, index) => {
        /** Whether this segment is active. */
        const active = item.id === props.value
        return (
          <button
            key={item.id ?? String(index)}
            type="button"
            disabled={item.disabled}
            aria-pressed={active}
            className={cn(active ? 'ts-on' : undefined)}
            onClick={() => props.onChange(item.id)}
          >
            {item.label}
          </button>
        )
      })}
    </div>
  )
}
