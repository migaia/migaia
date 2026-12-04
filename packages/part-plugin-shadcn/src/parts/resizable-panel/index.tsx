/**
 * Shadcn resizable panel part (`shadcn:resizable-panel`): one side of the enclosing
 * `shadcn:resizable`. The `start` panel takes the group size and the `end` panel takes the rest.
 */
import { useContext, type ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { panelBasis, ResizableScope, type IResizablePanelSide } from '../../resizable-scope.ts'

/** Props accepted by `ShadcnResizablePanel`. */
type IShadcnResizablePanelProps = {
  readonly side?: IResizablePanelSide
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnResizablePanel',
  container: true,
  props: {
    side: { type: 'string', options: ['start', 'end'] },
    className: 'string',
    testId: 'string'
  },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:resizable' }] },
    category: 'layout',
    title: { zh: '分栏面板', en: 'Resizable panel' },
    label: 'Resizable panel',
    description: {
      zh: '分栏的一侧，起始侧随拖动改变大小',
      en: 'One side of a split; the start side follows the drag.'
    },
    examples: [{ side: 'start', className: 'p-2', testId: 'shadcn-resizable-panel' }],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Scrollable pane sized from the enclosing group. */
export function ShadcnResizablePanel(props: IShadcnResizablePanelProps) {
  /** Enclosing group. */
  const scope = useContext(ResizableScope)
  return (
    <div
      data-slot="resizable-panel"
      data-side={props.side ?? 'start'}
      className={`min-h-0 min-w-0 shrink-0 overflow-auto ${props.className ?? ''}`}
      style={{ ...props.style, flexBasis: panelBasis(scope.size, props.side) }}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.children}
    </div>
  )
}
