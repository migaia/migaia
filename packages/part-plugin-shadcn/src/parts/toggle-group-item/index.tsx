/**
 * Shadcn toggle option part (`shadcn:toggle-group-item`): one button of the enclosing
 * `shadcn:toggle-group`. Pressing it adds (or, in `single` mode, sets) its `value`.
 */
import { ToggleGroupItem } from '../../ui/toggle-group.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnToggleGroupItem`. */
type IShadcnToggleGroupItemProps = {
  readonly value?: string
  readonly text?: string
  readonly disabled?: boolean
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix ToggleGroup item', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnToggleGroupItem',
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
      parents: [{ part: 'shadcn:toggle-group', props: { type: 'single', value: 'left' } }]
    },
    category: 'form',
    title: { zh: '切换按钮', en: 'Toggle option' },
    label: 'Toggle option',
    description: {
      zh: '切换按钮组中的一个按钮',
      en: 'One button; place it inside shadcn:toggle-group.'
    },
    examples: [
      {
        value: 'left',
        text: { zh: '左对齐', en: 'Left' },
        disabled: false,
        className: 'px-3',
        testId: 'shadcn-toggle-group-item'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Radix toggle item showing `text`. */
export function ShadcnToggleGroupItem(props: IShadcnToggleGroupItemProps) {
  return (
    <ToggleGroupItem
      value={props.value ?? ''}
      disabled={props.disabled}
      className={props.className}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.text}
    </ToggleGroupItem>
  )
}
