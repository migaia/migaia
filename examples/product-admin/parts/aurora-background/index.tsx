/** Animated multi-layer gradient ambient aurora background container component. */
import { definePart } from '@migaia/part-host'
import { useEffect, type CSSProperties, type ReactNode } from 'react'

/** DOM id for the shared aurora keyframes stylesheet injected once per document. */
const AURORA_STYLE_ID = 'rb-aurora-bg-keyframes'
/** Keyframes animating the three phase-shifted ambient aurora gradient ribbons. */
const AURORA_KEYFRAMES = [
  '@keyframes rb-aurora-drift-a{0%,100%{transform:translate3d(-10%,-6%,0) scale(1)}50%{transform:translate3d(12%,8%,0) scale(1.14)}}',
  '@keyframes rb-aurora-drift-b{0%,100%{transform:translate3d(10%,8%,0) scale(1.08)}50%{transform:translate3d(-12%,-10%,0) scale(0.96)}}',
  '@keyframes rb-aurora-drift-c{0%,100%{transform:translate3d(-4%,10%,0) scale(1.02)}50%{transform:translate3d(8%,-8%,0) scale(1.12)}}'
].join('\n')

/** Props accepted by `AuroraBackground`. */
export type IAuroraBackgroundProps = {
  readonly intensity?: number
  readonly speed?: number
  readonly children?: ReactNode
  readonly testId?: string
  readonly attrs?: Readonly<Record<string, unknown>>
  readonly style?: CSSProperties
  readonly className?: string
}

/** Ensures the aurora `@keyframes` rules are registered once in `document.head`. */
function ensureAuroraKeyframes(): void {
  if (typeof document === 'undefined' || document.getElementById(AURORA_STYLE_ID)) return
  /** Lazily injected `<style>` element defining aurora drift keyframes. */
  const styleEl = document.createElement('style')
  styleEl.id = AURORA_STYLE_ID
  styleEl.textContent = AURORA_KEYFRAMES
  document.head.appendChild(styleEl)
}

/** Clamps aurora glow intensity into `[0.05, 1]` with a balanced default. */
function resolveIntensity(intensity: number | undefined): number {
  if (typeof intensity !== 'number' || !Number.isFinite(intensity)) return 0.55
  return Math.min(1, Math.max(0.05, intensity))
}

/** Clamps aurora drift cycle duration in seconds to a smooth positive range. */
function resolveCycleSeconds(speed: number | undefined): number {
  if (typeof speed !== 'number' || !Number.isFinite(speed)) return 14
  return Math.max(1, speed)
}

/** Renders a dark ambient container illuminated by three smoothly drifting aurora gradient layers. */
export function AuroraBackground(props: IAuroraBackgroundProps) {
  useEffect(() => {
    ensureAuroraKeyframes()
  }, [])

  /** Normalized opacity level for the ambient glow ribbons. */
  const opacity = resolveIntensity(props.intensity)
  /** Base cycle duration in seconds for aurora motion. */
  const duration = resolveCycleSeconds(props.speed)
  /** Optional explicit `data-testid` attribute. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined
  /** Combined wrapper classes for the aurora stage. */
  const classes = props.className
    ? `relative overflow-hidden rounded-2xl bg-zinc-950 text-zinc-100 ${props.className}`
    : 'relative overflow-hidden rounded-2xl bg-zinc-950 text-zinc-100'

  /** First aurora ribbon (emerald-cyan radial wash). */
  const layerAStyle: CSSProperties = {
    background: 'radial-gradient(60% 55% at 22% 24%, rgba(16, 185, 129, 0.72), transparent 72%)',
    animation: `rb-aurora-drift-a ${duration}s ease-in-out infinite`
  }
  /** Second aurora ribbon (indigo-violet radial wash). */
  const layerBStyle: CSSProperties = {
    background: 'radial-gradient(58% 58% at 78% 28%, rgba(99, 102, 241, 0.68), transparent 72%)',
    animation: `rb-aurora-drift-b ${(duration * 1.25).toFixed(2)}s ease-in-out infinite`
  }
  /** Third aurora ribbon (sky-teal radial wash). */
  const layerCStyle: CSSProperties = {
    background: 'radial-gradient(64% 52% at 52% 84%, rgba(56, 189, 248, 0.64), transparent 74%)',
    animation: `rb-aurora-drift-c ${(duration * 0.85).toFixed(2)}s ease-in-out infinite`
  }

  return (
    <div {...(props.attrs as object)} {...testAttr} className={classes} style={props.style}>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 blur-3xl"
        style={{ opacity }}
      >
        <div className="absolute -inset-12" style={layerAStyle} />
        <div className="absolute -inset-12" style={layerBStyle} />
        <div className="absolute -inset-12" style={layerCStyle} />
      </div>
      <div className="relative z-10">{props.children}</div>
    </div>
  )
}

export default definePart({
  library: 'react-bits',
  component: 'AuroraBackground',
  container: true,
  props: {
    intensity: 'number',
    speed: 'number',
    testId: 'string'
  },
  events: []
})
