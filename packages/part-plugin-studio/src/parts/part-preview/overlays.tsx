/**
 * Contained inline visual previews for overlay, menu, complex data, and layout parts so hovering
 * `shadcn:drawer`, `shadcn:dialog`, `shadcn:sheet`, `shadcn:popover`, `shadcn:menubar`,
 * `layout:splitter`, etc. renders an inline live preview inside the `280×160` card without opening
 * a full-screen portal backdrop or falling back to "No preview".
 */
import { Badge } from '@migaia/part-plugin-shadcn/ui/badge'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { Card } from '@migaia/part-plugin-shadcn/ui/card'
import { Input } from '@migaia/part-plugin-shadcn/ui/input'
import { Separator } from '@migaia/part-plugin-shadcn/ui/separator'

/** Reads a non-empty string field from example props with fallback. */
function str(props: Record<string, unknown>, keys: readonly string[], fallback: string): string {
  for (const k of keys) {
    const v = props[k]
    if (typeof v === 'string' && v.trim().length > 0) return v.trim()
  }
  return fallback
}

/** Inline preview for Dialog / AlertDialog. */
export function PreviewDialog(props: Record<string, unknown>) {
  const title = str(props, ['title', 'label'], 'Dialog')
  const desc = str(props, ['description', 'text'], 'Confirm action details')
  return (
    <Card className="flex w-56 flex-col gap-2 border-border bg-popover p-3 text-left shadow-md">
      <div className="text-xs font-semibold text-foreground">{title}</div>
      <div className="text-[11px] text-muted-foreground">{desc}</div>
      <div className="mt-1 flex justify-end gap-1.5">
        <Button size="xs" variant="outline">
          Cancel
        </Button>
        <Button size="xs" variant="default">
          Confirm
        </Button>
      </div>
    </Card>
  )
}

/** Inline preview for Drawer (bottom sheet). */
export function PreviewDrawer(props: Record<string, unknown>) {
  const title = str(props, ['title', 'label'], 'Drawer')
  const desc = str(props, ['description', 'text'], 'Slide-up panel content')
  return (
    <div className="flex h-32 w-60 flex-col justify-end rounded-md bg-muted/50 p-1.5">
      <div className="flex flex-col gap-1.5 rounded-t-lg border border-border bg-popover p-2.5 shadow-md">
        <div className="mx-auto h-1 w-8 rounded-full bg-border" />
        <div className="text-xs font-semibold text-foreground">{title}</div>
        <div className="text-[10px] text-muted-foreground">{desc}</div>
      </div>
    </div>
  )
}

/** Inline preview for Sheet (side panel). */
export function PreviewSheet(props: Record<string, unknown>) {
  const title = str(props, ['title', 'label'], 'Side Panel')
  const desc = str(props, ['description', 'text'], 'Inspect or edit details')
  return (
    <div className="flex h-32 w-60 justify-end rounded-md bg-muted/50 p-1.5">
      <div className="flex w-36 flex-col gap-1.5 rounded-md border border-border bg-popover p-2.5 shadow-md">
        <div className="text-xs font-semibold text-foreground">{title}</div>
        <div className="text-[10px] text-muted-foreground">{desc}</div>
      </div>
    </div>
  )
}

/** Inline preview for Popover / HoverCard / Tooltip. */
export function PreviewPopover(props: Record<string, unknown>) {
  const trigger = str(props, ['triggerLabel', 'label'], 'Trigger')
  const content = str(props, ['content', 'description', 'text'], 'Floating detail card')
  return (
    <div className="flex flex-col items-center gap-1.5">
      <Button size="xs" variant="outline">
        {trigger}
      </Button>
      <div className="rounded-md border border-border bg-popover px-3 py-2 text-[11px] text-popover-foreground shadow-md">
        {content}
      </div>
    </div>
  )
}

