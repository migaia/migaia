/**
 * Shadcn collapsible content part (`shadcn:collapsible-content`): the body of the enclosing
 * `shadcn:collapsible`, mounted only while it is open.
 */
import { useContext, type ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { CollapsibleContext } from '../../ui/collapsible-state.ts'

/** Props accepted by `ShadcnCollapsibleContent`. */
type IShadcnCollapsibleContentProps = {
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'one region shown while the enclosing collapsible is open', kind: 'primitive' },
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

/** Content region holding the composed body; mounted only while the collapsible is open. */
export function ShadcnCollapsibleContent(props: IShadcnCollapsibleContentProps) {
  /** State of the enclosing collapsible. */
  const state = useContext(CollapsibleContext)
  if (!state.open) return null
  return (
    <div
      id={state.contentId}
      data-slot="collapsible-content"
      data-state="open"
      className={`overflow-hidden ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.children}
    </div>
  )
}
