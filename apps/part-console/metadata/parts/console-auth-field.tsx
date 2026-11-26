/**
 * Normative auth form field (`console-auth-field`) built on `TianshuFormField`: renders a visible
 * `<label>` above the input (8px gap), red inline validation message directly under the input,
 * danger border, `aria-invalid="true"`, and `aria-describedby` pointing at the error element.
 */
import { useId } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { TianshuFormField } from '@migaia/part-plugin-shadcn'

/** Props accepted by `ConsoleAuthField`. */
type IConsoleAuthFieldProps = {
  readonly fieldId?: string
  readonly label?: string
  readonly type?: string
  readonly placeholder?: string
  readonly value?: string
  readonly error?: string
  readonly onChange?: (value: string) => void
} & IRootProps

export default definePart({
  component: 'ConsoleAuthField',
  props: {
    fieldId: 'string',
    label: 'string',
    type: 'string',
    placeholder: 'string',
    value: 'string',
    error: 'string'
  },
  events: ['change'],
  eventPayloads: {
    change: 'string'
  }
})

/** Normative auth form field with red inline error, `aria-invalid`, and `aria-describedby`. */
export function ConsoleAuthField(props: IConsoleAuthFieldProps) {
  /** Stable input id for `<label htmlFor>`. */
  const generatedId = useId()
  const inputId = props.fieldId ? `auth-field-${props.fieldId}` : generatedId
  const errorId = `${inputId}-error`
  const errorText = (props.error ?? '').trim()
  const invalid = errorText !== ''
  const ariaInvalid = invalid ? 'true' : undefined
  const ariaDescribedBy = invalid ? errorId : undefined
  const inputType = props.type ?? 'text'
  const fieldError = invalid ? errorText : undefined

  return (
    <div style={{ marginBottom: '16px' }}>
      <TianshuFormField
        label={props.label ?? ''}
        htmlFor={inputId}
        error={fieldError}
        errorId={errorId}
      >
        <input
          id={inputId}
          data-field-id={props.fieldId}
          type={inputType}
          className="ts-input"
          placeholder={props.placeholder}
          value={props.value ?? ''}
          aria-invalid={ariaInvalid}
          aria-describedby={ariaDescribedBy}
          onChange={(e) => props.onChange?.(e.target.value)}
        />
      </TianshuFormField>
    </div>
  )
}
