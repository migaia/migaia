import { useRef } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'

/** Props accepted by `CtxCurrencyBadge`. */
type ICtxCurrencyBadgeProps = {
  readonly currency?: string
  readonly testId?: string
  readonly renderTestId?: string
} & IRootProps

/** Currency-only context consumer displaying its active currency and own render counter badge (D11). */
export function CtxCurrencyBadge(props: ICtxCurrencyBadgeProps) {
  /**
   * Per-mount render counter proving sibling locale changes do not re-render currency-only
   * consumers.
   */
  const rendersRef = useRef(0)
  rendersRef.current += 1
  return (
    <div
      {...(props.attrs as object)}
      data-testid={props.testId ?? 'ctx-currency-box'}
      style={props.style}
      className={`inline-flex items-center gap-2 rounded-md border bg-secondary/40 px-2.5 py-1 text-xs ${props.className ?? ''}`}
    >
      <span className="font-medium">Currency: {props.currency ?? '-'}</span>
      <span
        data-testid={props.renderTestId ?? 'ctx-currency-renders'}
        className="rounded bg-background px-1.5 py-0.5 font-mono text-[11px]"
      >
        {rendersRef.current}
      </span>
    </div>
  )
}

export default definePart({
  component: 'CtxCurrencyBadge',
  props: {
    currency: 'string',
    testId: 'string',
    renderTestId: 'string'
  },
  events: []
})
