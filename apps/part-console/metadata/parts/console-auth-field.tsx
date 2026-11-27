/** Thin leaf form field (`console-auth-field`): 1 library component (`TianshuFormField`), 0 hooks. */
import { definePart, type IRootProps } from '@migaia/part-host'
import { TianshuFormField } from '@migaia/part-plugin-shadcn'

/** Props accepted by `ConsoleAuthField`. */
type IConsoleAuthFieldProps = {
  readonly fieldId?: string
  readonly label?: string
  readonly help?: string
  readonly type?: string
  readonly placeholder?: string
  readonly value?: string
  readonly error?: string
  readonly disabled?: boolean
  readonly mono?: boolean
  readonly onChange?: (value: string) => void
} & IRootProps

export default definePart({
  component: 'ConsoleAuthField',
  props: {
    fieldId: 'string', label: 'string', help: 'string', type: 'string',
    placeholder: 'string', value: 'string', error: 'string', disabled: 'boolean', mono: 'boolean'
  },
  events: ['change'],
  eventPayloads: { change: 'string' }
})

/** Pure field wrapper with red inline validation, `aria-invalid`, and `aria-describedby`. */
export function ConsoleAuthField(props: IConsoleAuthFieldProps) {
  const inputId = props.fieldId || undefined
  const errorId = inputId ? `${inputId}-error` : undefined
  const errorText = (props.error ?? '').trim()
  const invalid = errorText !== ''
  const inputClass = props.mono ? 'ts-input ts-mono' : 'ts-input'
  const inputType = props.type ?? 'text'
  const fieldError = invalid ? errorText : undefined
  const ariaInvalid = invalid ? 'true' : undefined
  const ariaDesc = invalid ? errorId : undefined
  return (
    <div {...(props.attrs as object)} style={{ marginBottom: '16px', ...props.style }}>
      <TianshuFormField label={props.label ?? ''} help={props.help} htmlFor={inputId} error={fieldError} errorId={errorId}>
        <input
          id={inputId}
          data-field-id={props.fieldId}
          type={inputType}
          className={inputClass}
          placeholder={props.placeholder}
          value={props.value ?? ''}
          disabled={props.disabled}
          aria-invalid={ariaInvalid}
          aria-describedby={ariaDesc}
          onChange={(e) => props.onChange?.(e.target.value)}
        />
      </TianshuFormField>
    </div>
  )
}
