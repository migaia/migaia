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
import { definePart, normalizeUiLocale, type IRootProps } from '@migaia/part-host'
import { studioMessages } from '../../studio-helpers/messages.ts'
import type { IStoreCardItem } from '../../studio-helpers/types.ts'

/** Returns the localized display label for a store lifecycle scope (`app`/`page`/`section`/`part`). */
function localizeStoreScope(
  scope: string,
  catalog: (typeof studioMessages)['en'] | (typeof studioMessages)['zh']
): string {
  switch (scope) {
    case 'app':
      return catalog.storeScopeApp
    case 'page':
      return catalog.storeScopePage
    case 'section':
      return catalog.storeScopeSection
    case 'part':
      return catalog.storeScopePart
    default:
      return scope
  }
}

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
  examples: [{ item: {} }],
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
  /** Localized catalog for the active UI locale. */
  const catalog = studioMessages[normalizeUiLocale(props.locale)]

  return (
    <Card
      {...(props.attrs as object)}
      style={props.style}
      data-testid={item.testid}
      className="gap-1.5 py-2"
    >
      <CardContent className="flex flex-col gap-2 px-2.5 py-0 text-xs">
        <div className="flex items-center justify-between gap-1">
          {item.title ? (
            <span className="truncate font-semibold">{item.title}</span>
          ) : (
            <code className="truncate font-mono font-semibold">{item.id}</code>
          )}
          <Button variant="ghost" size="sm" onClick={() => props.onOpen?.(item.path)}>
            {catalog.openBtn}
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
              <SelectValue>{localizeStoreScope(item.scope, catalog)}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="app" className="text-xs">
                {catalog.storeScopeApp}
              </SelectItem>
              <SelectItem value="page" className="text-xs">
                {catalog.storeScopePage}
              </SelectItem>
              <SelectItem value="section" className="text-xs">
                {catalog.storeScopeSection}
              </SelectItem>
              <SelectItem value="part" className="text-xs">
                {catalog.storeScopePart}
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
            <span>{catalog.storePersistLabel}</span>
          </label>
        </div>
      </CardContent>
    </Card>
  )
}
