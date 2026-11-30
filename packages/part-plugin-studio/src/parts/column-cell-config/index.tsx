/**
 * Custom cell-part picker and JSON-literal `cellProps` editor (`studio:column-cell-config`) for
 * DataTable columns with `format: 'custom'`.
 */
import { useState } from 'react'
import { Input } from '@migaia/part-plugin-shadcn/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@migaia/part-plugin-shadcn/ui/select'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { INodePatch, IUnit } from '../../studio-helpers/types.ts'

/** Sentinel for Radix Select when no custom cell part is selected yet. */
const UNSET = '__unset__'

/** Props accepted by `StudioColumnCellConfig`. */
type IColumnCellConfigProps = {
  readonly index?: number
  readonly cell?: string
  readonly cellProps?: Record<string, unknown>
  readonly cellParts?: readonly IUnit[]
  readonly onPatch?: (patch: INodePatch) => void
} & IRootProps

/** Parses `cellProps` JSON text and commits valid objects (or clears on empty input). */
function commitCellProps(
  raw: string,
  index: number,
  setText: (v: string) => void,
  setErr: (v: string) => void,
  onPatch?: (patch: INodePatch) => void
): void {
  setText(raw)
  const trimmed = raw.trim()
  if (!trimmed) {
    setErr('')
    onPatch?.({ op: 'column-update', index, patch: { cellProps: undefined }, immediate: false })
    return
  }
  try {
    const parsed = JSON.parse(trimmed)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      setErr('')
      onPatch?.({ op: 'column-update', index, patch: { cellProps: parsed }, immediate: false })
    } else {
      setErr('JSON object required')
    }
  } catch {
    setErr('Invalid JSON')
  }
}

export default definePart({
  examples: [{ title: 'column-cell-config' }],
  library: 'studio',
  component: 'StudioColumnCellConfig',
  props: {
    index: 'number',
    cell: 'string',
    cellProps: 'object',
    cellParts: 'array'
  },
  events: ['patch'],
  eventPayloads: { patch: 'studio-action' }
})

/** Cell-part Select and validated `cellProps` JSON input for a `custom` DataTable column. */
export function StudioColumnCellConfig(props: IColumnCellConfigProps) {
  const index = props.index ?? 0
  const cellParts = props.cellParts ?? []
  /** Local draft string for JSON-literal `cellProps`. */
  const [text, setText] = useState(() => (props.cellProps ? JSON.stringify(props.cellProps) : ''))
  /** Validation message when draft text is not a JSON object. */
  const [err, setErr] = useState('')

  return (
    <div {...(props.attrs as object)} style={props.style} className="flex flex-col gap-1">
      <Select
        value={props.cell ?? UNSET}
        onValueChange={(v) =>
          props.onPatch?.({
            op: 'column-update',
            index,
            patch: { cell: v === UNSET ? undefined : v },
            immediate: true
          })
        }
      >
        <SelectTrigger size="sm" className="h-7 font-mono text-[11px]">
          <SelectValue placeholder="select cell part" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={UNSET} className="text-xs">
            (none)
          </SelectItem>
          {cellParts.map((cp) => (
            <SelectItem key={cp.id} value={cp.id} className="font-mono text-xs">
              {cp.id}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Input
        value={text}
        onChange={(e) => commitCellProps(e.target.value, index, setText, setErr, props.onPatch)}
        placeholder='{"max": 240}'
        className="h-7 font-mono text-[11px]"
      />
      {err ? <span className="text-[10px] text-destructive">{err}</span> : null}
    </div>
  )
}
