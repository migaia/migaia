/** Shared prop types and attribute builders for thin console leaf parts. */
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

/** Props accepted by `ConsoleActionBtn`. */
export type IActionBtnProps = {
  readonly label?: string
  readonly variant?: string
  readonly size?: string
  readonly type?: string
  readonly form?: string
  readonly href?: string
  readonly target?: string
  readonly disabled?: boolean
  readonly title?: string
  readonly ariaLabel?: string
  readonly ariaBusy?: boolean
  readonly tabIndex?: number
  readonly testId?: string
  readonly onPress?: () => void
} & IRootProps

const VARIANT_CLASS: Readonly<Record<string, string>> = {
  primary: 'ts-btn ts-btn-primary',
  ghost: 'ts-btn ts-btn-ghost',
  danger: 'ts-btn ts-btn-danger',
  icon: 'ts-icon-btn',
  disclosure: 'ts-btn ts-btn-ghost ts-btn-sm ts-disclosure-btn'
}

/** Builds shared DOM attributes for `ConsoleActionBtn`. */
export function buildActionBtnAttrs(p: IActionBtnProps) {
  const base = VARIANT_CLASS[p.variant ?? ''] ?? 'ts-btn'
  const sized = p.size === 'sm' ? `${base} ts-btn-sm` : base
  const dataVariant =
    p.variant === 'primary' ? 'default' : p.variant === 'default' ? 'outline' : p.variant
  return {
    ...(p.attrs as object),
    className: p.className ? `${sized} ${p.className}` : sized,
    style: p.style,
    title: p.title,
    tabIndex: p.tabIndex,
    'aria-label': p.ariaLabel,
    'data-testid': p.testId,
    'data-variant': dataVariant
  }
}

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
