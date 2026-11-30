/**
 * Store card primitive (`data-testid="store-<id>"`) for the Data tab: edits store scope
 * (`app`/`page`/`section`/`part`) and persistence via declared `save` event.
 */
import { Badge } from '@migaia/part-plugin-shadcn/ui/badge'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { Card, CardContent } from '@migaia/part-plugin-shadcn/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@migaia/part-plugin-shadcn/ui/select'
import { Switch } from '@migaia/part-plugin-shadcn/ui/switch'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IStoreCardItem } from '../../studio-helpers/types.ts'

/** Emits a sanitized store config patch without the `kind` tag. */
function emitStorePatch(
  item: IStoreCardItem,
  patch: Record<string, unknown>,
  onSave?: (detail: { id: string; config: Record<string, unknown> }) => void
): void {
  const next: Record<string, unknown> = { ...item.config, ...patch }
  delete next.kind
  onSave?.({ id: item.id, config: next })
}

export default definePart({
  examples: [{ title: 'store-card' }],
  library: 'studio',
  component: 'StudioStoreCard',
  props: {
    item: 'object',
    locale: 'string'
  },
  events: ['save', 'open'],
  eventPayloads: { save: 'studio-action', open: 'studio-action' }
})

/** Pure prop-driven store config editor card. */
export function StudioStoreCard(
  props: {
    readonly item?: IStoreCardItem
    readonly locale?: string
    readonly onSave?: (detail: { id: string; config: Record<string, unknown> }) => void
    readonly onOpen?: (path: string) => void
  } & IRootProps
) {
  const item = props.item
  if (!item) return null
  /** Whether Chinese UI labels are active. */
  const zh = props.locale !== 'en'

  return (
    <Card
      {...(props.attrs as object)}
      style={props.style}
      data-testid={item.testid}
      className="gap-1.5 py-2"
    >
      <CardContent className="flex flex-col gap-2 px-2.5 py-0 text-xs">
        <div className="flex items-center justify-between gap-1">
          <span className="font-mono font-semibold">{item.id}</span>
          <Button variant="ghost" size="sm" onClick={() => props.onOpen?.(item.path)}>
            {zh ? '打开' : 'Open'}
          </Button>
        </div>

        <div className="flex flex-wrap gap-1">
          {item.fields.map((f) => (
            <Badge key={f} variant="secondary" className="h-4 px-1 font-mono text-[10px]">
              {f}
            </Badge>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2">
          <Select
            value={item.scope}
            onValueChange={(scope) => emitStorePatch(item, { scope }, props.onSave)}
          >
            <SelectTrigger size="sm" className="h-8 w-24 text-[11px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="app" className="text-xs">
                app
              </SelectItem>
              <SelectItem value="page" className="text-xs">
                page
              </SelectItem>
              <SelectItem value="section" className="text-xs">
                section
              </SelectItem>
              <SelectItem value="part" className="text-xs">
                part
              </SelectItem>
            </SelectContent>
          </Select>

          <label className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Switch
              checked={Boolean(item.persist)}
              onCheckedChange={(on) =>
                emitStorePatch(
                  item,
                  { persist: on ? { storage: 'local', version: 1 } : undefined },
                  props.onSave
                )
              }
            />
            <span>{zh ? '持久化' : 'persist'}</span>
          </label>
        </div>
      </CardContent>
    </Card>
  )
}
