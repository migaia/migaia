/** Shared shadcn Label part (`shadcn:label`) backed by Radix Label for accessible form controls. */
import type { ReactNode } from 'react'
import { Label } from '../../ui/label.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnLabel`. */
type IShadcnLabelProps = {
  readonly text?: string
  readonly htmlFor?: string
  readonly required?: boolean
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Label', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnLabel',
  marker: 'attrs',
  container: true,
  props: {
    text: 'string',
    htmlFor: 'string',
    required: 'boolean',
    testId: 'string'
  },
  events: [],
  editor: {
    category: 'form',
    title: { zh: '标签', en: 'Label' },
    label: 'Label',
    description: {
      zh: '与表单控件关联的字段标签',
      en: 'Accessible form field label linked via htmlFor with optional required marker.'
    },
    examples: [
      {
        testId: 'shadcn-label',
        text: { zh: '电子邮箱', en: 'Email address' },
        htmlFor: 'email',
        required: true
      }
    ],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn Radix Label rendering text, optional required indicator, and children. */
export function ShadcnLabel(props: IShadcnLabelProps) {
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  return (
    <Label
      htmlFor={props.htmlFor}
      className={props.className}
      style={props.style}
      {...(props.attrs as object)}
      {...testAttr}
    >
      {props.text}
      {props.required ? <span className="text-destructive">*</span> : null}
      {props.children}
    </Label>
  )
}
