/** Prop type and DOM attribute builder for the console action button leaf part. */
import { defineHelper, type IRootProps } from '@migaia/part-host'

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
  /** Pressed state of a toggle button, such as the selected tab of a tab row. */
  readonly ariaPressed?: boolean
  readonly tabIndex?: number
  readonly testId?: string
  readonly onPress?: () => void
} & IRootProps

/** Console button classes per variant; an unknown variant renders the plain button class. */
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
    'aria-pressed': p.ariaPressed,
    'data-testid': p.testId,
    'data-variant': dataVariant
  }
}

export default defineHelper({})
