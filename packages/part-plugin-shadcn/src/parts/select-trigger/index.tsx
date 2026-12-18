/**
 * Shadcn select trigger part (`shadcn:select-trigger`): the button that shows the chosen item, or
 * `placeholder` while the value is empty, and opens the list. It carries the attributes of the
 * enclosing `shadcn:select` node, such as the field id a label points at.
 */
import { useContext } from 'react'
import { SelectTrigger, SelectValue } from '../../ui/select.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { SelectRootAttrs } from '../../select-attrs.ts'
import { SelectState } from '../../select-state.ts'

/** Props accepted by `ShadcnSelectTrigger`. */
type IShadcnSelectTriggerProps = {
  /** Element id, so a label with a matching `htmlFor` focuses the control. */
  readonly id?: string
  readonly placeholder?: string
  readonly size?: 'default' | 'sm'
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Select trigger', kind: 'third-party' },
  library: 'shadcn',
  styles: ['shadcn:form'],
  component: 'ShadcnSelectTrigger',
  props: {
    placeholder: 'string',
    size: {
      type: 'string',
      options: ['default', 'sm'],
      optionLabels: { default: { zh: '默认', en: 'Default' }, sm: { zh: '小', en: 'Small' } }
    },
    className: 'string',
    testId: 'string',
    id: 'string'
  },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:select', props: { value: '' } }] },
    category: 'form',
    title: { zh: '选择触发器', en: 'Select trigger' },
    label: 'Select trigger',
    description: {
      zh: '显示当前选项并打开选项列表的按钮，值为空时显示占位文字',
      en: 'Button showing the chosen item, or the placeholder while empty.'
    },
    examples: [
      {
        placeholder: { zh: '请选择选项', en: 'Select option' },
        size: 'sm',
        className: 'w-40',
        testId: 'shadcn-select-trigger',
        id: 'status'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/**
 * Radix select trigger with the root attributes first and its own on top. While a value is chosen
 * it holds an empty label element that the chosen option fills; otherwise it shows the
 * placeholder.
 */
export function ShadcnSelectTrigger(props: IShadcnSelectTriggerProps) {
  /** Attributes of the enclosing select node. */
  const rootAttrs = useContext(SelectRootAttrs)
  /** State of the enclosing select; the chosen option writes its text into the label element. */
  const state = useContext(SelectState)
  return (
    <SelectTrigger
      size={props.size ?? 'default'}
      className={props.className}
      style={props.style}
      {...rootAttrs}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
      {...(props.id === undefined ? undefined : { id: props.id })}
    >
      <SelectValue placeholder={props.placeholder}>
        <span ref={state.setLabelNode} />
      </SelectValue>
    </SelectTrigger>
  )
}
