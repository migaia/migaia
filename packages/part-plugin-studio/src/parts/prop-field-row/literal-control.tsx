/**
 * Literal value input control rendered inside `StudioPropFieldRow` when a prop is not bound.
 * Supports `{ $t: string }` message references cleanly without ever rendering `"[object Object]"`.
 */
import { Badge } from '@migaia/part-plugin-shadcn/ui/badge'
import { Input } from '@migaia/part-plugin-shadcn/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@migaia/part-plugin-shadcn/ui/select'
import { Switch } from '@migaia/part-plugin-shadcn/ui/switch'
import type { INodePatch, IPropFieldRow } from '../../studio-helpers/types.ts'

/** Sentinel for Radix Select empty value. */
const UNSET = '__unset__'

/** True when `value` is a declarative `{ $t: string }` i18n message reference. */
function isMessageRef(value: unknown): value is { readonly $t: string } {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    '$t' in value &&
    typeof (value as { readonly $t?: unknown }).$t === 'string'
  )
}

/** Formats a prop value safely for text input display (never `"[object Object]"`). */
function safeStringDisplay(value: unknown): string {
  if (value === undefined || value === null) return ''
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value)
  }
  try {
    return JSON.stringify(value)
  } catch {
    return ''
  }
}

/** Props accepted by `LiteralControl`. */
type ILiteralControlProps = {
  readonly id?: string
  readonly item: IPropFieldRow
  readonly locale?: 'en' | 'zh'
  readonly onPatch?: (patch: INodePatch) => void
}

/** Renders the literal input control matching `item.type`, `$t` message refs, and `item.options`. */
export function LiteralControl(props: ILiteralControlProps) {
  const { id, item, onPatch } = props
  if (isMessageRef(item.rawValue)) {
    return (
      <div className="flex items-center gap-1.5">
        <Badge variant="secondary" className="shrink-0 font-mono text-[10px]">
          $t
        </Badge>
        <Input
          id={id}
          data-testid={`prop-t-input-${item.name}`}
          value={item.rawValue.$t}
          onChange={(e) => {
            const nextKey = e.target.value
            onPatch?.({
              op: 'prop',
              name: item.name,
              value: nextKey.trim().length > 0 ? { $t: nextKey } : ''
            })
          }}
          className="h-8 flex-1 font-mono text-xs"
        />
      </div>
    )
  }
  if (item.options) {
    return (
      <Select
        value={safeStringDisplay(item.rawValue ?? item.options[0] ?? UNSET)}
        onValueChange={(v) => onPatch?.({ op: 'prop', name: item.name, value: v, immediate: true })}
      >
        <SelectTrigger id={id} size="default" className="h-8 text-xs">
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
        id={id}
        checked={Boolean(item.rawValue)}
        onCheckedChange={(v) =>
          onPatch?.({ op: 'prop', name: item.name, value: Boolean(v), immediate: true })
        }
      />
    )
  }
  if (item.type === 'number') {
    return (
      <Input
        id={id}
        type="number"
        value={item.rawValue === undefined ? '' : safeStringDisplay(item.rawValue)}
        onChange={(e) => onPatch?.({ op: 'prop', name: item.name, value: Number(e.target.value) })}
        className="h-8 text-xs"
      />
    )
  }
  if (item.type === 'string') {
    return (
      <Input
        id={id}
        value={safeStringDisplay(item.rawValue)}
        onChange={(e) => onPatch?.({ op: 'prop', name: item.name, value: e.target.value })}
        className="h-8 text-xs"
      />
    )
  }
  return <span className="font-mono text-[10px] text-muted-foreground">({item.type})</span>
}
