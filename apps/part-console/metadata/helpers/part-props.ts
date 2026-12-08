/** Prop types and DOM attribute builders for the console form field leaf parts. */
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

/** Props accepted by `ConsoleFilePicker`. */
export type IFilePickerProps = {
  readonly fieldId?: string
  readonly label?: string
  readonly help?: string
  /** Native `accept` filter, e.g. `image/*`; empty accepts any file. */
  readonly accept?: string
  readonly error?: string
  readonly disabled?: boolean
  readonly required?: boolean
  /** Receives the chosen `File`, or `null` when the choice is cleared. */
  readonly onChange?: (file: File | null) => void
} & IRootProps

/**
 * Builds the native file `<input>` props for `ConsoleFilePicker`; the input stays uncontrolled
 * because browsers own its value, and its change forwards the first chosen file or `null`.
 */
export function buildFileInputProps(p: IFilePickerProps, invalid: boolean, errorId?: string) {
  return {
    id: p.fieldId || undefined,
    'data-field-id': p.fieldId,
    type: 'file',
    className: 'ts-input',
    accept: p.accept || undefined,
    disabled: p.disabled,
    required: p.required,
    'aria-required': p.required || undefined,
    'aria-invalid': invalid || undefined,
    'aria-describedby': invalid ? errorId : undefined,
    onChange: (e: { readonly target: { readonly files: FileList | null } }) =>
      p.onChange?.(e.target.files?.[0] ?? null)
  }
}

export default defineHelper({})