/** Inline preview for Menubar / NavigationMenu / DropdownMenu / ContextMenu. */
export function PreviewMenu(props: Record<string, unknown>) {
  const title = str(props, ['label', 'title'], 'Menu')
  return (
    <div className="flex w-52 flex-col gap-1 rounded-md border border-border bg-popover p-1.5 text-xs shadow-sm">
      <div className="flex items-center gap-1 border-b border-border pb-1 text-[11px] font-medium">
        <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">
          {title}
        </Badge>
        <span className="px-1.5 text-muted-foreground">Edit</span>
        <span className="px-1.5 text-muted-foreground">View</span>
      </div>
      <div className="rounded bg-accent px-2 py-1 text-[11px] text-accent-foreground">Action 1</div>
      <div className="px-2 py-1 text-[11px] text-muted-foreground">Action 2</div>
    </div>
  )
}

/** Inline preview for Command palette. */
export function PreviewCommand(props: Record<string, unknown>) {
  const ph = str(props, ['placeholder', 'title'], 'Search commands…')
  return (
    <div className="flex w-56 flex-col gap-1 rounded-md border border-border bg-popover p-2 text-xs shadow-sm">
      <Input readOnly value="" placeholder={ph} className="h-7 text-[11px]" />
      <div className="rounded bg-accent px-2 py-1 text-[11px]">Quick Action</div>
      <div className="px-2 py-1 text-[11px] text-muted-foreground">Navigate</div>
    </div>
  )
}

/** Inline preview for DataTable / Table. */
export function PreviewTable(props: Record<string, unknown>) {
  const title = str(props, ['title', 'caption'], 'Items')
  return (
    <div className="flex w-60 flex-col overflow-hidden rounded-md border border-border bg-card text-[10px]">
      <div className="flex justify-between border-b border-border bg-muted/50 px-2 py-1 font-medium">
        <span>{title}</span>
        <span>Status</span>
      </div>
      <div className="flex justify-between border-b border-border/60 px-2 py-1">
        <span>Row 1</span>
        <Badge variant="secondary" className="h-4 px-1 text-[9px]">
          Active
        </Badge>
      </div>
      <div className="flex justify-between px-2 py-1 text-muted-foreground">
        <span>Row 2</span>
        <span>Ready</span>
      </div>
    </div>
  )
}

/** Inline preview for Calendar / Carousel / Collapsible / ScrollArea / AspectRatio / Toast / Misc. */
export function PreviewCardBlock(props: Record<string, unknown>) {
  const title = str(props, ['title', 'label', 'text', 'value'], 'Preview')
  const desc = str(props, ['description', 'subtitle'], '')
  return (
    <Card className="flex w-52 flex-col gap-1.5 border-border bg-card p-3 text-left">
      <div className="text-xs font-semibold text-foreground">{title}</div>
      {desc ? <div className="text-[10px] text-muted-foreground">{desc}</div> : null}
      <Separator />
      <div className="h-4 rounded bg-muted/70" />
    </Card>
  )
}

/**
 * Inline preview for Layout containers (`layout:splitter`, `layout:grid`, `layout:flex`,
 * `layout:stack`).
 */
export function PreviewLayoutSplit(props: Record<string, unknown>) {
  const isVertical = props.direction === 'vertical' || props.orientation === 'vertical'
  return (
    <div
      className={`flex h-24 w-56 gap-1.5 rounded-md border border-dashed border-border bg-muted/30 p-2 ${
        isVertical ? 'flex-col' : 'flex-row'
      }`}
    >
      <div className="flex-1 rounded border border-border bg-card" />
      <div className="flex-1 rounded border border-border bg-card" />
    </div>
  )
}

/** Inline preview for `layout:grid`. */
export function PreviewLayoutGrid() {
  return (
    <div className="grid h-24 w-56 grid-cols-2 gap-1.5 rounded-md border border-dashed border-border bg-muted/30 p-2">
      <div className="rounded border border-border bg-card" />
      <div className="rounded border border-border bg-card" />
      <div className="rounded border border-border bg-card" />
      <div className="rounded border border-border bg-card" />
    </div>
  )
}

/** Inline preview for `router:link`. */
export function PreviewRouterLink(props: Record<string, unknown>) {
  const label = str(props, ['label', 'text'], 'Link')
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-primary underline underline-offset-4">
      {label} →
    </span>
  )
}
