/**
 * One item in the left-rail Parts palette (`studio:palette-item`): droppable on canvas (with hover
 * preview card showing `editor.examples`, description, key props & slots, plus favourite star), or
 * non-droppable `role: 'cell'` part.
 */
import { useState } from 'react'
import { Badge } from '@migaia/part-plugin-shadcn/ui/badge'
import { Tooltip, TooltipContent, TooltipTrigger } from '@migaia/part-plugin-shadcn/ui/tooltip'
import { definePart, type IRootProps } from '@migaia/part-host'

/** Props accepted by `StudioPaletteItem`. */
export type IStudioPaletteItemProps = {
  readonly id?: string
  readonly isCell?: boolean
  readonly badge?: string
  readonly materialUrl?: string
  readonly label?: string
  readonly category?: string
  readonly description?: string
  readonly propNames?: readonly string[]
  readonly isContainer?: boolean
  readonly example?: Readonly<Record<string, unknown>>
  readonly isFavourite?: boolean
  readonly onToggleFavourite?: (id: string) => void
  readonly onDragStart?: (id: string) => void
  readonly onDragEnd?: () => void
} & IRootProps

/** Renders a live visual miniature preview from `editor.examples[0]`. */
function ExampleMiniPreview(props: {
  readonly label: string
  readonly example?: Readonly<Record<string, unknown>>
  readonly isContainer?: boolean
}) {
  const ex = props.example
  const headline =
    (typeof ex?.label === 'string' && ex.label) ||
    (typeof ex?.title === 'string' && ex.title) ||
    (typeof ex?.text === 'string' && ex.text) ||
    (typeof ex?.placeholder === 'string' && ex.placeholder) ||
    props.label
  const entries = ex ? Object.entries(ex).slice(0, 3) : []
  return (
    <div className="mt-1 flex w-full flex-col gap-1 rounded border border-border/60 bg-background/90 p-2 text-foreground">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate rounded bg-primary/15 px-1.5 py-0.5 text-[11px] font-medium text-primary">
          {headline}
        </span>
        {props.isContainer ? (
          <span className="rounded border border-dashed border-border px-1 text-[9px] text-muted-foreground">
            slot: children
          </span>
        ) : null}
      </div>
      {entries.length > 0 ? (
        <div className="flex flex-wrap gap-1 font-mono text-[9px] text-muted-foreground">
          {entries.map(([k, v]) => (
            <span key={k} className="rounded bg-muted px-1 py-0.5">
              {k}={typeof v === 'string' ? `"${v.slice(0, 14)}"` : JSON.stringify(v).slice(0, 14)}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  )
}

export default definePart({
  examples: [{ title: 'palette-item' }],
  library: 'studio',
  component: 'StudioPaletteItem',
  props: {
    id: 'string',
    isCell: 'boolean',
    badge: 'string',
    materialUrl: 'string',
    label: 'string',
    category: 'string',
    description: 'string',
    propNames: 'array',
    isContainer: 'boolean',
    example: 'object'
  },
  events: ['dragStart', 'dragEnd'],
  eventPayloads: { dragStart: 'studio-action', dragEnd: 'studio-action' }
})

/** Draggable canvas part chip with hover preview card, or non-droppable cell part chip. */
export function StudioPaletteItem(props: IStudioPaletteItemProps) {
  const [hovered, setHovered] = useState(false)
  const id = props.id ?? ''
  const displayLabel = props.label || id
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
            <span className="truncate font-mono">{displayLabel}</span>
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
    <Tooltip open={hovered} onOpenChange={setHovered}>
      <TooltipTrigger asChild>
        <div
          {...(props.attrs as object)}
          style={props.style}
          draggable
          data-palette-part={id}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          onDragStart={(e) => {
            setHovered(false)
            e.dataTransfer.setData('text/part', id)
            e.dataTransfer.setData('application/x-part-id', id)
            e.dataTransfer.setData('text/plain', id)
            e.dataTransfer.effectAllowed = 'copy'
            props.onDragStart?.(id)
          }}
          onDragEnd={() => props.onDragEnd?.()}
          className="flex cursor-grab items-center justify-between gap-1 rounded-md border border-border bg-card px-2 py-1 text-xs transition-colors hover:border-primary/60 hover:bg-accent active:cursor-grabbing"
        >
          <span className="truncate font-medium">{displayLabel}</span>
          <span className="flex shrink-0 items-center gap-1">
            {props.badge ? (
              <Badge variant="secondary" className="h-4 px-1 text-[10px]">
                {props.badge}
              </Badge>
            ) : null}
            {props.onToggleFavourite ? (
              <span
                role="button"
                tabIndex={0}
                aria-label={
                  props.isFavourite ? `Unfavourite ${displayLabel}` : `Favourite ${displayLabel}`
                }
                onClick={(e) => {
                  e.stopPropagation()
                  props.onToggleFavourite?.(id)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    props.onToggleFavourite?.(id)
                  }
                }}
                className={`cursor-pointer px-0.5 text-[11px] leading-none ${
                  props.isFavourite
                    ? 'text-amber-400'
                    : 'text-muted-foreground/50 hover:text-amber-400'
                }`}
              >
                {props.isFavourite ? '★' : '☆'}
              </span>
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
      </TooltipTrigger>
      <TooltipContent
        side="right"
        data-testid="palette-preview-card"
        className="flex w-64 max-w-64 flex-col items-start gap-1.5 border border-border bg-popover p-2.5 text-left text-popover-foreground shadow-lg"
      >
        <div className="flex w-full items-center justify-between gap-2">
          <span className="truncate text-xs font-semibold">{displayLabel}</span>
          <span className="truncate font-mono text-[10px] text-muted-foreground">{id}</span>
        </div>
        {props.description ? (
          <p className="text-[11px] leading-snug text-muted-foreground">{props.description}</p>
        ) : null}
        <ExampleMiniPreview
          label={displayLabel}
          example={props.example}
          isContainer={props.isContainer}
        />
        {props.propNames && props.propNames.length > 0 ? (
          <div className="flex flex-wrap gap-1 pt-0.5">
            {props.propNames.slice(0, 6).map((prop) => (
              <span
                key={prop}
                className="rounded bg-muted px-1 py-0.5 font-mono text-[9px] text-muted-foreground"
              >
                {prop}
              </span>
            ))}
          </div>
        ) : null}
      </TooltipContent>
    </Tooltip>
  )
}
