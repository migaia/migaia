import { useRef } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'

/** Props accepted by `OperatorLocaleBadge`. */
type IOperatorLocaleBadgeProps = {
  readonly locale?: string
  readonly label?: string
  readonly testId?: string
  readonly renderTestId?: string
} & IRootProps

export default definePart({
  escape: {
    reason: 'counts its own renders, which only a mounted component can observe',
    kind: 'ui-state'
  },
  component: 'OperatorLocaleBadge',
  props: {
    locale: 'string',
    label: 'string',
    testId: 'string',
    renderTestId: 'string'
  },
  events: []
})

/** Context badge displaying locale alongside an isolated per-mount render counter. */
export function OperatorLocaleBadge(props: IOperatorLocaleBadgeProps) {
  /** Per-mount render counter tracking locale-specific re-renders. */
  const rendersRef = useRef(0)
  rendersRef.current += 1
  return (
    <div
      {...(props.attrs as object)}
      data-testid={props.testId ?? 'operator-locale-badge'}
      style={props.style}
      className={`inline-flex items-center gap-1.5 rounded-md border bg-card px-2 py-1 text-xs ${props.className ?? ''}`}
    >
      <span className="font-medium">
        {props.label ?? 'Locale'}: {props.locale ?? 'en'}
      </span>
      <span
        data-testid={props.renderTestId ?? 'operator-locale-renders'}
        className="rounded bg-muted px-1 py-0.5 font-mono text-[10px]"
      >
        {rendersRef.current}
      </span>
    </div>
  )
}
