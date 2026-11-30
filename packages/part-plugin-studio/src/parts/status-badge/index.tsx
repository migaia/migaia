/**
 * Live write/paint status indicator badge (`studio:status-badge`) showing DraftWriter sync state
 * and HMR paint latency.
 */
import { Badge } from '@migaia/part-plugin-shadcn/ui/badge'
import { definePart, type IRootProps } from '@migaia/part-host'

export default definePart({
  examples: [{ title: 'status-badge' }],
  library: 'studio',
  component: 'StudioStatusBadge',
  props: {
    phase: 'string',
    detail: 'string',
    lastWriteMs: 'number',
    paintMs: 'number',
    idleLabel: 'string',
    pendingLabel: 'string',
    savingLabel: 'string',
    savedLabel: 'string',
    errorLabel: 'string'
  },
  events: []
})

/** Status badge with `data-write-phase`, `data-write-ms`, and `data-paint-ms` telemetry attributes. */
export function StudioStatusBadge(
  props: {
    readonly phase?: string
    readonly status?: string
    readonly detail?: string
    readonly lastWriteMs?: number
    readonly paintMs?: number
    readonly idleLabel?: string
    readonly pendingLabel?: string
    readonly savingLabel?: string
    readonly savedLabel?: string
    readonly errorLabel?: string
  } & IRootProps
) {
  const phase = props.phase ?? props.status ?? 'idle'
  const label =
    phase === 'error'
      ? (props.errorLabel ?? 'Write error')
      : phase === 'writing'
        ? (props.savingLabel ?? 'Writing…')
        : phase === 'saved'
          ? (props.savedLabel ?? 'Saved')
          : (props.idleLabel ?? 'Live sync')
  const variant = phase === 'error' ? 'destructive' : phase === 'saved' ? 'secondary' : 'outline'
  const text =
    props.phase === undefined && props.status !== undefined
      ? props.detail
        ? `${props.status}: ${props.detail}`
        : props.status
      : props.detail
        ? `${label} · ${props.detail}`
        : label
  return (
    <Badge
      variant={variant}
      data-write-phase={phase}
      data-write-ms={props.lastWriteMs ?? ''}
      data-paint-ms={props.paintMs ?? ''}
      className={`ml-auto whitespace-nowrap font-mono text-[11px] ${props.className ?? ''}`}
      {...(props.attrs as object)}
      style={props.style}
    >
      {text}
    </Badge>
  )
}

/** Exported props type alias for StudioStatusBadge. */
export type IStudioStatusBadgeProps = Parameters<typeof StudioStatusBadge>[0]
