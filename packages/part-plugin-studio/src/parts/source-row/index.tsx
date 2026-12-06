/**
 * Data source row primitive (`data-testid="source-<res>.<op>"`) for the Data tab: displays live
 * status read from the preview iframe's dev registry and provides Refetch + Open buttons.
 */
import { Badge } from '@migaia/part-plugin-shadcn/ui/badge'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { definePart, normalizeUiLocale, type IRootProps } from '@migaia/part-host'
import { studioMessages } from '../../studio-helpers/messages.ts'
import type { ISourceItem } from '../../studio-helpers/types.ts'

export default definePart({
  escape: {
    reason:
      'reads the live status of a resource from the preview frame registry and refetches it there',
    kind: 'dom-measure'
  },
  examples: [
    {
      item: {
        id: 'orders.list',
        title: 'Orders',
        resource: 'orders',
        op: 'list',
        path: 'resources/orders.ts',
        testid: 'source-orders.list'
      },
      tick: 1,
      locale: 'en'
    }
  ],
  library: 'studio',
  component: 'StudioSourceRow',
  props: {
    item: 'object',
    tick: 'number',
    locale: 'string'
  },
  events: ['open'],
  eventPayloads: { open: 'studio-action' }
})

/** Message key of each operation kind label. */
const OP_KIND_LABEL = {
  read: 'opKindRead',
  write: 'opKindWrite',
  stream: 'opKindStream'
} as const

/** Pure prop-driven resource data-source row. */
export function StudioSourceRow(
  props: {
    readonly item?: ISourceItem
    readonly tick?: number
    readonly locale?: string
    readonly onOpen?: (path: string) => void
  } & IRootProps
) {
  const item = props.item
  if (!item) return null
  /** Localized catalog for the active UI locale. */
  const catalog = studioMessages[normalizeUiLocale(props.locale)]
  // Reading tick ensures periodic re-read of preview iframe's live ResourceRead status.
  void props.tick
  const read =
    typeof window !== 'undefined'
      ? (window as unknown as { __canvas?: { __partReads?: Record<string, any> } }).__canvas
          ?.__partReads?.[item.id]
      : undefined
  const snap = read?.get?.()
  const status: string = snap?.status ?? 'idle'

  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      data-testid={item.testid}
      className="flex items-center justify-between gap-1.5 rounded-md border border-border bg-card px-2 py-1.5 text-xs"
    >
      <div className="flex min-w-0 items-center gap-1.5">
        {item.title ? (
          <span className="flex min-w-0 items-center gap-1">
            <span className="truncate text-[11px] font-medium">{item.title}</span>
            <code className="shrink-0 font-mono text-[10px] text-muted-foreground">{item.op}</code>
          </span>
        ) : (
          <code className="truncate font-mono text-[11px]">{item.id}</code>
        )}
        {item.opKind ? (
          <span className="shrink-0 text-[10px] text-muted-foreground">
            {catalog[OP_KIND_LABEL[item.opKind]]}
          </span>
        ) : null}
        <Badge
          variant={status === 'ready' ? 'secondary' : 'outline'}
          className="h-4 px-1 font-mono text-[10px]"
        >
          {status}
        </Badge>
      </div>
      <div className="flex shrink-0 gap-1">
        {typeof read?.refetch === 'function' ? (
          <Button variant="outline" size="xs" onClick={() => void read.refetch?.()}>
            {catalog.reload}
          </Button>
        ) : null}
        <Button variant="ghost" size="xs" onClick={() => props.onOpen?.(item.path)}>
          {catalog.openBtn}
        </Button>
      </div>
    </div>
  )
}
