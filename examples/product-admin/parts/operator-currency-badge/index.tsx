import { useRef } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'

/** Props accepted by `OperatorCurrencyBadge`. */
type IOperatorCurrencyBadgeProps = {
  /** Value shown after the label: a currency, a brand name or a density. */
  readonly value?: string
  readonly label?: string
  readonly testId?: string
  readonly renderTestId?: string
} & IRootProps

export default definePart({
  escape: {
    reason: 'counts its own renders, which only a mounted component can observe',
    kind: 'ui-state'
  },
  component: 'OperatorCurrencyBadge',
  major: 2,
  migrations: [{ from: 1, ops: [{ rename: { from: 'currency', to: 'value' } }] }],
  props: {
    value: 'string',
    label: 'string',
    testId: 'string',
    renderTestId: 'string'
  },
  events: []
})

/**
 * Context badge displaying currency (or custom context field) alongside an isolated per-mount
 * render counter.
 */
export function OperatorCurrencyBadge(props: IOperatorCurrencyBadgeProps) {
  /**
   * Per-mount render counter proving sibling locale changes do not re-render currency-only
   * consumers.
   */
  const rendersRef = useRef(0)
  rendersRef.current += 1
  return (
    <div
      {...(props.attrs as object)}
      data-testid={props.testId ?? 'operator-currency-badge'}
      style={props.style}
      className={`inline-flex items-center gap-1.5 rounded-md border bg-secondary/40 px-2 py-1 text-xs ${props.className ?? ''}`}
    >
      <span className="font-medium">
        {props.label ?? 'Currency'}: {props.value ?? 'USD'}
      </span>
      <span
        data-testid={props.renderTestId ?? 'operator-currency-renders'}
        className="rounded bg-background px-1 py-0.5 font-mono text-[10px]"
      >
        {rendersRef.current}
      </span>
    </div>
  )
}
