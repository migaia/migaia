/**
 * Shadcn collapsible trigger part (`shadcn:collapsible-trigger`): the full-width button that opens
 * and closes the enclosing `shadcn:collapsible`; its chevron turns while open.
 */
import { ChevronDown } from 'lucide-react'
import { useContext } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { CollapsibleContext, collapsibleDataState } from '../../ui/collapsible-state.ts'

/** Props accepted by `ShadcnCollapsibleTrigger`. */
type IShadcnCollapsibleTriggerProps = {
  readonly text?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one button driven by the enclosing collapsible state', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnCollapsibleTrigger',
  props: { text: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:collapsible' }] },
    category: 'disclosure',
    title: { zh: '折叠触发', en: 'Collapsible trigger' },
    label: 'Collapsible trigger',
    description: { zh: '展开或收起折叠内容的按钮', en: 'Button opening and closing the content.' },
    examples: [
      {
        text: { zh: '展开或收起详情', en: 'Toggle details' },
        className: 'px-3',
        testId: 'shadcn-collapsible-trigger'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Full-width toggle showing `text` and a chevron. */
export function ShadcnCollapsibleTrigger(props: IShadcnCollapsibleTriggerProps) {
  /** State of the enclosing collapsible. */
  const state = useContext(CollapsibleContext)
  return (
    <button
      type="button"
      data-slot="collapsible-trigger"
      data-state={collapsibleDataState(state.open)}
      aria-expanded={state.open}
      aria-controls={state.contentId}
      disabled={state.disabled}
      onClick={state.toggle}
      className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm font-medium hover:bg-accent [&[data-state=open]>svg]:rotate-180 ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.text}
      <ChevronDown aria-hidden className="size-4 shrink-0 transition-transform duration-150" />
    </button>
  )
}
