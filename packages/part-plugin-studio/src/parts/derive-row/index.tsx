/**
 * Derive row primitive for the Data tab: lists a derive id, its declared store reads, and Open
 * source button.
 */
import { Badge } from '@migaia/part-plugin-shadcn/ui/badge'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { definePart, normalizeUiLocale, type IRootProps } from '@migaia/part-host'
import { studioMessages } from '../../studio-helpers/messages.ts'
import type { IDeriveItem } from '../../studio-helpers/types.ts'

export default definePart({
  examples: [{ item: { id: 'visible-orders' } }],
  library: 'studio',
  component: 'StudioDeriveRow',
  props: {
    item: 'object',
    locale: 'string'
  },
  events: ['open'],
  eventPayloads: { open: 'studio-action' }
})

/** Pure prop-driven derive summary row. */
export function StudioDeriveRow(
  props: {
    readonly item?: IDeriveItem
    readonly locale?: string
    readonly onOpen?: (path: string) => void
  } & IRootProps
) {
  const item = props.item
  if (!item) return null
  /** Localized catalog for the active UI locale. */
  const catalog = studioMessages[normalizeUiLocale(props.locale)]
  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      className="flex items-center justify-between gap-1.5 rounded-md border border-border bg-card px-2 py-1.5 text-xs"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-1">
        {item.title ? (
          <span className="text-[11px] font-medium">{item.title}</span>
        ) : (
          <code className="font-mono text-[11px] font-medium">{item.id}</code>
        )}
        {item.reads.map((r) => (
          <Badge key={r} variant="outline" className="h-4 px-1 font-mono text-[10px]">
            {r}
          </Badge>
        ))}
      </div>
      <Button variant="ghost" size="xs" onClick={() => props.onOpen?.(item.path)}>
        {catalog.openBtn}
      </Button>
    </div>
  )
}
