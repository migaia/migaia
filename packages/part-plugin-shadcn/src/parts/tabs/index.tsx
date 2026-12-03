/**
 * Shared shadcn Tabs part (`shadcn:tabs`) backed by Radix Tabs with controlled tab items and
 * optional children.
 */
import type { ReactNode } from 'react'
import { Tabs, TabsList, TabsTrigger } from '../../ui/tabs.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'

/** Normalized tab trigger item shape. */
type ITabItem = {
  readonly value: string
  readonly label: string
}

/** Raw tab entry accepted in `items` or `tabs`. */
type IRawTabItem = string | ITabItem

/** Props accepted by `ShadcnTabs`. */
type IShadcnTabsProps = {
  readonly value?: string
  readonly items?: readonly IRawTabItem[]
  readonly tabs?: readonly IRawTabItem[]
  readonly variant?: 'default' | 'line'
  readonly testId?: string
  readonly children?: ReactNode
  readonly onChange?: (value: string) => void
} & IRootProps

/** Normalizes `items` or `tabs` entries into `{ value, label }` records in one O(n) pass. */
function normalizeTabItems(
  items: readonly IRawTabItem[] | undefined,
  tabs: readonly IRawTabItem[] | undefined
): readonly ITabItem[] {
  /** Source array preferring `items` over `tabs`. */
  const source = items ?? tabs
  /** Accumulated normalized tab entries. */
  const out: ITabItem[] = []
  if (!source) return out
  for (let i = 0; i < source.length; i += 1) {
    const entry = source[i]
    if (typeof entry === 'string') out.push({ value: entry, label: entry })
    else out.push({ value: entry.value, label: entry.label })
  }
  return out
}

export default definePart({
  escape: { reason: 'wraps Radix Tabs', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnTabs',
  container: true,
  props: {
    value: 'string',
    items: 'array',
    tabs: 'array',
    variant: {
      type: 'string',
      options: ['default', 'line'],
      optionLabels: {
        default: { zh: '默认', en: 'Default' },
        line: { zh: '下划线', en: 'Line' }
      }
    },
    testId: 'string'
  },
  events: ['change'],
  eventPayloads: { change: { type: 'string' } },
  editor: {
    category: 'disclosure',
    title: { zh: '标签页', en: 'Tabs' },
    label: 'Tabs',
    description: {
      zh: '受控选项卡切换栏与内容面板',
      en: 'Controlled tab bar with optional panel content.'
    },
    examples: [
      {
        value: { zh: '概览', en: 'Overview' },
        items: [
          { zh: '概览', en: 'Overview' },
          { zh: '详情', en: 'Details' }
        ]
      },
      { tabs: [], variant: 'default', testId: 'shadcn-tabs' }
    ],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/**
 * Shared shadcn controlled Tabs bar emitting active tab value on `change` and rendering optional
 * children.
 */
export function ShadcnTabs(props: IShadcnTabsProps) {
  /** Normalized tab definitions to display in the tab list. */
  const list = normalizeTabItems(props.items, props.tabs)
  /** Active tab value, defaulting to the first declared tab when unspecified. */
  const activeValue = props.value ?? list[0]?.value ?? ''
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined

  return (
    <Tabs
      value={activeValue}
      onValueChange={(next) => props.onChange?.(next)}
      className={props.className ?? 'w-full'}
      {...(props.attrs as object)}
      {...testAttr}
      style={props.style}
    >
      {list.length > 0 ? (
        <TabsList variant={props.variant ?? 'default'} className="flex w-full">
          {list.map((tab) => (
            <TabsTrigger key={tab.value} value={tab.value} className="text-xs px-1.5">
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>
      ) : null}
      {props.children}
    </Tabs>
  )
}
