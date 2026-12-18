/**
 * Shared shadcn Tabs root part (`shadcn:tabs`): holds the selected tab value. Metadata composes
 * `shadcn:tabs-list` with one `shadcn:tabs-trigger` per entry (through a template) and one
 * `shadcn:tabs-content` per panel inside it.
 */
import type { ReactNode } from 'react'
import { Tabs } from '../../ui/tabs.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnTabs`. */
type IShadcnTabsProps = {
  readonly value?: string
  readonly defaultValue?: string
  readonly testId?: string
  readonly children?: ReactNode
  readonly onChange?: (value: string) => void
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Tabs', kind: 'third-party' },
  library: 'shadcn',
  styles: ['shadcn:line-tabs'],
  component: 'ShadcnTabs',
  container: true,
  props: { value: 'string', defaultValue: 'string', className: 'string', testId: 'string' },
  events: ['change'],
  eventPayloads: { change: { type: 'string' } },
  editor: {
    category: 'disclosure',
    title: { zh: '标签页', en: 'Tabs' },
    label: 'Tabs',
    description: {
      zh: '标签页根节点；标签栏、标签与面板由 shadcn:tabs-* 组合',
      en: 'Tabs root; compose its list, triggers and panels from shadcn:tabs-* parts.'
    },
    examples: [
      { value: 'overview', defaultValue: 'overview', className: 'w-full', testId: 'shadcn-tabs' }
    ],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Radix Tabs root that reports the selected value on `change`. */
export function ShadcnTabs(props: IShadcnTabsProps) {
  return (
    <Tabs
      value={props.value}
      defaultValue={props.defaultValue}
      onValueChange={(next) => props.onChange?.(next)}
      className={props.className ?? 'w-full'}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.children}
    </Tabs>
  )
}
