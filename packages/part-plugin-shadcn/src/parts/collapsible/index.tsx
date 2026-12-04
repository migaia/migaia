/**
 * Shadcn collapsible part (`shadcn:collapsible`) backed by Radix Collapsible. Metadata composes a
 * `shadcn:collapsible-trigger` and a `shadcn:collapsible-content` inside it; the trigger toggles
 * the content and the root reports the new state on `openChange`.
 */
import type { ReactNode } from 'react'
import * as CollapsiblePrimitive from '@radix-ui/react-collapsible'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnCollapsible`. */
type IShadcnCollapsibleProps = {
  readonly open?: boolean
  readonly defaultOpen?: boolean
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
    disabled: 'boolean',
    className: 'string',
    testId: 'string'
  },
  events: ['openChange'],
  eventPayloads: { openChange: { type: 'boolean' } },
  editor: {
    category: 'disclosure',
    title: { zh: '折叠面板', en: 'Collapsible' },
    label: 'Collapsible',
    description: {
      zh: '由触发按钮展开与收起内容的折叠容器',
      en: 'Disclosure whose trigger part opens and closes its content part.'
    },
    examples: [
      {
        open: true,
        defaultOpen: false,
        disabled: false,
        className: 'rounded-md border',
        testId: 'shadcn-collapsible'
      }
    ],
    dropConstraints: { accepts: ['shadcn:collapsible-trigger', 'shadcn:collapsible-content'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Radix Collapsible root holding the composed trigger and content. */
export function ShadcnCollapsible(props: IShadcnCollapsibleProps) {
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
      {...testIdAttr(props.testId)}
    >
      {props.children}
    </CollapsiblePrimitive.Root>
  )
}
