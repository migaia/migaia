/**
 * Literal value input control rendered inside `StudioPropFieldRow` when a prop is not bound.
 */
import { Input } from '@migaia/part-plugin-shadcn/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@migaia/part-plugin-shadcn/ui/select'
import { Switch } from '@migaia/part-plugin-shadcn/ui/switch'
import type { INodePatch, IPropFieldRow } from '../../types.ts'

/** Sentinel for Radix Select empty value. */
const UNSET = '__unset__'

/** Props accepted by `LiteralControl`. */
type ILiteralControlProps = {
  readonly item: IPropFieldRow
  readonly onPatch?: (patch: INodePatch) => void
}

/** Renders the literal input control matching `item.type` and optional `item.options`. */
export function LiteralControl(props: ILiteralControlProps) {
  const { item, onPatch } = props
  if (item.options) {
    return (
      <Select
        value={String(item.rawValue ?? item.options[0] ?? UNSET)}
        onValueChange={(v) => onPatch?.({ op: 'prop', name: item.name, value: v, immediate: true })}
      >
        <SelectTrigger size="sm" className="h-7 text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {item.options.map((opt) => (
            <SelectItem key={opt} value={opt} className="text-xs">
              {opt}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    )
  }
  if (item.type === 'boolean') {
    return (
      <Switch
        checked={Boolean(item.rawValue)}
        onCheckedChange={(v) => onPatch?.({ op: 'prop', name: item.name, value: Boolean(v), immediate: true })}
      />
    )
  }
  if (item.type === 'number') {
    return (
      <Input
        type="number"
        value={item.rawValue === undefined ? '' : String(item.rawValue)}
        onChange={(e) => onPatch?.({ op: 'prop', name: item.name, value: Number(e.target.value) })}
        className="h-7 text-xs"
      />
    )
  }
  if (item.type === 'string') {
    return (
      <Input
        value={String(item.rawValue ?? '')}
        onChange={(e) => onPatch?.({ op: 'prop', name: item.name, value: e.target.value })}
        className="h-7 text-xs"
      />
    )
  }
  return <span className="font-mono text-[10px] text-muted-foreground">({item.type} — bind from dropdown)</span>
}
