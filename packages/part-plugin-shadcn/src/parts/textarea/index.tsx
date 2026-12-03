/** Shared shadcn Textarea part (`shadcn:textarea`) emitting string values on `change`. */
import { Textarea } from '../../ui/textarea.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnTextarea`. */
type IShadcnTextareaProps = {
  readonly value?: string
  readonly placeholder?: string
  readonly rows?: number
  readonly disabled?: boolean
  readonly readOnly?: boolean
  readonly testId?: string
  readonly onChange?: (value: string) => void
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnTextarea',
  marker: 'attrs',
  props: {
    value: 'string',
    placeholder: 'string',
    rows: 'number',
    disabled: 'boolean',
    readOnly: 'boolean',
    testId: 'string'
  },
  events: ['change'],
  eventPayloads: { change: { type: 'string' } },
  editor: {
    category: 'form',
    title: { zh: '多行文本', en: 'Textarea' },
    label: 'Textarea',
    description: {
      zh: '支持多行长文本输入的文本域',
      en: 'Multi-line text input emitting string values on change.'
    },
    examples: [
      { placeholder: { zh: '输入备注…', en: 'Enter notes...' }, rows: 3 },
      { value: 'value', disabled: true, readOnly: true, testId: 'shadcn-textarea' }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn multi-line textarea emitting string values on `change`. */
export function ShadcnTextarea(props: IShadcnTextareaProps) {
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined
  return (
    <Textarea
      {...(props.attrs as object)}
      {...testAttr}
      style={props.style}
      value={props.value ?? ''}
      placeholder={props.placeholder}
      rows={props.rows}
      disabled={props.disabled}
      readOnly={props.readOnly}
      onChange={(e) => props.onChange?.(e.target.value)}
      className={props.className}
    />
  )
}
