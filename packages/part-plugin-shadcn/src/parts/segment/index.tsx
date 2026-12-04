/**
 * Shadcn segment part (`shadcn:segment`): one toggle button inside a `shadcn:segmented` control. It
 * is pressed while the control's value equals its own `value`, and reports that value to the
 * control on every press, the active segment included.
 */
import { useContext } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { SegmentedScope } from '../../segmented-scope.ts'

/** Props accepted by `ShadcnSegment`. */
type IShadcnSegmentProps = {
  readonly value?: string
  readonly text?: string
  readonly disabled?: boolean
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnSegment',
  props: {
    value: 'string',
    text: 'string',
    disabled: 'boolean',
    className: 'string',
    testId: 'string'
  },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:segmented' }] },
    category: 'form',
    title: { zh: '分段', en: 'Segment' },
    label: 'Segment',
    description: {
      zh: '分段控件中的一个按钮，按下时把自己的值交给控件',
      en: 'One button of a segmented control; pressing it reports its value.'
    },
    examples: [
      {
        value: 'grid',
        text: { zh: '网格', en: 'Grid' },
        disabled: false,
        className: 'min-w-12',
        testId: 'shadcn-segment'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Toggle button pressed while the enclosing control holds its `value`. */
export function ShadcnSegment(props: IShadcnSegmentProps) {
  /** Enclosing control scope. */
  const scope = useContext(SegmentedScope)
  /** Value this segment stands for. */
  const value = props.value ?? ''
  /** Whether the control currently holds this segment's value. */
  const active = value !== '' && scope.value === value
  return (
    <button
      type="button"
      data-slot="segment"
      aria-pressed={active}
      disabled={props.disabled === true}
      className={props.className}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
      onClick={() => scope.pick(value)}
    >
      {props.text}
    </button>
  )
}
