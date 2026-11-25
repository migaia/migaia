/** Reusable draft status badge (`studio:status-badge`) for Tianshu Studio toolbars. */
import { definePart, type IRootProps } from '@migaia/part-host'
import type { ReactElement } from 'react'

/** Props accepted by `StudioStatusBadge`. */
export type IStudioStatusBadgeProps = IRootProps & {
  /** Current status label (`idle` | `writing` | `error` or custom text). */
  readonly status?: string
  /** Optional supplementary latency or error detail. */
  readonly detail?: string
}

/** Renders a compact status pill showing Studio persistence state. */
export function StudioStatusBadge({
  status = 'idle',
  detail,
  className,
  style,
  ...root
}: IStudioStatusBadgeProps): ReactElement {
  return (
    <span {...root} className={className} data-status={status} style={style}>
      {detail ? `${status}: ${detail}` : status}
    </span>
  )
}

export default definePart({
  component: 'StudioStatusBadge',
  props: {
    status: 'string',
    detail: 'string'
  }
})
