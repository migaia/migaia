/**
 * Normative split auth shell (`console-auth-form`) composed from `TianshuAuthSplit`,
 * `TianshuAlert`, and the registered `@migaia/part-plugin-graphics` shader material library
 * (`GraphicsStarField`, `GraphicsPivotGlow`, `GraphicsRadialMap`, `GraphicsTrail`) — zero inline
 * GLSL and zero page-level scroll across 1280–1920 widths.
 */
import { useEffect, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  GraphicsPivotGlow,
  GraphicsRadialMap,
  GraphicsStarField,
  GraphicsTrail
} from '@migaia/part-plugin-graphics'
import { TianshuAlert, TianshuAuthSplit } from '@migaia/part-plugin-shadcn'
import { tConsole } from '../messages/console.ts'

/** Props accepted by `ConsoleAuthForm`. */
type IConsoleAuthFormProps = {
  readonly title?: string
  readonly subtitle?: string
  readonly locale?: string
  readonly theme?: string
  readonly errorMessage?: string
  readonly onSubmit?: () => void
  readonly children?: ReactNode
} & IRootProps

/** Returns true when the user prefers reduced motion. */
function prefersReducedMotion(): boolean {
  if (typeof globalThis.matchMedia !== 'function') return false
  return globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Tracks document visibility to pause ambient shader motion when the tab is hidden. */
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

/** Shared absolute-fill style for layered graphics shader materials. */
const LAYER_FILL = {
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  pointerEvents: 'none'
} as const

/** Compact floating legend pill in the lower-left of the sign-in art column. */
const LEGEND_STYLE: CSSProperties = {
  position: 'absolute',
  left: 'var(--s8)',
  bottom: 'var(--s8)',
  zIndex: 2,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 'var(--s4)',
  padding: 'var(--s2) var(--s3)',
  border: '1px solid var(--line-soft)',
  borderRadius: 'var(--r-ctl)',
  background: 'color-mix(in oklch, var(--bg) 82%, transparent)',
  fontSize: '12px',
  color: 'var(--text-2)'
}

/** Inline flex style for each legend item. */
const LEGEND_ITEM_STYLE: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '6px'
}

export default definePart({
  component: 'ConsoleAuthForm',
  container: true,
  props: {
    title: 'string',
    subtitle: 'string',
    locale: 'string',
    theme: 'string',
    errorMessage: 'string'
  },
  events: ['submit'],
  eventPayloads: {
    submit: { type: 'shape', fields: {} }
  }
})

/** Normative split auth shell backed by `@migaia/part-plugin-graphics` material layers. */
export function ConsoleAuthForm(props: IConsoleAuthFormProps) {
  /** Active locale (`zh` or `en`). */
  const locale = props.locale === 'en' ? 'en' : 'zh'
  /** Whether ambient motion is allowed (`false` under reduced motion or hidden tab). */
  const [ambientActive, setAmbientActive] = useState(
    () => !prefersReducedMotion() && (typeof document === 'undefined' || !document.hidden)
  )
  /** Non-empty auth error message displayed inside the form via `TianshuAlert`. */
  const errorMessage = (props.errorMessage ?? '').trim()
  /** Stringified ambient active attribute value. */
  const ambientAttr = String(ambientActive)

  useEffect(() => new AmbientVisibilityWatcher(setAmbientActive).attach(), [])

  /** Composed shader material layers for the left ambient panel. */
  const webglArt = (
    <div style={{ position: 'absolute', inset: 0, background: 'var(--bg-rail)', overflow: 'hidden' }}>
      <GraphicsRadialMap testId="signin-webgl-art" rings={4} nodes={7} edges={7} height={900} animate={ambientActive} style={LAYER_FILL} />
      <GraphicsTrail speed={ambientActive ? 1 : 0} showHuman={true} animate={ambientActive} style={{ ...LAYER_FILL, opacity: 0.9 }} />
      <GraphicsPivotGlow x={0.5} y={0.46} radius={0.38} intensity={0.35} style={{ ...LAYER_FILL, opacity: 0.16 }} />
      <GraphicsStarField density={36} depth={0.6} twinkle={0.3} animate={ambientActive} style={{ ...LAYER_FILL, opacity: 0.08 }} />
      <div style={LEGEND_STYLE} data-testid="signin-art-legend">
        <span style={LEGEND_ITEM_STYLE}><span className="ts-dot ts-dot-acc" />{tConsole(locale, 'auth.legendAgent')}</span>
        <span style={LEGEND_ITEM_STYLE}><span className="ts-dot" style={{ background: 'var(--indigo)' }} />{tConsole(locale, 'auth.legendHuman')}</span>
      </div>
    </div>
  )

  return (
    <div
      {...(props.attrs as object)}
      style={{ height: '100dvh', maxHeight: '100dvh', overflow: 'hidden', ...props.style }}
      data-ambient-active={ambientAttr}
    >
      <TianshuAuthSplit
        brandTitle={tConsole(locale, 'app.title')}
        title={props.title ?? tConsole(locale, 'auth.loginTitle')}
        subtitle={props.subtitle ?? tConsole(locale, 'auth.loginSubtitle')}
        art={webglArt}
      >
        <form
          style={{ display: 'grid', gap: 'var(--s4)' }}
          onSubmit={(e) => submitAuthForm(e, props.onSubmit)}
          noValidate
        >
          {errorMessage !== '' ? (
            <div data-testid="auth-error-alert">
              <TianshuAlert lead={tConsole(locale, 'auth.alertLead')} message={errorMessage} />
            </div>
          ) : null}
          {props.children}
        </form>
      </TianshuAuthSplit>
    </div>
  )
}
