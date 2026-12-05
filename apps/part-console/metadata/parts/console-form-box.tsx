/** Thin leaf form element (`console-form-box`): prevents default submit and fires `submit`. */
import type { FormEvent, ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'

/** Props accepted by `ConsoleFormBox`. */
type IConsoleFormBoxProps = {
  readonly formId?: string
  readonly className?: string
  readonly onSubmit?: () => void
  readonly children?: ReactNode
} & IRootProps

/** Prevents default browser navigation and forwards submit to `onSubmit`. */
function handleFormSubmit(event: FormEvent<HTMLFormElement>, onSubmit?: () => void): void {
  event.preventDefault()
  onSubmit?.()
}

export default definePart({
  component: 'ConsoleFormBox',
  escape: {
    reason: 'renders the native form and stops the browser submit navigation before firing submit',
    kind: 'primitive'
  },
  container: true,
  props: { formId: 'string', className: 'string' },
  events: ['submit'],
  eventPayloads: { submit: { type: 'shape', fields: {} } }
})

/** Pure intrinsic `<form>` leaf with zero hooks and zero literal text. */
export function ConsoleFormBox(props: IConsoleFormBoxProps) {
  return (
    <form
      {...(props.attrs as object)}
      id={props.formId}
      className={props.className}
      style={props.style}
      noValidate
      onSubmit={(e) => handleFormSubmit(e, props.onSubmit)}
    >
      {props.children}
    </form>
  )
}
