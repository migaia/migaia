/** Labeled highlight or drop-target overlay rectangle positioned over the preview iframe. */
import type { IOverlayBox } from '../../studio-helpers/types.ts'

/** Props accepted by `OverlayBox`. */
type IOverlayBoxProps = {
  readonly box: IOverlayBox
  readonly label: string
  readonly frameClass: string
  readonly tagClass: string
  readonly highlightKind?: 'hover' | 'select'
}

/** Renders one positioned canvas overlay box (`hover`, `select`, or `dropHint`) with a top tag. */
export function OverlayBox(props: IOverlayBoxProps) {
  return (
    <div
      data-highlight={props.highlightKind}
      className={`pointer-events-none absolute rounded-sm ${props.frameClass}`}
      style={props.box}
    >
      <span
        className={`absolute -top-5 left-0 whitespace-nowrap rounded px-1.5 py-0.5 font-mono text-[10px] text-white shadow ${props.tagClass}`}
      >
        {props.label}
      </span>
    </div>
  )
}
