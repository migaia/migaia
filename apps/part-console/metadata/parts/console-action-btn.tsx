/** Thin leaf action button/link (`console-action-btn`): intrinsic button or anchor, zero hooks. */
import { definePart, type IRootProps } from '@migaia/part-host'

type IConsoleActionBtnProps = {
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

function resolveBtnClass(variant?: string, size?: string): string {
  const base =
    variant === 'primary' ? 'ts-btn ts-btn-primary'
    : variant === 'ghost' ? 'ts-btn ts-btn-ghost'
    : variant === 'danger' ? 'ts-btn ts-btn-danger'
    : variant === 'icon' ? 'ts-icon-btn'
    : variant === 'disclosure' ? 'ts-btn ts-btn-ghost ts-btn-sm ts-disclosure-btn'
    : 'ts-btn'
  return size === 'sm' ? `${base} ts-btn-sm` : base
}

export default definePart({
  component: 'ConsoleActionBtn',
  props: {
    label: 'string', variant: 'string', size: 'string', type: 'string', form: 'string',
    href: 'string', target: 'string', disabled: 'boolean', title: 'string', ariaLabel: 'string', ariaBusy: 'boolean', tabIndex: 'number', testId: 'string'
  },
  events: ['press'],
  eventPayloads: { press: { type: 'shape', fields: {} } }
})

/** Pure intrinsic `<button>` or `<a>` leaf with zero hooks and zero literal text. */
export function ConsoleActionBtn(props: IConsoleActionBtnProps) {
  const cls = props.className
    ? `${resolveBtnClass(props.variant, props.size)} ${props.className}`
    : resolveBtnClass(props.variant, props.size)
  const btnType = props.type === 'submit' ? 'submit' : 'button'
  const relVal = props.target === '_blank' ? 'noreferrer' : undefined
  const dataVariant =
    props.variant === 'primary' ? 'default' : props.variant === 'default' ? 'outline' : props.variant
  if (props.href && !props.disabled) {
    return (
      <a {...(props.attrs as object)} className={cls} style={props.style} href={props.href} target={props.target} rel={relVal} title={props.title} tabIndex={props.tabIndex} aria-label={props.ariaLabel} data-testid={props.testId} data-variant={dataVariant}>
        {props.label}
      </a>
    )
  }
  return (
    <button {...(props.attrs as object)} type={btnType} form={props.form} className={cls} style={props.style} disabled={props.disabled} title={props.title} tabIndex={props.tabIndex} aria-label={props.ariaLabel} aria-busy={props.ariaBusy || undefined} data-testid={props.testId} data-variant={dataVariant} onClick={() => props.onPress?.()}>
      {props.label}
    </button>
  )
}
