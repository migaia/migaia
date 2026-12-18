/**
 * Shadcn tab part (`shadcn:tabs-trigger`): one tab of a tab list. Selecting it makes its `value`
 * the value of the enclosing `shadcn:tabs`.
 */
import { TabsTrigger } from '../../ui/tabs.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnTabsTrigger`. */
type IShadcnTabsTriggerProps = {
  readonly value?: string
  readonly text?: string
  readonly disabled?: boolean
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Tabs trigger', kind: 'third-party' },
  library: 'shadcn',
  styles: ['shadcn:line-tabs'],
  component: 'ShadcnTabsTrigger',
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
        { part: 'shadcn:tabs', props: { defaultValue: 'overview' } },
        { part: 'shadcn:tabs-list' }
      ]
    },
    category: 'disclosure',
    title: { zh: '标签', en: 'Tab' },
    label: 'Tab',
    description: {
      zh: '标签栏中的一个标签，选中时成为标签页的当前值',
      en: 'One tab; selecting it makes its value the tabs value.'
    },
    examples: [
      {
        value: 'overview',
        text: { zh: '概览', en: 'Overview' },
        disabled: false,
        className: 'text-xs px-1.5',
        testId: 'shadcn-tabs-trigger'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Radix tab trigger showing `text`. */
export function ShadcnTabsTrigger(props: IShadcnTabsTriggerProps) {
  return (
    <TabsTrigger
      value={props.value ?? ''}
      disabled={props.disabled}
      className={props.className ?? 'text-xs px-1.5'}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.text}
    </TabsTrigger>
  )
}
