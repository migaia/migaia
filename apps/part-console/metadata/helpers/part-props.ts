/** Prop type and DOM attribute builder for the console auth field leaf part. */
import { defineHelper, type IRootProps } from '@migaia/part-host'

/** Props accepted by `ConsoleAuthField`. */
export type IAuthFieldProps = {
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

/** Builds `<input>` DOM props for `ConsoleAuthField`. */
export function buildAuthInputProps(
  p: IAuthFieldProps,
  id: string | undefined,
  invalid: boolean,
  errorId: string | undefined
) {
  return {
    id,
    'data-field-id': p.fieldId,
    type: p.type ?? 'text',
    className: p.mono ? 'ts-input ts-mono' : 'ts-input',
    placeholder: p.placeholder,
    value: p.value ?? '',
    disabled: p.disabled,
    tabIndex: p.tabIndex,
    autoComplete: p.autoComplete,
    required: p.required,
    autoFocus: p.autoFocus,
    'aria-required': p.required || undefined,
    'aria-invalid': invalid || undefined,
    'aria-describedby': invalid ? errorId : undefined
  }
}

export default defineHelper({})
