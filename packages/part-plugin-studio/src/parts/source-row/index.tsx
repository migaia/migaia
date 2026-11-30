/**
 * Data source row primitive (`data-testid="source-<res>.<op>"`) for the Data tab: displays live
 * status read from the preview iframe's dev registry and provides Refetch + Open buttons.
 */
import { Badge } from '@migaia/part-plugin-shadcn/ui/badge'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { ISourceItem } from '../../studio-helpers/types.ts'

export default definePart({
  examples: [{ title: 'source-row' }],
  library: 'studio',
  component: 'StudioSourceRow',
  props: {
    item: 'object',
    tick: 'number'
  },
  events: ['open'],
  eventPayloads: { open: 'studio-action' }
})

/** Pure prop-driven resource data-source row. */
export function StudioSourceRow(
  props: {
    readonly item?: ISourceItem
    readonly tick?: number
    readonly onOpen?: (path: string) => void
  } & IRootProps
) {
  const item = props.item
  if (!item) return null
  // Reading tick ensures periodic re-read of preview iframe's live ResourceRead status.
  void props.tick
  const read = (window as unknown as { __canvas?: { __partReads?: Record<string, any> } }).__canvas
    ?.__partReads?.[item.id]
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
        <span className="truncate font-mono text-[11px]">{item.id}</span>
        <Badge
          variant={status === 'ready' ? 'secondary' : 'outline'}
          className="h-4 px-1 font-mono text-[10px]"
        >
          {status}
        </Badge>
      </div>
      <div className="flex shrink-0 gap-1">
        {read ? (
          <Button variant="outline" size="xs" onClick={() => void read.refetch?.()}>
            Refetch
          </Button>
        ) : null}
        <Button variant="ghost" size="xs" onClick={() => props.onOpen?.(item.path)}>
          Open
        </Button>
      </div>
    </div>
  )
}
