/**
 * Shadcn tab panel part (`shadcn:tabs-content`): shows the nodes metadata composes inside it while
 * the enclosing `shadcn:tabs` has its `value`.
 */
import type { ReactNode } from 'react'
import { TabsContent } from '../../ui/tabs.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnTabsContent`. */
type IShadcnTabsContentProps = {
  readonly value?: string
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Tabs content', kind: 'third-party' },
  library: 'shadcn',
  styles: ['shadcn:line-tabs'],
  component: 'ShadcnTabsContent',
  container: true,
  props: { value: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:tabs', props: { defaultValue: 'overview' } }] },
    category: 'disclosure',
    title: { zh: '标签面板', en: 'Tab panel' },
    label: 'Tab panel',
    description: {
      zh: '标签页当前值等于其取值时显示的面板',
      en: 'Panel shown while the tabs value equals its value.'
    },
    examples: [{ value: 'overview', className: 'pt-2', testId: 'shadcn-tabs-content' }],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Radix tab panel around the nodes metadata composes. */
export function ShadcnTabsContent(props: IShadcnTabsContentProps) {
  return (
    <TabsContent
      value={props.value ?? ''}
      className={props.className}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.children}
    </TabsContent>
  )
}
