/** Single inspector key-value row (`studio:layer-kv-row`) used for both `aria` and `style` entries. */
import { Badge } from '@migaia/part-plugin-shadcn/ui/badge'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { Input } from '@migaia/part-plugin-shadcn/ui/input'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { ILayerKvRow, INodePatch } from '../../studio-helpers/types.ts'

/** Props accepted by `StudioLayerKvRow`. */
type ILayerKvRowProps = {
  readonly item?: ILayerKvRow
  readonly onPatch?: (patch: INodePatch) => void
} & IRootProps

/** Emits a removal patch matching the row's layer kind (`aria` vs `style`). */
function emitRemove(item: ILayerKvRow, onPatch?: (patch: INodePatch) => void): void {
  if (item.kind === 'aria') onPatch?.({ op: 'remove-aria', name: item.key, immediate: true })
  else onPatch?.({ op: 'style', name: item.key, value: undefined, immediate: true })
}

export default definePart({
  examples: [{ title: 'layer-kv-row' }],
  library: 'studio',
  component: 'StudioLayerKvRow',
  props: { item: 'object' },
  events: ['patch'],
  eventPayloads: { patch: 'studio-action' }
})

/** Fine-grained key-value editor row for one `aria-*` or CSS `style` property. */
export function StudioLayerKvRow(props: ILayerKvRowProps) {
  const item = props.item
  if (!item) return null

  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      className="flex items-center gap-1 text-xs"
    >
      <span className="w-24 shrink-0 truncate font-mono text-[11px]">{item.label}</span>
      {item.isBinding ? (
        <Badge variant="secondary" className="flex-1 truncate font-mono text-[10px]">
          {item.displayValue}
        </Badge>
      ) : (
        <Input
          value={item.displayValue}
          onChange={(e) =>
            props.onPatch?.({ op: item.kind, name: item.key, value: e.target.value })
          }
          className="h-7 flex-1 font-mono text-[11px]"
        />
      )}
      <Button variant="ghost" size="xs" onClick={() => emitRemove(item, props.onPatch)}>
        ×
      </Button>
    </div>
  )
}
