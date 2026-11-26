/**
 * Authentication form container (`console-auth-form`): wraps auth inputs in a semantic `<form>` so
 * pressing Enter in any field submits, and mounts a restrained ambient shader background that
 * pauses when hidden and disables under `prefers-reduced-motion: reduce`.
 */
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'

/** Props accepted by `ConsoleAuthForm`. */
type IConsoleAuthFormProps = {
  readonly onSubmit?: () => void
  readonly children?: ReactNode
} & IRootProps

/** Returns true when the user prefers reduced motion. */
function prefersReducedMotion(): boolean {
  if (typeof globalThis.matchMedia !== 'function') return false
  return globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export default definePart({
  component: 'ConsoleAuthForm',
  container: true,
  props: {},
  events: ['submit']
})

/** Tracks document visibility to pause ambient background when the tab is hidden. */
class AmbientVisibilityWatcher {
  /** React state setter updated on visibility changes. */
  readonly #setAmbientActive: (active: boolean) => void

  /** Creates a visibility watcher forwarding changes to `setAmbientActive`. */
  constructor(setAmbientActive: (active: boolean) => void) {
    this.#setAmbientActive = setAmbientActive
  }

  /** Recomputes ambient active flag on `visibilitychange`. */
  readonly handleVisibility = (): void => {
    this.#setAmbientActive(!prefersReducedMotion() && !globalThis.document.hidden)
  }

  /** Attaches the listener and returns a cleanup disposer. */
  attach(): () => void {
    if (typeof globalThis.document === 'undefined') return () => undefined
    globalThis.document.addEventListener('visibilitychange', this.handleVisibility)
    return () => globalThis.document.removeEventListener('visibilitychange', this.handleVisibility)
  }
}

/** Prevents default browser navigation and forwards form submit to `onSubmit`. */
function submitAuthForm(event: FormEvent<HTMLFormElement>, onSubmit?: () => void): void {
  event.preventDefault()
  onSubmit?.()
}

/** Centered auth shell with Enter-to-submit `<form>` and restrained ambient background. */
export function ConsoleAuthForm(props: IConsoleAuthFormProps) {
  /** Whether ambient motion is allowed (`false` under reduced motion or hidden tab). */
  const [ambientActive, setAmbientActive] = useState(
    () => !prefersReducedMotion() && (typeof document === 'undefined' || !document.hidden)
  )

  useEffect(() => new AmbientVisibilityWatcher(setAmbientActive).attach(), [])

  return (
    <div {...(props.attrs as object)} style={props.style} className="ts-auth-page">
      <div
        className="ts-auth-ambient"
        data-ambient-active={ambientActive ? 'true' : 'false'}
        aria-hidden="true"
        style={{
          backgroundImage:
            'radial-gradient(circle at 24% 28%, color-mix(in oklch, var(--primary) 16%, transparent) 0%, transparent 45%), linear-gradient(to right, color-mix(in oklch, var(--border) 35%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in oklch, var(--border) 35%, transparent) 1px, transparent 1px)',
          backgroundSize: '100% 100%, 32px 32px, 32px 32px'
        }}
      />
      <div className="ts-auth-box">
        <form onSubmit={(e) => submitAuthForm(e, props.onSubmit)} noValidate>
          {props.children}
        </form>
      </div>
    </div>
  )
}
