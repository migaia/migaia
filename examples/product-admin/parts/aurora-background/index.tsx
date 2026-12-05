/** Animated multi-layer gradient ambient aurora background container component. */
import { definePart, type IRootProps } from '@migaia/part-host'
import type { CSSProperties, PropsWithChildren } from 'react'

/** Keyframes animating the three phase-shifted ambient aurora gradient ribbons. */
const AURORA_KEYFRAMES = [
  '@keyframes rb-aurora-drift-a{0%,100%{transform:translate3d(-10%,-6%,0) scale(1)}50%{transform:translate3d(12%,8%,0) scale(1.14)}}',
  '@keyframes rb-aurora-drift-b{0%,100%{transform:translate3d(10%,8%,0) scale(1.08)}50%{transform:translate3d(-12%,-10%,0) scale(0.96)}}',
  '@keyframes rb-aurora-drift-c{0%,100%{transform:translate3d(-4%,10%,0) scale(1.02)}50%{transform:translate3d(8%,-8%,0) scale(1.12)}}'
].join('\n')

/** The three ribbons: radial wash, keyframes name and cycle factor relative to the base cycle. */
const RIBBONS = [
  ['60% 55% at 22% 24%, rgba(16, 185, 129, 0.72)', 'rb-aurora-drift-a', 1],
  ['58% 58% at 78% 28%, rgba(99, 102, 241, 0.68)', 'rb-aurora-drift-b', 1.25],
  ['64% 52% at 52% 84%, rgba(56, 189, 248, 0.64)', 'rb-aurora-drift-c', 0.85]
] as const

/** Props accepted by `AuroraBackground`. */
export type IAuroraBackgroundProps = PropsWithChildren<
  { readonly intensity?: number; readonly speed?: number; readonly testId?: string } & IRootProps
>

/** Clamps `value` into `[min, max]`, or returns `fallback` when it is missing or not finite. */
function clamp(value: number | undefined, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, value))
}

/** Style of one ribbon drifting over `cycle` seconds scaled by its factor. */
function ribbon([wash, name, factor]: (typeof RIBBONS)[number], cycle: number): CSSProperties {
  return {
    background: `radial-gradient(${wash}, transparent 72%)`,
    animation: `${name} ${(cycle * factor).toFixed(2)}s ease-in-out infinite`
  }
}

/**
 * Renders a dark container lit by three drifting aurora ribbons. The keyframes travel as a hoisted,
 * deduplicated stylesheet, so the part needs no effect to install them.
 */
export function AuroraBackground(props: IAuroraBackgroundProps) {
  /** Base drift cycle in seconds. */
  const cycle = clamp(props.speed, 1, Number.POSITIVE_INFINITY, 14)
  return (
    <div
      {...(props.attrs as object)}
      data-testid={props.testId}
      className={`relative overflow-hidden rounded-2xl bg-zinc-950 text-zinc-100 ${props.className ?? ''}`}
      style={props.style}
    >
      <style href="rb-aurora-drift" precedence="default">
        {AURORA_KEYFRAMES}
      </style>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 blur-3xl"
        style={{ opacity: clamp(props.intensity, 0.05, 1, 0.55) }}
      >
        <div className="absolute -inset-12" style={ribbon(RIBBONS[0], cycle)} />
        <div className="absolute -inset-12" style={ribbon(RIBBONS[1], cycle)} />
        <div className="absolute -inset-12" style={ribbon(RIBBONS[2], cycle)} />
      </div>
      <div className="relative z-10">{props.children}</div>
    </div>
  )
}

export default definePart({
  escape: { reason: 'looping CSS keyframe ribbons', kind: 'native-render' },
  library: 'react-bits',
  component: 'AuroraBackground',
  container: true,
  props: { intensity: 'number', speed: 'number', testId: 'string' },
  events: []
})
