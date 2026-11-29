import { useRef } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'

/** Props accepted by `CtxLocaleBadge`. */
type ICtxLocaleBadgeProps = {
  readonly locale?: string
  readonly testId?: string
  readonly renderTestId?: string
} & IRootProps

/** Locale-only context consumer displaying its active locale and own render counter badge (D11). */
export function CtxLocaleBadge(props: ICtxLocaleBadgeProps) {
  /** Per-mount render counter tracking locale-specific re-renders. */
  const rendersRef = useRef(0)
  rendersRef.current += 1
  return (
    <div
      {...(props.attrs as object)}
      data-testid={props.testId ?? 'ctx-locale-box'}
      style={props.style}
      className={`inline-flex items-center gap-2 rounded-md border bg-card px-2.5 py-1 text-xs ${props.className ?? ''}`}
    >
      <span className="font-medium">Locale: {props.locale ?? '-'}</span>
      <span
        data-testid={props.renderTestId ?? 'ctx-locale-renders'}
        className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]"
      >
        {rendersRef.current}
      </span>
    </div>
  )
}

export default definePart({
  component: 'CtxLocaleBadge',
  props: {
    locale: 'string',
    testId: 'string',
    renderTestId: 'string'
  },
  events: []
})
