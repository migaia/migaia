/**
 * Shadcn collapsible part (`shadcn:collapsible`). Metadata composes a `shadcn:collapsible-trigger`
 * and a `shadcn:collapsible-content` inside it; the trigger toggles the content and the root
 * reports the new state on `openChange`.
 */
import { useId, useState, type ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import {
  CollapsibleContext,
  collapsibleDataState,
  updateCollapsibleOpen,
  type ICollapsibleControl,
  type ICollapsibleState
} from '../../ui/collapsible-state.ts'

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
  escape: {
    reason: 'owns the open state its trigger and content share, with no layout measurement',
    kind: 'ui-state',
    transient: ['internalOpen']
  },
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
/** Collapsible root: owns the open state and shares it with its trigger and content. */
export function ShadcnCollapsible(props: IShadcnCollapsibleProps) {
  /** Open state used when the page does not control `open`. */
  const [internalOpen, setInternalOpen] = useState(props.defaultOpen === true)
  /** Id of the content region. */
  const contentId = useId()
  /** Shown open state. */
  const open = props.open ?? internalOpen
  /** How open-state changes are applied and reported. */
  const control: ICollapsibleControl = {
    isControlled: props.open !== undefined,
    setInternalOpen,
    onOpenChange: props.onOpenChange
  }
  /** State the trigger and content read. */
  const state: ICollapsibleState = {
    open,
    disabled: props.disabled === true,
    contentId,
    toggle: () => updateCollapsibleOpen(!open, control)
  }
  return (
    <CollapsibleContext.Provider value={state}>
      <div
        data-slot="collapsible"
        data-state={collapsibleDataState(open)}
        data-disabled={state.disabled ? '' : undefined}
        className={props.className}
        style={props.style}
        {...(props.attrs as object)}
        {...testIdAttr(props.testId)}
      >
        {props.children}
      </div>
    </CollapsibleContext.Provider>
  )
}
