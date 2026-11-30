/**
 * Scrollable workbench sidebar panel (`studio:sidebar`) backed by shadcn ScrollArea. Supports
 * `split: true` for the left pane: renders the first child (Outline) in a top resizable pane
 * (default 38% height so Outline is immediately visible when a node is selected) and the remaining
 * children (Palette) in an independently scrollable bottom pane with a draggable resizer.
 */
import { Children, useState, type ReactNode } from 'react'
import { ScrollArea } from '@migaia/part-plugin-shadcn/ui/scroll-area'
import { definePart, type IRootProps } from '@migaia/part-host'

export default definePart({
  examples: [{ side: 'left', split: true }],
  library: 'studio',
  component: 'StudioSidebar',
  container: true,
  props: {
    side: { type: 'string', options: ['left', 'right'] },
    split: 'boolean',
    locale: 'string'
  },
  events: []
})

/** Left or right scrollable sidebar rail, with optional vertical split + resizer. */
export function StudioSidebar(
  props: {
    readonly side?: 'left' | 'right'
    readonly split?: boolean
    readonly locale?: 'en' | 'zh'
    readonly children?: ReactNode
  } & IRootProps
) {
  const [topPct, setTopPct] = useState(38)
  const border = props.side === 'right' ? 'border-l border-border' : 'border-r border-border'
  const childList = Children.toArray(props.children)

  if (props.split && childList.length >= 2) {
    const first = childList[0]
    const rest = childList.slice(1)
    return (
      <aside
        {...(props.attrs as object)}
        style={props.style}
        className={`${border} box-border flex min-h-0 max-w-full min-w-0 flex-col overflow-hidden bg-sidebar ${props.className ?? ''}`}
      >
        <div
          style={{ height: `${topPct}%` }}
          className="min-h-[120px] max-w-full min-w-0 overflow-hidden"
        >
          <ScrollArea className="h-full w-full max-w-full min-w-0 overflow-x-hidden [&_[data-slot=scroll-area-viewport]]:!overflow-x-hidden [&_[data-slot=scroll-area-viewport]>div]:!block [&_[data-slot=scroll-area-viewport]>div]:!max-w-full [&_[data-slot=scroll-area-viewport]>div]:!min-w-0">
            <div className="box-border flex w-full max-w-full min-w-0 flex-col gap-3 overflow-x-hidden p-3">
              {first}
            </div>
          </ScrollArea>
        </div>
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label={
            props.locale === 'zh' ? '调整大纲与组件面板高度' : 'Resize outline and palette panes'
          }
          data-testid="left-pane-resizer"
          tabIndex={0}
          onMouseDown={(e) => {
            const aside = e.currentTarget.parentElement
            if (!aside) return
            const rect = aside.getBoundingClientRect()
            const onMove = (ev: MouseEvent) => {
              const pct = Math.round(((ev.clientY - rect.top) / Math.max(rect.height, 1)) * 100)
              setTopPct(Math.max(20, Math.min(75, pct)))
            }
            const onUp = () => {
              window.removeEventListener('mousemove', onMove)
              window.removeEventListener('mouseup', onUp)
            }
            window.addEventListener('mousemove', onMove)
            window.addEventListener('mouseup', onUp)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp') setTopPct((p) => Math.max(20, p - 5))
            if (e.key === 'ArrowDown') setTopPct((p) => Math.min(75, p + 5))
          }}
          className="flex h-2 shrink-0 cursor-row-resize items-center justify-center border-y border-border bg-muted/40 hover:bg-primary/20"
        >
          <span className="h-0.5 w-8 rounded-full bg-muted-foreground/40" />
        </div>
        <div className="min-h-0 flex-1 max-w-full min-w-0 overflow-hidden">
          <ScrollArea className="h-full w-full max-w-full min-w-0 overflow-x-hidden [&_[data-slot=scroll-area-viewport]]:!overflow-x-hidden [&_[data-slot=scroll-area-viewport]>div]:!block [&_[data-slot=scroll-area-viewport]>div]:!max-w-full [&_[data-slot=scroll-area-viewport]>div]:!min-w-0">
            <div className="box-border flex w-full max-w-full min-w-0 flex-col gap-4 overflow-x-hidden p-3">
              {rest}
            </div>
          </ScrollArea>
        </div>
      </aside>
    )
  }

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
