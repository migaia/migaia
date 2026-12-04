/**
 * Shadcn radio card part (`shadcn:radio-card`): one option of the enclosing `shadcn:radio-group`
 * drawn as a card. Metadata composes its content, such as a title and a description. Picking it
 * makes its `value` the group value; the group reports `change`. The checked card carries
 * `data-state="checked"` and `aria-checked="true"` for styling and assistive technology.
 */
import type { ReactNode } from 'react'
import * as RadioPrimitive from '@radix-ui/react-radio-group'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnRadioCard`. */
type IShadcnRadioCardProps = {
  readonly value?: string
  readonly disabled?: boolean
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnRadioCard',
  container: true,
  props: {
    value: 'string',
    disabled: 'boolean',
    className: 'string',
    testId: 'string'
  },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:radio-group', props: { value: 'standard' } }] },
    category: 'form',
    title: { zh: '单选卡片', en: 'Radio card' },
    label: 'Radio card',
    description: {
      zh: '单选组中以卡片呈现的一个选项，内容由元数据组合',
      en: 'One option of shadcn:radio-group drawn as a card; metadata composes its content.'
    },
    examples: [
      {
        value: 'standard',
        disabled: false,
        className: 'rounded-lg border p-4',
        testId: 'shadcn-radio-card'
      }
    ]
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Radix radio item showing the composed children as a selectable card. */
export function ShadcnRadioCard(props: IShadcnRadioCardProps) {
  return (
    <RadioPrimitive.Item
      data-slot="radio-card"
      value={props.value ?? ''}
      disabled={props.disabled}
      className={`grid text-left disabled:cursor-not-allowed disabled:opacity-50 ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.children}
    </RadioPrimitive.Item>
  )
}
