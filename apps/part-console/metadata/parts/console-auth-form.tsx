/**
 * Normative split sign-in / sign-up shell (`console-auth-form`) built on `TianshuAuthSplit` from
 * `@migaia/part-plugin-shadcn`: `1.1fr` ambient polar-star map art on the left, `1fr` centered
 * `380px` form column on the right, semantic Enter-to-submit `<form>`, and reduced-motion/hidden
 * tab ambient pause.
 */
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { TianshuAuthSplit } from '@migaia/part-plugin-shadcn'
import { tConsole } from '../messages/console.ts'

/** Props accepted by `ConsoleAuthForm`. */
type IConsoleAuthFormProps = {
  readonly title?: string
  readonly subtitle?: string
  readonly locale?: string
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
  props: {
    title: 'string',
    subtitle: 'string',
    locale: 'string'
  },
  events: ['submit'],
  eventPayloads: {
    submit: { type: 'shape', fields: {} }
  }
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

/** Normative split auth shell with Enter-to-submit `<form>` and ambient polar-star art. */
export function ConsoleAuthForm(props: IConsoleAuthFormProps) {
  /** Active locale (`zh` or `en`). */
  const locale = props.locale === 'en' ? 'en' : 'zh'
  /** Whether ambient motion is allowed (`false` under reduced motion or hidden tab). */
  const [ambientActive, setAmbientActive] = useState(
    () => !prefersReducedMotion() && (typeof document === 'undefined' || !document.hidden)
  )

  useEffect(() => new AmbientVisibilityWatcher(setAmbientActive).attach(), [])

  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      data-ambient-active={ambientActive ? 'true' : 'false'}
    >
      <TianshuAuthSplit
        brandTitle={tConsole(locale, 'app.title')}
        title={props.title ?? tConsole(locale, 'auth.loginTitle')}
        subtitle={props.subtitle ?? tConsole(locale, 'auth.loginSubtitle')}
      >
        <form
          className="ts-auth-form-body"
          onSubmit={(e) => submitAuthForm(e, props.onSubmit)}
          noValidate
        >
          {props.children}
        </form>
      </TianshuAuthSplit>
    </div>
  )
}
