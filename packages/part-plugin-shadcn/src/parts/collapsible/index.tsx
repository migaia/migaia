/** Shared shadcn Collapsible part (`shadcn:collapsible`) backed by Radix Collapsible. */
import type { ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import * as CollapsiblePrimitive from '@radix-ui/react-collapsible'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnCollapsible`. */
type IShadcnCollapsibleProps = {
  readonly open?: boolean
  readonly defaultOpen?: boolean
  readonly triggerLabel?: string
  readonly disabled?: boolean
  readonly testId?: string
  readonly children?: ReactNode
  readonly onOpenChange?: (open: boolean) => void
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Collapsible', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnCollapsible',
  container: true,
  props: {
    open: 'boolean',
    defaultOpen: 'boolean',
    triggerLabel: 'string',
    disabled: 'boolean',
    testId: 'string'
  },
  events: ['openChange'],
  eventPayloads: { openChange: { type: 'boolean' } },
  editor: {
    category: 'disclosure',
    title: { zh: '折叠面板', en: 'Collapsible' },
    label: 'Collapsible',
    description: {
      zh: '可展开与收起内容的折叠容器',
      en: 'Expandable disclosure panel backed by Radix Collapsible.'
    },
    examples: [
      { triggerLabel: { zh: '展开或收起详情', en: 'Toggle details' }, defaultOpen: false },
      { open: true, disabled: true, testId: 'shadcn-collapsible' }
    ],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn Radix Collapsible disclosure panel with optional trigger header. */
export function ShadcnCollapsible(props: IShadcnCollapsibleProps) {
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  return (
    <CollapsiblePrimitive.Root
      data-slot="collapsible"
      open={props.open}
      defaultOpen={props.defaultOpen}
      disabled={props.disabled}
      onOpenChange={(next) => props.onOpenChange?.(next)}
      className={props.className}
      style={props.style}
      {...(props.attrs as object)}
      {...testAttr}
    >
      {props.triggerLabel ? (
        <CollapsiblePrimitive.Trigger
          data-slot="collapsible-trigger"
          className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm font-medium hover:bg-accent [&[data-state=open]>svg]:rotate-180"
        >
          <span>{props.triggerLabel}</span>
          <ChevronDown className="size-4 shrink-0 transition-transform duration-150" />
        </CollapsiblePrimitive.Trigger>
      ) : null}
      <CollapsiblePrimitive.Content data-slot="collapsible-content" className="overflow-hidden">
        {props.children}
      </CollapsiblePrimitive.Content>
    </CollapsiblePrimitive.Root>
  )
}
