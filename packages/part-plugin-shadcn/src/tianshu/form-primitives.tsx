import { useId, type ReactElement, type ReactNode } from 'react'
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

/** Normative form field enforcing visible `<label>` above every control with inline error support. */
export function TianshuFormField(props: ITianshuFormFieldProps): ReactElement {
  const generatedErrorId = useId()
  const resolvedErrorId = props.errorId ?? generatedErrorId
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
