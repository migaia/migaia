/** Animated CSS shimmer text component with configurable sweep duration and disable toggle. */
import { definePart } from '@migaia/part-host'
import { useEffect, type CSSProperties } from 'react'

/** DOM id for the shared shimmer keyframes stylesheet injected once per document. */
const SHIMMER_STYLE_ID = 'rb-shiny-text-keyframes'
/** Keyframe definition driving the diagonal metallic shimmer highlight sweep. */
const SHIMMER_KEYFRAMES =
  '@keyframes rb-shimmer-sweep{0%{background-position:200% 50%}100%{background-position:-40% 50%}}'

/** Props accepted by `ShinyText`. */
export type IShinyTextProps = {
  readonly text?: string
  readonly speed?: number
  readonly disabled?: boolean
  readonly testId?: string
  readonly attrs?: Readonly<Record<string, unknown>>
  readonly style?: CSSProperties
  readonly className?: string
}

/** Ensures the shimmer `@keyframes` rule is registered once in `document.head`. */
function ensureShimmerKeyframes(): void {
  if (typeof document === 'undefined' || document.getElementById(SHIMMER_STYLE_ID)) return
  /** Lazily injected `<style>` node holding the shimmer animation keyframes. */
  const styleEl = document.createElement('style')
  styleEl.id = SHIMMER_STYLE_ID
  styleEl.textContent = SHIMMER_KEYFRAMES
  document.head.appendChild(styleEl)
}

/** Clamps shimmer sweep duration in seconds to a safe positive animation interval. */
function resolveDurationSeconds(speed: number | undefined): number {
  if (typeof speed !== 'number' || !Number.isFinite(speed)) return 3
  return Math.max(0.25, speed)
}

/** Renders text with a continuous diagonal CSS shimmer highlight sweep. */
export function ShinyText(props: IShinyTextProps) {
  useEffect(() => {
    ensureShimmerKeyframes()
  }, [])

  /** Effective displayed text label. */
  const label = props.text ?? 'Shiny Text'
  /** Animation duration in seconds derived from `speed`. */
  const durationSec = resolveDurationSeconds(props.speed)
  /** True when the shimmer sweep animation is active. */
  const active = props.disabled !== true
  /** Optional explicit `data-testid` attribute. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined
  /** Combined base and shimmer gradient inline styles. */
  const shimmerStyle: CSSProperties = active
    ? {
        backgroundImage:
          'linear-gradient(115deg, rgba(161, 161, 170, 0.9) 34%, rgba(255, 255, 255, 1) 50%, rgba(161, 161, 170, 0.9) 66%)',
        backgroundSize: '220% 100%',
        WebkitBackgroundClip: 'text',
        backgroundClip: 'text',
        color: 'transparent',
        animation: `rb-shimmer-sweep ${durationSec}s linear infinite`,
        ...props.style
      }
    : { ...props.style }

  /** Merged utility classes for crisp display typography. */
  const classes = props.className
    ? `inline-block font-semibold tracking-tight ${props.className}`
    : 'inline-block font-semibold tracking-tight'

  return (
    <span {...(props.attrs as object)} {...testAttr} className={classes} style={shimmerStyle}>
      {label}
    </span>
  )
}

export default definePart({
  library: 'react-bits',
  component: 'ShinyText',
  props: {
    text: 'string',
    speed: 'number',
    disabled: 'boolean',
    testId: 'string'
  },
  events: []
})
