/**
 * Segmented control with per-button 300ms shadcn Tooltips for `StudioEditorBar` so every toolbar
 * button displays a localized name, effect description, and optional keyboard shortcut on hover.
 */
import type { ReactElement } from 'react'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { StudioTip } from '../../studio-helpers/studio-tooltip.tsx'

/** One segmented control button option with localized tooltip metadata. */
export type ITooltipSegmentItem = {
  readonly id: string
  readonly label: string
  readonly tipName: string
  readonly tipDescription: string
  readonly shortcut?: string
}

/** Props accepted by `TooltipSegmentGroup`. */
export type ITooltipSegmentGroupProps = {
  readonly testId: string
  readonly ariaLabel: string
  readonly value: string
  readonly items: readonly ITooltipSegmentItem[]
  readonly onChange: (id: string) => void
}

/** Compact segmented toggle group where every button carries an individual `StudioTip`. */
export function TooltipSegmentGroup(props: ITooltipSegmentGroupProps): ReactElement {
  return (
    <div data-testid={props.testId} className="shrink-0">
      <div className="ts-seg-ctl" role="group" aria-label={props.ariaLabel}>
        {props.items.map((item) => {
          /** True when this segment option is currently selected. */
          const active = item.id === props.value
          return (
            <StudioTip
              key={item.id}
              name={item.tipName}
              description={item.tipDescription}
              shortcut={item.shortcut}
            >
              <Button
                type="button"
                size="xs"
                variant={active ? 'secondary' : 'ghost'}
                aria-pressed={active}
                className={
                  active
                    ? 'ts-on h-6 rounded-[4px] px-2 text-[11px]'
                    : 'h-6 rounded-[4px] px-2 text-[11px]'
                }
                onClick={() => props.onChange(item.id)}
              >
                {item.label}
              </Button>
            </StudioTip>
          )
        })}
      </div>
    </div>
  )
}
