/**
 * Field error message part (`shadcn:field-error`): the element a control's `aria-describedby`
 * points at. Bind `message` to `{ "$field": "<name>", "select": "error" }` and `errorId` to `{ ...,
 * "select": "errorId" }`.
 */
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnFieldError`. */
type IShadcnFieldErrorProps = {
  readonly message?: string
  readonly errorId?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnFieldError',
  props: {
    message: 'string',
    errorId: 'string',
    testId: 'string'
  },
  events: [],
  editor: {
    category: 'form',
    title: { zh: '字段错误', en: 'Field Error' },
    label: 'Field error',
    description: {
      zh: '展示表单字段校验错误信息的提示',
      en: 'Validation message referenced by the control aria-describedby; hidden while valid.'
    },
    examples: [
      {
        message: {
          zh: '商品名称至少需要 2 个字符',
          en: 'Product name must be at least 2 characters'
        }
      },
      { errorId: 'email-error', testId: 'shadcn-field-error' }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Renders the current validation message with the id the control's `aria-describedby` references. */
export function ShadcnFieldError(props: IShadcnFieldErrorProps) {
  if (!props.message) return null
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined
  return (
    <p
      {...(props.attrs as object)}
      {...testAttr}
      id={props.errorId}
      style={props.style}
      className={`text-xs font-medium text-destructive ${props.className ?? ''}`}
    >
      {props.message}
    </p>
  )
}
