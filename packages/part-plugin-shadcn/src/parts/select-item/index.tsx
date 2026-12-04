/**
 * Shadcn select option part (`shadcn:select-item`): one option of the enclosing `shadcn:select`.
 * Choosing it makes its non-empty `value` the select value.
 */
import { SelectItem } from '../../ui/select.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnSelectItem`. */
type IShadcnSelectItemProps = {
  readonly value?: string
  readonly text?: string
  readonly disabled?: boolean
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Select item', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnSelectItem',
  props: {
    value: 'string',
    text: 'string',
    disabled: 'boolean',
    className: 'string',
    testId: 'string'
  },
  events: [],
  editor: {
    preview: {
      parents: [
        { part: 'shadcn:select', props: { value: 'medium' } },
        { part: 'shadcn:select-content' }
      ]
    },
    category: 'form',
    title: { zh: '选项', en: 'Select item' },
    label: 'Select item',
    description: {
      zh: '选项列表中的一项，取值不能为空',
      en: 'One option; its value must not be empty.'
    },
    examples: [
      {
        value: 'medium',
        text: { zh: '中', en: 'Medium' },
        disabled: false,
        className: 'py-1.5',
        testId: 'shadcn-select-item'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Radix select item showing `text`. */
export function ShadcnSelectItem(props: IShadcnSelectItemProps) {
  return (
    <SelectItem
      value={props.value ?? ''}
      disabled={props.disabled}
      className={props.className}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.text}
    </SelectItem>
  )
}
