/** Thin leaf action button/link (`console-action-btn`): intrinsic button or anchor, zero hooks. */
import { definePart } from '@migaia/part-host'
import { buildActionBtnAttrs, type IActionBtnProps } from '../helpers/action-btn-props.ts'

export default definePart({
  component: 'ConsoleActionBtn',
  escape: {
    reason:
      'renders the native button or, with an href, the native link the console forms submit and navigate with',
    kind: 'primitive'
  },
  props: {
    label: 'string',
    variant: 'string',
    size: 'string',
    type: 'string',
    form: 'string',
    href: 'string',
    target: 'string',
    disabled: 'boolean',
    title: 'string',
    ariaLabel: 'string',
    ariaBusy: 'boolean',
    ariaPressed: 'boolean',
    tabIndex: 'number',
    testId: 'string'
  },
  events: ['press'],
  eventPayloads: { press: { type: 'shape', fields: {} } }
})

/** Pure intrinsic `<button>` or `<a>` leaf with zero hooks and zero literal text. */
export function ConsoleActionBtn(p: IActionBtnProps) {
  const shared = buildActionBtnAttrs(p)
  const relVal = p.target === '_blank' ? 'noreferrer' : undefined
  const btnType = p.type === 'submit' ? 'submit' : 'button'
  if (p.href && !p.disabled) {
    return (
      <a {...shared} href={p.href} target={p.target} rel={relVal}>
        {p.label}
      </a>
    )
  }
  return (
    <button
      {...shared}
      type={btnType}
      form={p.form}
      disabled={p.disabled}
      aria-busy={p.ariaBusy || undefined}
      onClick={() => p.onPress?.()}
    >
      {p.label}
    </button>
  )
}
