/**
 * Separator of a resizable region: a focusable `role="separator"` on the edge the region resizes,
 * operated by arrow keys, Home and End, and pointer drag.
 */
import type { ISplitterResizeHandler } from './drag.ts'
import * as scale from './scale-region-input.ts'
import type { IScaleRegionState } from './scale-region-state.ts'

/** Props of `ScaleSeparator`. */
export type IScaleSeparatorProps = {
  readonly state: IScaleRegionState
  /** Region label, the separator's accessible name. */
  readonly label: string | undefined
  readonly onResize: ISplitterResizeHandler | undefined
}

/** Accessible separator that resizes its region. */
export function ScaleSeparator(props: IScaleSeparatorProps) {
  /** Size state of the region. */
  const state = props.state
  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation={state.options.axis === 'x' ? 'vertical' : 'horizontal'}
      aria-label={props.label}
      aria-valuenow={state.valueNow}
      aria-valuemin={state.options.min}
      aria-valuemax={state.options.max}
      onPointerDown={(event) =>
        scale.startScaleDrag(
          event,
          state.valueNow,
          state.options,
          state.dragRef,
          state.setState,
          props.onResize
        )
      }
      onKeyDown={(event) =>
        scale.handleScaleKeyDown(
          event,
          state.valueNow,
          state.options,
          state.setState,
          props.onResize
        )
      }
      className={scale.SEPARATOR_CLASS[state.options.axis]}
    />
  )
}
