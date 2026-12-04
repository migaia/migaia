/**
 * Shadcn collapsible content part (`shadcn:collapsible-content`): the body of the enclosing
 * `shadcn:collapsible`, mounted only while it is open.
 */
import type { ReactNode } from 'react'
import * as CollapsiblePrimitive from '@radix-ui/react-collapsible'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnCollapsibleContent`. */
type IShadcnCollapsibleContentProps = {
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'wraps the Radix Collapsible content', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnCollapsibleContent',
  container: true,
  props: { className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:collapsible' }] },
    category: 'disclosure',
    title: { zh: '折叠内容', en: 'Collapsible content' },
    label: 'Collapsible content',
    description: { zh: '展开时显示的内容', en: 'Body shown while open.' },
    examples: [{ className: 'px-2 pb-2', testId: 'shadcn-collapsible-content' }],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Radix content region holding the composed body. */
export function ShadcnCollapsibleContent(props: IShadcnCollapsibleContentProps) {
  return (
    <CollapsiblePrimitive.Content
      data-slot="collapsible-content"
      className={`overflow-hidden ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.children}
    </CollapsiblePrimitive.Content>
  )
}
