/**
 * Collapsible inspector section container (`studio:inspector-section`) carrying
 * `data-testid="inspector-section-<sectionId>"`, localized `[data-testid="section-title"]`, and an
 * empty-state explanation when a section has no editable controls for the selected part.
 */
import { useState, type ReactNode } from 'react'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { definePart, type IRootProps } from '@migaia/part-host'

/** Props accepted by `StudioInspectorSection`. */
export type IStudioInspectorSectionProps = {
  readonly sectionId?: string
  readonly title?: string
  readonly badge?: string
  readonly empty?: boolean
  readonly emptyText?: string
  readonly defaultOpen?: boolean
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'studio',
  component: 'StudioInspectorSection',
  container: true,
  examples: [{ sectionId: 'content', title: 'Content' }],
  props: {
    sectionId: 'string',
    title: 'string',
    badge: 'string',
    empty: 'boolean',
    emptyText: 'string',
    defaultOpen: 'boolean'
  },
  events: []
})

/** Ordered collapsible section block inside the Studio inspector. */
export function StudioInspectorSection(props: IStudioInspectorSectionProps) {
  /** Expanded/collapsed state (default expanded so all section controls are immediately accessible). */
  const [open, setOpen] = useState(props.defaultOpen ?? true)
  const sectionKey = props.sectionId ?? 'content'

  return (
    <section
      {...(props.attrs as object)}
      style={props.style}
      data-testid={`inspector-section-${sectionKey}`}
      className={`flex min-w-0 max-w-full flex-col gap-2 rounded-lg border border-border bg-card p-2.5 text-xs ${props.className ?? ''}`}
    >
      <Button
        type="button"
        variant="ghost"
        size="xs"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="flex h-auto w-full items-center justify-between gap-2 px-0 py-0.5 text-left text-[11px] font-semibold text-foreground hover:bg-transparent hover:opacity-85"
      >
        <span data-testid="section-title" className="truncate">
          {props.title ?? ''}
        </span>
        <span className="inline-flex shrink-0 items-center gap-1.5 text-[10px] font-normal text-muted-foreground">
          {props.badge ? (
            <span className="rounded-full bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-secondary-foreground">
              {props.badge}
            </span>
          ) : null}
          <span aria-hidden="true">{open ? '▾' : '▸'}</span>
        </span>
      </Button>
      {open ? (
        props.empty ? (
          <p className="text-[11px] leading-snug text-muted-foreground">{props.emptyText ?? ''}</p>
        ) : (
          <div className="flex min-w-0 max-w-full flex-col gap-2">{props.children}</div>
        )
      ) : null}
    </section>
  )
}
