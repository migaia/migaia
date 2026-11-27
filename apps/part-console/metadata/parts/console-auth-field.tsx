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
  readonly tabIndex?: number
  readonly autoComplete?: string
  readonly required?: boolean
  readonly autoFocus?: boolean
  readonly onChange?: (value: string) => void
} & IRootProps

export default definePart({
  component: 'ConsoleAuthField',
  props: {
    fieldId: 'string', label: 'string', help: 'string', type: 'string',
    placeholder: 'string', value: 'string', error: 'string', disabled: 'boolean', mono: 'boolean',
    tabIndex: 'number', autoComplete: 'string', required: 'boolean', autoFocus: 'boolean'
  },
  events: ['change'],
  eventPayloads: { change: 'string' }
})

/** Pure field wrapper with red inline validation, `aria-invalid`, `aria-describedby`, and `tabIndex`. */
export function ConsoleAuthField(props: IConsoleAuthFieldProps) {
  const inputId = props.fieldId || undefined
  const errorId = inputId ? `${inputId}-error` : undefined
  const errorText = (props.error ?? '').trim()
  const invalid = errorText !== ''
  const inputClass = props.mono ? 'ts-input ts-mono' : 'ts-input'
  return (
    <div {...(props.attrs as object)} className={props.className} style={{ marginBottom: '16px', ...props.style }}>
      <TianshuFormField label={props.label ?? ''} help={props.help} htmlFor={inputId} error={invalid ? errorText : undefined} errorId={errorId}>
        <input
          id={inputId}
          data-field-id={props.fieldId}
          type={props.type ?? 'text'}
          className={inputClass}
          placeholder={props.placeholder}
          value={props.value ?? ''}
          disabled={props.disabled}
          tabIndex={props.tabIndex}
          autoComplete={props.autoComplete}
          required={props.required}
          autoFocus={props.autoFocus}
          aria-required={props.required || undefined}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? errorId : undefined}
          onChange={(e) => props.onChange?.(e.target.value)}
        />
      </TianshuFormField>
    </div>
  )
}
