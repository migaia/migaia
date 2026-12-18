/**
 * Shadcn tab bar part (`shadcn:tabs-list`): the row that holds the tab triggers metadata composes
 * inside it, usually through a template over the tab entries.
 */
import type { ReactNode } from 'react'
import { TabsList } from '../../ui/tabs.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnTabsList`. */
type IShadcnTabsListProps = {
  readonly variant?: 'default' | 'line'
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Tabs list', kind: 'third-party' },
  library: 'shadcn',
  styles: ['shadcn:line-tabs'],
  component: 'ShadcnTabsList',
  container: true,
  props: {
    variant: {
      type: 'string',
      options: ['default', 'line'],
      optionLabels: {
        default: { zh: '默认', en: 'Default' },
        line: { zh: '下划线', en: 'Line' }
      }
    },
    className: 'string',
    testId: 'string'
  },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:tabs', props: { defaultValue: 'overview' } }] },
    category: 'disclosure',
    title: { zh: '标签栏', en: 'Tab list' },
    label: 'Tab list',
    description: {
      zh: '放置标签的横栏，放在 shadcn:tabs 内',
      en: 'Row holding the tab triggers; place it inside shadcn:tabs.'
    },
    examples: [{ variant: 'line', className: 'flex w-full', testId: 'shadcn-tabs-list' }],
    dropConstraints: { accepts: ['shadcn:tabs-trigger'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Radix tab list around the triggers metadata composes. */
export function ShadcnTabsList(props: IShadcnTabsListProps) {
  return (
    <TabsList
      variant={props.variant ?? 'default'}
      className={props.className ?? 'flex w-full'}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.children}
    </TabsList>
  )
}
