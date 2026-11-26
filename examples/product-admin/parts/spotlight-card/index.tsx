/**
 * Pointer-tracking radial spotlight card component with optional header, children slot, and press
 * event.
 */
import { definePart } from '@migaia/part-host'
import {
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode
} from 'react'

/** Tracked pointer spotlight coordinates and visibility state. */
type ISpotlightState = {
  readonly x: number
  readonly y: number
  readonly active: boolean
}

/** Props accepted by `SpotlightCard`. */
export type ISpotlightCardProps = {
  readonly title?: string
  readonly subtitle?: string
  readonly spotlightColor?: string
  readonly children?: ReactNode
  readonly testId?: string
  readonly onPress?: () => void
  readonly attrs?: Readonly<Record<string, unknown>>
  readonly style?: CSSProperties
  readonly className?: string
}

/** Default translucent cyan-sky radial highlight color. */
const DEFAULT_SPOTLIGHT_COLOR = 'rgba(56, 189, 248, 0.24)'
/** Initial hidden spotlight state prior to pointer entry. */
const INITIAL_SPOTLIGHT: ISpotlightState = { x: 0, y: 0, active: false }

/** Computes pointer coordinates relative to the card bounding rectangle. */
function measurePointerOffset(
  el: HTMLDivElement | null,
  event: PointerEvent<HTMLDivElement>
): ISpotlightState {
  if (!el) return INITIAL_SPOTLIGHT
  /** Card viewport bounding box for local offset calculation. */
  const rect = el.getBoundingClientRect()
  return { x: event.clientX - rect.left, y: event.clientY - rect.top, active: true }
}

/** Invokes `onPress` when Enter or Space is activated on an interactive card. */
function handleCardKeyDown(event: KeyboardEvent<HTMLDivElement>, onPress?: () => void): void {
  if (!onPress) return
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    onPress()
  }
}

/** Interactive glass-surface card whose radial glow follows the user's pointer. */
export function SpotlightCard(props: ISpotlightCardProps) {
  /** Ref to the card container for local pointer coordinate measurement. */
  const cardRef = useRef<HTMLDivElement | null>(null)
  /** Active radial spotlight position and visibility state. */
  const [spot, setSpot] = useState<ISpotlightState>(INITIAL_SPOTLIGHT)

  /** Resolved radial highlight color. */
  const color = props.spotlightColor ?? DEFAULT_SPOTLIGHT_COLOR
  /** True when the card acts as an interactive press target. */
  const interactive = typeof props.onPress === 'function'
  /** Optional explicit `data-testid` attribute. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined
  /** Dynamic radial gradient layer positioned under the active pointer. */
  const glowStyle: CSSProperties = {
    background: `radial-gradient(260px circle at ${spot.x}px ${spot.y}px, ${color}, transparent 72%)`,
    opacity: spot.active ? 1 : 0
  }
  /** Base surface classes with optional interactive cursor and user overrides. */
  const baseClasses = interactive
    ? 'relative overflow-hidden rounded-2xl border border-white/15 bg-zinc-950/90 p-5 text-zinc-100 shadow-lg backdrop-blur-md transition-colors hover:border-white/25 cursor-pointer'
    : 'relative overflow-hidden rounded-2xl border border-white/15 bg-zinc-950/90 p-5 text-zinc-100 shadow-lg backdrop-blur-md'
  /** Combined container class string. */
  const classes = props.className ? `${baseClasses} ${props.className}` : baseClasses

  return (
    <div
      ref={cardRef}
      {...(props.attrs as object)}
      {...testAttr}
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      onClick={interactive ? () => props.onPress?.() : undefined}
      onKeyDown={interactive ? (event) => handleCardKeyDown(event, props.onPress) : undefined}
      onPointerMove={(event) => setSpot(measurePointerOffset(cardRef.current, event))}
      onPointerLeave={() => setSpot(INITIAL_SPOTLIGHT)}
      className={classes}
      style={props.style}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={glowStyle}
      />
      <div className="relative z-10 flex flex-col gap-2">
        {props.title ? (
          <h3 className="text-base font-semibold tracking-tight text-white">{props.title}</h3>
        ) : null}
        {props.subtitle ? <p className="text-sm text-zinc-400">{props.subtitle}</p> : null}
        {props.children}
      </div>
    </div>
  )
}

export default definePart({
  library: 'react-bits',
  component: 'SpotlightCard',
  container: true,
  props: {
    title: 'string',
    subtitle: 'string',
    spotlightColor: 'string',
    testId: 'string'
  },
  events: ['press'],
  eventPayloads: {
    press: { type: 'shape', fields: { id: 'string' } }
  }
})
