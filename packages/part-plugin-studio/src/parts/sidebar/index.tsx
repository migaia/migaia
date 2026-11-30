/**
 * Scrollable workbench sidebar panel backed by shadcn ScrollArea. Forces Radix ScrollArea's
 * internal table wrapper to `block` so wide `<pre>` blocks scroll inside their own container
 * instead of pushing tabs or headers off-screen.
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
export function StudioSidebar(
  props: { readonly side?: 'left' | 'right'; readonly children?: ReactNode } & IRootProps
) {
  /** Border side separating the sidebar from the canvas stage. */
  const border = props.side === 'right' ? 'border-l border-border' : 'border-r border-border'
  return (
    <aside
      {...(props.attrs as object)}
      style={props.style}
      className={`${border} box-border flex min-h-0 max-w-full min-w-0 flex-col overflow-x-hidden overflow-y-hidden bg-sidebar ${props.className ?? ''}`}
    >
      <ScrollArea className="h-full w-full max-w-full min-w-0 overflow-x-hidden [&_[data-slot=scroll-area-viewport]]:!overflow-x-hidden [&_[data-slot=scroll-area-viewport]>div]:!block [&_[data-slot=scroll-area-viewport]>div]:!max-w-full [&_[data-slot=scroll-area-viewport]>div]:!min-w-0">
        <div className="box-border flex w-full max-w-full min-w-0 flex-col gap-5 overflow-x-hidden p-4 [&_input]:max-w-full [&_input]:min-w-0 [&_pre]:max-w-full [&_pre]:overflow-x-auto [&_textarea]:max-w-full [&_textarea]:min-w-0">
          {props.children}
        </div>
      </ScrollArea>
    </aside>
  )
}
