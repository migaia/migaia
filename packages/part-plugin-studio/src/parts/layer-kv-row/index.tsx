/** Single inspector key-value row (`studio:layer-kv-row`) used for both `aria` and `style` entries. */
import { Badge } from '@migaia/part-plugin-shadcn/ui/badge'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { Input } from '@migaia/part-plugin-shadcn/ui/input'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { ILayerKvRow, INodePatch } from '../../studio-helpers/types.ts'

/** Props accepted by `StudioLayerKvRow`. */
type ILayerKvRowProps = {
  readonly item?: ILayerKvRow
  readonly readOnly?: boolean
  readonly onPatch?: (patch: INodePatch) => void
} & IRootProps

/** Emits a removal patch matching the row's layer kind (`aria` vs `style`). */
function emitRemove(item: ILayerKvRow, onPatch?: (patch: INodePatch) => void): void {
  if (item.kind === 'aria') onPatch?.({ op: 'remove-aria', name: item.key, immediate: true })
  else onPatch?.({ op: 'style', name: item.key, value: undefined, immediate: true })
}

export default definePart({
  escape: {
    reason: 'one row element editing a single aria or style entry of the selected node',
    kind: 'primitive'
  },
  examples: [
    {
      item: { kind: 'style', key: 'color', label: 'color', isBinding: false, displayValue: 'red' },
      readOnly: false
    }
  ],
  library: 'studio',
  component: 'StudioLayerKvRow',
  props: { item: 'object', readOnly: 'boolean' },
  events: ['patch'],
  eventPayloads: { patch: 'studio-action' }
})

/** Fine-grained key-value editor row for one `aria-*` or CSS `style` property. */
export function StudioLayerKvRow(props: ILayerKvRowProps) {
  const item = props.item
  if (!item) return null
  const readOnly = Boolean(props.readOnly)

  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      className="flex min-w-0 max-w-full items-center gap-1 text-xs"
    >
      <span className="w-20 shrink-0 truncate font-mono text-[11px]">{item.label}</span>
      {item.isBinding ? (
        <Badge variant="secondary" className="min-w-0 flex-1 truncate font-mono text-[10px]">
          {item.displayValue}
        </Badge>
      ) : (
        <Input
          disabled={readOnly}
          readOnly={readOnly}
          value={item.displayValue}
          onChange={(e) => {
            if (readOnly) return
            props.onPatch?.({ op: item.kind, name: item.key, value: e.target.value })
          }}
          className="h-7 min-w-0 flex-1 font-mono text-[11px]"
        />
      )}
      <Button
        variant="ghost"
        size="xs"
        disabled={readOnly}
        onClick={() => !readOnly && emitRemove(item, props.onPatch)}
      >
        ×
      </Button>
    </div>
  )
}
