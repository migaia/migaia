/**
 * Single DataTable column editor row (`studio:column-row`): edits field, header, order,
 * format/align, button action, template link, or delegates `format: 'custom'` to
 * `StudioColumnCellConfig`.
 */
import { Badge } from '@migaia/part-plugin-shadcn/ui/badge'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { Input } from '@migaia/part-plugin-shadcn/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@migaia/part-plugin-shadcn/ui/select'
import { definePart, type IRootProps } from '@migaia/part-host'
import { COLUMN_FORMATS } from '../../studio-helpers/tree.ts'
import type { IColumn, IColumnRowItem, INodePatch } from '../../studio-helpers/types.ts'
import { StudioColumnCellConfig } from '../column-cell-config/index.tsx'

/** Props accepted by `StudioColumnRow`. */
type IColumnRowProps = {
  readonly item?: IColumnRowItem
  readonly readOnly?: boolean
  readonly onPatch?: (patch: INodePatch) => void
  readonly onSelectNode?: (detail: { id: string; scroll: boolean }) => void
} & IRootProps

/** Handles column format changes, initializing or clearing custom cell fields as needed. */
function handleFormatChange(
  item: IColumnRowItem,
  nextFormat: string,
  onPatch?: (patch: INodePatch) => void
): void {
  const typed = nextFormat as IColumn['format']
  if (typed === 'custom') {
    onPatch?.({
      op: 'column-update',
      index: item.index,
      patch: { format: 'custom', cell: item.column.cell ?? item.cellParts[0]?.id },
      immediate: true
    })
  } else {
    onPatch?.({
      op: 'column-update',
      index: item.index,
      patch: { format: typed },
      clearCustom: true,
      immediate: true
    })
  }
}

export default definePart({
  examples: [{ item: { key: 'status', index: 0 } }],
  library: 'studio',
  component: 'StudioColumnRow',
  props: { item: 'object', readOnly: 'boolean' },
  events: ['patch', 'selectNode'],
  eventPayloads: { patch: 'studio-action', selectNode: 'studio-action' }
})

/** Fine-grained editor card for one DataTable column definition. */
export function StudioColumnRow(props: IColumnRowProps) {
  const item = props.item
  if (!item) return null
  const readOnly = Boolean(props.readOnly)

  const { index, column, cellParts } = item
  const format = column.format ?? 'text'

  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      className="flex flex-col gap-1.5 rounded-md border border-border bg-card p-2 text-xs"
    >
      <div className="flex items-center gap-1">
        <Input
          disabled={readOnly}
          readOnly={readOnly}
          value={column.field}
          onChange={(e) =>
            !readOnly &&
            props.onPatch?.({ op: 'column-update', index, patch: { field: e.target.value } })
          }
          placeholder="field"
          className="h-7 flex-1 font-mono text-[11px]"
        />
        <Input
          disabled={readOnly}
          readOnly={readOnly}
          value={column.header}
          onChange={(e) =>
            !readOnly &&
            props.onPatch?.({ op: 'column-update', index, patch: { header: e.target.value } })
          }
          placeholder="header"
          className="h-7 flex-1 text-[11px]"
        />
        <Button
          variant="ghost"
          size="xs"
          disabled={readOnly || item.isFirst}
          onClick={() =>
            !readOnly && props.onPatch?.({ op: 'column-move', index, delta: -1, immediate: true })
          }
        >
          ↑
        </Button>
        <Button
          variant="ghost"
          size="xs"
          disabled={readOnly || item.isLast}
          onClick={() =>
            !readOnly && props.onPatch?.({ op: 'column-move', index, delta: 1, immediate: true })
          }
        >
          ↓
        </Button>
        <Button
          variant="ghost"
          size="xs"
          disabled={readOnly}
          onClick={() =>
            !readOnly && props.onPatch?.({ op: 'column-remove', index, immediate: true })
          }
        >
          ×
        </Button>
      </div>

      {column.template ? (
        <div className="flex items-center justify-between rounded bg-muted/60 px-2 py-1">
          <Badge variant="secondary" className="font-mono text-[10px]">
            template ({item.templateNodeCount} nodes)
          </Badge>
          <Button
            variant="outline"
            size="xs"
            onClick={() => props.onSelectNode?.({ id: column.template!.id, scroll: true })}
          >
            Inspect
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-1.5">
            <Select
              disabled={readOnly}
              value={format}
              onValueChange={(v) => !readOnly && handleFormatChange(item, v, props.onPatch)}
            >
              <SelectTrigger disabled={readOnly} size="sm" className="h-7 flex-1 text-[11px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {COLUMN_FORMATS.map((f) => (
                  <SelectItem key={f} value={f} className="text-xs">
                    {f}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              disabled={readOnly}
              value={column.align ?? 'left'}
              onValueChange={(v) =>
                !readOnly &&
                props.onPatch?.({
                  op: 'column-update',
                  index,
                  patch: { align: v as IColumn['align'] },
                  immediate: true
                })
              }
            >
              <SelectTrigger disabled={readOnly} size="sm" className="h-7 w-20 text-[11px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="left" className="text-xs">
                  left
                </SelectItem>
                <SelectItem value="center" className="text-xs">
                  center
                </SelectItem>
                <SelectItem value="right" className="text-xs">
                  right
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          {format === 'custom' ? (
            <StudioColumnCellConfig
              index={index}
              cell={column.cell}
              cellProps={column.cellProps}
              cellParts={cellParts}
              onPatch={props.onPatch}
            />
          ) : null}
          {format === 'button' ? (
            <div className="flex gap-1">
              <Input
                disabled={readOnly}
                readOnly={readOnly}
                value={column.label ?? ''}
                onChange={(e) =>
                  !readOnly &&
                  props.onPatch?.({ op: 'column-update', index, patch: { label: e.target.value } })
                }
                placeholder="label"
                className="h-7 flex-1 text-[11px]"
              />
              <Input
                disabled={readOnly}
                readOnly={readOnly}
                value={column.action ?? ''}
                onChange={(e) =>
                  !readOnly &&
                  props.onPatch?.({ op: 'column-update', index, patch: { action: e.target.value } })
                }
                placeholder="action"
                className="h-7 flex-1 font-mono text-[11px]"
              />
            </div>
          ) : null}
        </div>
      )}
    </div>
  )
}
