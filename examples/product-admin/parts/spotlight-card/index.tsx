/**
 * Pointer-tracking radial spotlight card with a title, a subtitle, a children slot and a press
 * event.
 */
import { definePart, type IRootProps } from '@migaia/part-host'
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react'

/** Props accepted by `SpotlightCard`. */
export type ISpotlightCardProps = {
  readonly title?: string
  readonly subtitle?: string
  readonly spotlightColor?: string
  readonly children?: ReactNode
  readonly testId?: string
  readonly onPress?: () => void
} & IRootProps

/**
 * Moves the glow to the pointer by writing its card-relative position into the card's own CSS
 * variables; the glow layer reads them, so no component state is kept.
 */
function followPointer(event: PointerEvent<HTMLDivElement>): void {
  /** Card box for the card-relative pointer offset. */
  const rect = event.currentTarget.getBoundingClientRect()
  event.currentTarget.style.setProperty('--spot-x', `${event.clientX - rect.left}px`)
  event.currentTarget.style.setProperty('--spot-y', `${event.clientY - rect.top}px`)
}

/** Presses the card on Enter or Space, as a native button does. */
function pressOnKey(event: KeyboardEvent<HTMLDivElement>, onPress?: () => void): void {
  if (event.key !== 'Enter' && event.key !== ' ') return
  event.preventDefault()
  onPress?.()
}

/** Glass card whose radial glow follows the pointer while it hovers the card. */
export function SpotlightCard(props: ISpotlightCardProps) {
  return (
    <div
      {...(props.attrs as object)}
      data-testid={props.testId}
      role="button"
      tabIndex={0}
      onClick={() => props.onPress?.()}
      onKeyDown={(event) => pressOnKey(event, props.onPress)}
      onPointerMove={followPointer}
      className={`group relative cursor-pointer overflow-hidden rounded-2xl border border-white/15 bg-zinc-950/90 p-5 text-zinc-100 shadow-lg backdrop-blur-md transition-colors hover:border-white/25 ${props.className ?? ''}`}
      style={props.style}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{
          background: `radial-gradient(260px circle at var(--spot-x, 50%) var(--spot-y, 50%), ${props.spotlightColor ?? 'rgba(56, 189, 248, 0.24)'}, transparent 72%)`
        }}
      />
      <div className="relative z-10 flex flex-col gap-2">
        <h3 className="text-base font-semibold tracking-tight text-white empty:hidden">
          {props.title}
        </h3>
        <p className="text-sm text-zinc-400 empty:hidden">{props.subtitle}</p>
        {props.children}
      </div>
    </div>
  )
}

export default definePart({
  escape: { reason: 'a glow that follows the pointer inside the card box', kind: 'dom-measure' },
  library: 'react-bits',
  component: 'SpotlightCard',
  container: true,
  props: { title: 'string', subtitle: 'string', spotlightColor: 'string', testId: 'string' },
  events: ['press'],
  eventPayloads: { press: { type: 'shape', fields: { id: 'string' } } }
})
