/**
 * One item in the left-rail Parts palette (`studio:palette-item`): droppable on canvas (with hover
 * preview card rendering the real component via `StudioPartPreview`, human name, description, and
 * category/container badges, plus favourite star), or non-droppable `role: 'cell'` part.
 */
import { useState } from 'react'
import { Badge } from '@migaia/part-plugin-shadcn/ui/badge'
import { Tooltip, TooltipContent, TooltipTrigger } from '@migaia/part-plugin-shadcn/ui/tooltip'
import { definePart, type IRootProps } from '@migaia/part-host'
import { humanPartName } from '../../studio-helpers/human-labels.ts'
import { StudioPartPreview } from '../part-preview/index.tsx'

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
  readonly locale?: 'en' | 'zh'
  readonly isFavourite?: boolean
  readonly onToggleFavourite?: (id: string) => void
  readonly onDragStart?: (id: string) => void
  readonly onDragEnd?: () => void
} & IRootProps

export default definePart({
  examples: [{ id: 'shadcn:button', label: 'Button' }],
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
    example: 'object',
    locale: 'string'
  },
  events: ['dragStart', 'dragEnd'],
  eventPayloads: { dragStart: 'studio-action', dragEnd: 'studio-action' }
})

/** Draggable canvas part chip with live component hover preview card, or non-droppable cell chip. */
export function StudioPaletteItem(props: IStudioPaletteItemProps) {
  const [hovered, setHovered] = useState(false)
  const id = props.id ?? ''
  const locale = props.locale === 'zh' ? 'zh' : 'en'
  const isZh = locale === 'zh'
  const displayLabel = humanPartName(id, props.label, locale)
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
            <span className="truncate font-medium">{displayLabel}</span>
            <Badge variant="outline" className="h-4 px-1 text-[10px]">
              {isZh ? '单元格' : 'Cell'}
            </Badge>
          </div>
        </TooltipTrigger>
        <TooltipContent side="right">
          {isZh
            ? '单元格组件 — 在数据表格列配置中选用'
            : 'Cell part — assign inside a DataTable column'}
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
                {props.badge === 'box'
                  ? isZh
                    ? '容器'
                    : 'Container'
                  : props.badge === 'free'
                    ? isZh
                      ? '自由'
                      : 'Free'
                    : props.badge}
              </Badge>
            ) : null}
            {props.onToggleFavourite ? (
              <span
                role="button"
                tabIndex={0}
                aria-label={
                  props.isFavourite
                    ? isZh
                      ? `取消收藏 ${displayLabel}`
                      : `Unfavourite ${displayLabel}`
                    : isZh
                      ? `收藏 ${displayLabel}`
                      : `Favourite ${displayLabel}`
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
                aria-label={
                  isZh ? `查看 ${displayLabel} 物料详情` : `View ${displayLabel} material details`
                }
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
        className="flex w-[304px] max-w-[304px] flex-col items-start gap-2 border border-border bg-popover p-3 text-left text-popover-foreground shadow-lg"
      >
        <div className="flex w-full items-baseline justify-between gap-2">
          <span className="truncate text-xs font-semibold">{displayLabel}</span>
          <span className="truncate font-mono text-[10px] text-muted-foreground">{id}</span>
        </div>
        {props.description ? (
          <p className="text-[11px] leading-snug text-muted-foreground">{props.description}</p>
        ) : null}
        <StudioPartPreview
          partId={id}
          example={props.example}
          isContainer={props.isContainer}
          locale={locale}
          previewUrl={
            id ? `/__preview/?part-preview=${encodeURIComponent(id)}&lang=${locale}` : undefined
          }
        />
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          {props.category ? (
            <Badge variant="secondary" className="h-5 px-1.5 text-[10px] font-normal">
              {props.category}
            </Badge>
          ) : null}
          {props.isContainer ? (
            <Badge variant="outline" className="h-5 px-1.5 text-[10px] font-normal">
              {isZh ? '可放入子组件' : 'Accepts children'}
            </Badge>
          ) : null}
        </div>
      </TooltipContent>
    </Tooltip>
  )
}
