/**
 * Scrollable workbench sidebar panel backed by shadcn ScrollArea.
 * Forces Radix ScrollArea's internal table wrapper to `block` so wide `<pre>` blocks
 * scroll inside their own container instead of pushing tabs or headers off-screen.
 */
import type { ReactNode } from 'react'
import { ScrollArea } from '@migaia/part-plugin-shadcn/ui/scroll-area'
import { definePart, type IRootProps } from '@migaia/part-host'

export default definePart({
  library: 'studio',
  component: 'StudioSidebar',
  container: true,
  props: {
    side: { type: 'string', options: ['left', 'right'] }
  },
  events: []
})

/** Left or right scrollable sidebar rail. */
export function StudioSidebar(props: { readonly side?: 'left' | 'right'; readonly children?: ReactNode } & IRootProps) {
  /** Border side separating the sidebar from the canvas stage. */
  const border = props.side === 'right' ? 'border-l border-border' : 'border-r border-border'
  return (
    <aside
      {...(props.attrs as object)}
      style={props.style}
      className={`${border} flex min-h-0 min-w-0 flex-col overflow-hidden bg-background ${props.className ?? ''}`}
    >
      <ScrollArea className="h-full w-full min-w-0 [&_[data-slot=scroll-area-viewport]>div]:!block">
        <div className="flex w-full min-w-0 flex-col gap-3 p-3">{props.children}</div>
      </ScrollArea>
    </aside>
  )
}
