/**
 * One item in the left-rail Parts palette (droppable on canvas, or non-droppable `role: 'cell'`
 * part).
 */
import { Badge } from '@migaia/part-plugin-shadcn/ui/badge'
import { Tooltip, TooltipContent, TooltipTrigger } from '@migaia/part-plugin-shadcn/ui/tooltip'
import { definePart, type IRootProps } from '@migaia/part-host'

export default definePart({
  library: 'studio',
  component: 'StudioPaletteItem',
  props: {
    id: 'string',
    isCell: 'boolean',
    badge: 'string',
    materialUrl: 'string'
  },
  events: ['dragStart', 'dragEnd'],
  eventPayloads: { dragStart: 'studio-action', dragEnd: 'studio-action' }
})

/** Draggable canvas part chip or non-droppable cell part chip. */
export function StudioPaletteItem(
  props: {
    readonly id?: string
    readonly isCell?: boolean
    readonly badge?: string
    readonly materialUrl?: string
    readonly onDragStart?: (id: string) => void
    readonly onDragEnd?: () => void
  } & IRootProps
) {
  const id = props.id ?? ''
  if (props.isCell) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <div
            {...(props.attrs as object)}
            style={props.style}
            draggable={false}
            data-cell-part={id}
            className="flex cursor-not-allowed items-center justify-between rounded-md border border-dashed border-border bg-muted/40 px-2 py-1 text-xs text-muted-foreground opacity-80"
          >
            <span className="font-mono">{id}</span>
            <Badge variant="outline" className="h-4 px-1 text-[10px]">
              cell
            </Badge>
          </div>
        </TooltipTrigger>
        <TooltipContent side="right">
          Cell part — assign inside a DataTable column (format: custom)
        </TooltipContent>
      </Tooltip>
    )
  }

  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      draggable
      data-palette-part={id}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/part', id)
        e.dataTransfer.setData('application/x-part-id', id)
        e.dataTransfer.setData('text/plain', id)
        e.dataTransfer.effectAllowed = 'copy'
        props.onDragStart?.(id)
      }}
      onDragEnd={() => props.onDragEnd?.()}
      className="flex cursor-grab items-center justify-between rounded-md border border-border bg-card px-2 py-1 text-xs transition-colors hover:border-primary/60 hover:bg-accent active:cursor-grabbing"
    >
      <span className="truncate font-mono">{id}</span>
      <span className="flex shrink-0 items-center gap-1">
        {props.badge ? (
          <Badge variant="secondary" className="h-4 px-1 text-[10px]">
            {props.badge}
          </Badge>
        ) : null}
        {props.materialUrl ? (
          <a
            href={props.materialUrl}
            target="_blank"
            rel="noreferrer"
            data-palette-material-link={id}
            aria-label={id}
            className="text-[10px] text-muted-foreground hover:text-foreground"
            onClick={(e) => e.stopPropagation()}
          >
            ↗
          </a>
        ) : null}
      </span>
    </div>
  )
}
