import type { FormEvent, ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'

/** Props accepted by the stateless `OrderForm` container part. */
type IOrderFormProps = {
  readonly title?: string
  readonly testId?: string
  readonly onSubmit?: () => void
  readonly children?: ReactNode
} & IRootProps

/** Handles native form submission without a full-page reload. */
function handleFormSubmit(event: FormEvent<HTMLFormElement>, onSubmit?: () => void): void {
  event.preventDefault()
  onSubmit?.()
}

/** Stateless localized order form shell composed from fine-grained metadata fields in page JSON. */
export function OrderForm(props: IOrderFormProps) {
  return (
    <form
      {...(props.attrs as object)}
      data-testid={props.testId ?? 'order-form'}
      style={props.style}
      onSubmit={(event) => handleFormSubmit(event, props.onSubmit)}
      className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 text-card-foreground"
    >
      <h3 hidden={!props.title} className="text-base font-semibold">
        {props.title}
      </h3>
      {props.children}
    </form>
  )
}

export default definePart({
  component: 'OrderForm',
  escape: {
    reason: 'renders the native form and stops the browser submit navigation before firing submit',
    kind: 'primitive'
  },
  container: true,
  editor: {
    title: { zh: '订单录入表单', en: 'Order Form' },
    description: {
      zh: '用于承载客户订单字段与操作按钮的表单容器',
      en: 'Form container hosting order draft fields and actions'
    },
    category: { zh: '表单', en: 'Forms' },
    examples: [{ title: { zh: '订单草稿', en: 'Order Draft' }, testId: 'order-form' }]
  },
  props: {
    title: 'string',
    testId: 'string'
  },
  events: ['submit'],
  eventPayloads: { submit: { type: 'shape', fields: {} } }
})
