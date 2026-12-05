/** Animated CSS shimmer text component with configurable sweep duration and disable toggle. */
import { definePart } from '@migaia/part-host'
import type { CSSProperties } from 'react'

/** Keyframe definition driving the diagonal metallic shimmer highlight sweep. */
const SHIMMER_KEYFRAMES =
  '@keyframes rb-shimmer-sweep{0%{background-position:200% 50%}100%{background-position:-40% 50%}}'

/** Gradient and clipping that paint the shimmer through the text glyphs. */
const SHIMMER_PAINT: CSSProperties = {
  backgroundImage:
    'linear-gradient(115deg, rgba(161, 161, 170, 0.9) 34%, rgba(255, 255, 255, 1) 50%, rgba(161, 161, 170, 0.9) 66%)',
  backgroundSize: '220% 100%',
  WebkitBackgroundClip: 'text',
  backgroundClip: 'text',
  color: 'transparent'
}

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

/** Shimmer style for `props`: the sweep at the clamped duration, or none when disabled. */
function shimmerStyle(props: IShinyTextProps): CSSProperties {
  if (props.disabled === true) return { ...props.style }
  /** Sweep duration in seconds; a missing or invalid speed sweeps every 3 s. */
  const seconds =
    typeof props.speed === 'number' && Number.isFinite(props.speed)
      ? Math.max(0.25, props.speed)
      : 3
  return {
    ...SHIMMER_PAINT,
    animation: `rb-shimmer-sweep ${seconds}s linear infinite`,
    ...props.style
  }
}

/**
 * Renders text with a continuous diagonal shimmer. The keyframes travel as a hoisted, deduplicated
 * stylesheet, so the part needs no effect to install them.
 */
export function ShinyText(props: IShinyTextProps) {
  return (
    <span
      {...(props.attrs as object)}
      data-testid={props.testId}
      className={`inline-block font-semibold tracking-tight ${props.className ?? ''}`}
      style={shimmerStyle(props)}
    >
      <style href="rb-shimmer-sweep" precedence="default">
        {SHIMMER_KEYFRAMES}
      </style>
      {props.text}
    </span>
  )
}

export default definePart({
  escape: {
    reason: 'a looping CSS keyframe sweep that node styles cannot declare',
    kind: 'native-render'
  },
  library: 'react-bits',
  component: 'ShinyText',
  props: { text: 'string', speed: 'number', disabled: 'boolean', testId: 'string' },
  events: []
})
