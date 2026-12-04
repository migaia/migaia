/**
 * Shared shadcn Input part (`shadcn:input`) emitting `change` and `blur` (string) and `submit`
 * (Enter key).
 */
import { Input } from '../../ui/input.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnInput`. */
type IShadcnInputProps = {
  /** Element id, so a label with a matching `htmlFor` focuses the control. */
  readonly id?: string
  readonly value?: string
  readonly placeholder?: string
  readonly type?: string
  readonly disabled?: boolean
  readonly readOnly?: boolean
  readonly testId?: string
  readonly onChange?: (value: string) => void
  readonly onSubmit?: () => void
  readonly onBlur?: (value: string) => void
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnInput',
  marker: 'attrs',
  props: {
    value: 'string',
    placeholder: 'string',
    type: { type: 'string', options: ['text', 'number', 'password', 'email', 'search', 'url'] },
    disabled: 'boolean',
    readOnly: 'boolean',
    testId: 'string',
    id: 'string'
  },
  events: ['change', 'submit', 'blur'],
  eventPayloads: { change: { type: 'string' }, blur: { type: 'string' } },
  editor: {
    category: 'form',
    title: { zh: '输入框', en: 'Input' },
    label: 'Input',
    description: {
      zh: '单行文本输入控件',
      en: 'Single-line text input emitting change, submit and blur events.'
    },
    examples: [
      { placeholder: { zh: '搜索…', en: 'Search...' } },
      {
        value: 'Ada',
        type: 'text',
        disabled: true,
        readOnly: true,
        testId: 'shadcn-input',
        id: 'name'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn single-line input: string values on `change` and `blur`, `submit` on Enter. */
export function ShadcnInput(props: IShadcnInputProps) {
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined
  return (
    <Input
      {...(props.attrs as object)}
      {...testAttr}
      style={props.style}
      {...(props.id === undefined ? undefined : { id: props.id })}
      type={props.type}
      value={props.value ?? ''}
      placeholder={props.placeholder}
      disabled={props.disabled}
      readOnly={props.readOnly}
      onChange={(e) => props.onChange?.(e.target.value)}
      onBlur={(e) => props.onBlur?.(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') props.onSubmit?.()
      }}
      className={props.className}
    />
  )
}
