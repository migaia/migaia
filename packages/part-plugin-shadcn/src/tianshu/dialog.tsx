import { useEffect, useId, type ReactElement, type ReactNode } from 'react'
import { cn } from '../lib/utils.ts'
import type { ITianshuPresetCard } from './types.ts'

/** Props for `TianshuAlert`. */
export type ITianshuAlertProps = {
  readonly lead: string
  readonly message: ReactNode
  readonly tone?: 'danger' | 'warn' | 'info'
  readonly role?: 'alert' | 'status'
  readonly className?: string
}

/** Normative in-form alert box: danger-tinted border & background, bold lead, plain explanation. */
export function TianshuAlert(props: ITianshuAlertProps): ReactElement {
  /** Semantic tone class suffix. */
  const tone = props.tone ?? 'danger'
  return (
    <div
      role={props.role ?? 'alert'}
      className={cn(
        'ts-alert',
        tone === 'warn' ? 'ts-alert-warn' : undefined,
        tone === 'info' ? 'ts-alert-info' : undefined,
        props.className
      )}
    >
      <b>{props.lead}</b>
      <span>{props.message}</span>
    </div>
  )
}

/** Props for `TianshuFormField`. */
export type ITianshuFormFieldProps = {
  readonly label: string
  readonly htmlFor?: string
  readonly help?: ReactNode
  readonly error?: ReactNode
  readonly errorId?: string
  readonly children?: ReactNode
  readonly className?: string
}

/**
 * Normative form field enforcing a visible `<label>` above every control with an 8px gap,
 * danger-colored inline validation message underneath (`error`), and `data-invalid` border cue.
 */
export function TianshuFormField(props: ITianshuFormFieldProps): ReactElement {
  /** Generated fallback id so callers can point `aria-describedby` at the inline error element. */
  const generatedErrorId = useId()
  /** Effective id attribute on the inline error element. */
  const resolvedErrorId = props.errorId ?? generatedErrorId
  /** Whether the field currently carries a validation error. */
  const invalid = props.error !== undefined && props.error !== '' && props.error !== false

  if (props.htmlFor !== undefined) {
    return (
      <div className={cn('ts-field', props.className)} data-invalid={invalid ? 'true' : undefined}>
        <label htmlFor={props.htmlFor} className="ts-label">
          {props.label}
        </label>
        {props.children}
        {props.help !== undefined ? <span className="ts-help">{props.help}</span> : null}
        {invalid ? (
          <span id={resolvedErrorId} className="ts-field-error" role="alert">
            {props.error}
          </span>
        ) : null}
      </div>
    )
  }
  return (
    <label className={cn('ts-field', props.className)} data-invalid={invalid ? 'true' : undefined}>
      <span className="ts-label">{props.label}</span>
      {props.children}
      {props.help !== undefined ? <span className="ts-help">{props.help}</span> : null}
      {invalid ? (
        <span id={resolvedErrorId} className="ts-field-error" role="alert">
          {props.error}
        </span>
      ) : null}
    </label>
  )
}

/** Props for `TianshuPresetCards`. */
export type ITianshuPresetCardsProps = {
  readonly items: readonly ITianshuPresetCard[]
  readonly value: string
  readonly onChange: (id: string) => void
  readonly ariaLabel?: string
  readonly className?: string
}

/** Normative three-column selectable preset card group used in Create/Copy Project dialogs. */
export function TianshuPresetCards(props: ITianshuPresetCardsProps): ReactElement {
  return (
    <div
      className={cn('ts-presets', props.className)}
      role="radiogroup"
      aria-label={props.ariaLabel}
    >
      {props.items.map((item) => {
        /** Whether this preset card is selected. */
        const active = item.id === props.value
        return (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={item.disabled}
            className={cn('ts-preset', active ? 'ts-preset-on' : undefined)}
            onClick={() => props.onChange(item.id)}
          >
            <b>{item.title}</b>
            {item.description !== undefined ? <small>{item.description}</small> : null}
          </button>
        )
      })}
    </div>
  )
}

/** Props for `TianshuDialog`. */
export type ITianshuDialogProps = {
  readonly open: boolean
  readonly title: string
  readonly description?: ReactNode
  readonly onClose?: () => void
  readonly closeOnScrim?: boolean
  readonly footer?: ReactNode
  readonly children?: ReactNode
  readonly className?: string
}

/** Subscribes to Escape-key presses to dismiss an open modal dialog. */
function subscribeEscapeClose(onClose: () => void): () => void {
  /** Window keydown handler delegating Escape to `onClose`. */
  const listener = {
    handleEvent(event: KeyboardEvent): void {
      if (event.key === 'Escape') onClose()
    }
  }
  window.addEventListener('keydown', listener)
  return () => window.removeEventListener('keydown', listener)
}

/**
 * Normative modal dialog (560px max width, 20px body field gap, hairline-separated footer) matching
 * the Tianshu Create Project reference screen.
 */
export function TianshuDialog(props: ITianshuDialogProps): ReactElement | null {
  /** Stable title id for `aria-labelledby`. */
  const titleId = useId()
  /** Escape-key dismissal handler when `onClose` is provided. */
  useEffect(() => {
    if (!props.open || props.onClose === undefined) return
    return subscribeEscapeClose(props.onClose)
  }, [props.open, props.onClose])

  if (!props.open) return null

  return (
    <div
      className="ts-scrim"
      onClick={(event) => {
        if (props.closeOnScrim !== false && event.target === event.currentTarget) {
          props.onClose?.()
        }
      }}
    >
      <div
        className={cn('ts-dialog', props.className)}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="ts-dialog-h">
          <h2 id={titleId}>{props.title}</h2>
          {props.description !== undefined ? <p>{props.description}</p> : null}
        </div>
        <div className="ts-dialog-b">{props.children}</div>
        {props.footer !== undefined ? <div className="ts-dialog-f">{props.footer}</div> : null}
      </div>
    </div>
  )
}
