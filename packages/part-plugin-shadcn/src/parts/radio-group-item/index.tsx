/**
 * Shadcn radio option part (`shadcn:radio-group-item`): one labelled option of the enclosing
 * `shadcn:radio-group`. Picking it makes its `value` the group value.
 */
import { Circle } from 'lucide-react'
import * as RadioPrimitive from '@radix-ui/react-radio-group'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnRadioGroupItem`. */
type IShadcnRadioGroupItemProps = {
  readonly value?: string
  readonly text?: string
  readonly disabled?: boolean
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix RadioGroup item', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnRadioGroupItem',
  props: {
    value: 'string',
    text: 'string',
    disabled: 'boolean',
    className: 'string',
    testId: 'string'
  },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:radio-group', props: { value: 'standard' } }] },
    category: 'form',
    title: { zh: '单选项', en: 'Radio option' },
    label: 'Radio option',
    description: {
      zh: '单选组中的一个带文字的选项',
      en: 'One labelled option; place it inside shadcn:radio-group.'
    },
    examples: [
      {
        value: 'standard',
        text: { zh: '标准配送', en: 'Standard' },
        disabled: false,
        className: 'text-sm',
        testId: 'shadcn-radio-group-item'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Labelled Radix radio item showing `text` beside the radio. */
export function ShadcnRadioGroupItem(props: IShadcnRadioGroupItemProps) {
  return (
    <label
      className={`inline-flex cursor-pointer items-center gap-2 text-sm ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      <RadioPrimitive.Item
        value={props.value ?? ''}
        disabled={props.disabled}
        className="flex size-4 items-center justify-center rounded-full border border-input text-primary shadow-xs focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
      >
        <RadioPrimitive.Indicator className="flex items-center justify-center">
          <Circle className="size-2 fill-current" />
        </RadioPrimitive.Indicator>
      </RadioPrimitive.Item>
      {props.text}
    </label>
  )
}
