/** Literal value input control rendered inside `StudioPropFieldRow` when a prop is not bound. */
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

/** Human-readable Chinese labels for common enum option values. */
const ZH_OPTION_LABELS: Readonly<Record<string, string>> = {
  default: '默认',
  xs: '极小',
  sm: '小',
  md: '中',
  lg: '大',
  xl: '特大',
  icon: '图标',
  outline: '描边',
  secondary: '次要',
  ghost: '透明',
  destructive: '危险',
  link: '链接',
  row: '横向',
  column: '纵向',
  col: '纵向',
  left: '左对齐',
  center: '居中',
  right: '右对齐',
  start: '起始',
  end: '末尾',
  between: '两端对齐',
  stretch: '拉伸',
  muted: '次要文本',
  primary: '主色',
  mono: '等宽'
}

/** Props accepted by `LiteralControl`. */
type ILiteralControlProps = {
  readonly id?: string
  readonly item: IPropFieldRow
  readonly locale?: 'en' | 'zh'
  readonly onPatch?: (patch: INodePatch) => void
}

/** Renders the literal input control matching `item.type` and optional `item.options`. */
export function LiteralControl(props: ILiteralControlProps) {
  const { id, item, locale, onPatch } = props
  if (item.options) {
    return (
      <Select
        value={String(item.rawValue ?? item.options[0] ?? UNSET)}
        onValueChange={(v) => onPatch?.({ op: 'prop', name: item.name, value: v, immediate: true })}
      >
        <SelectTrigger id={id} size="default" className="h-8 text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {item.options.map((opt) => (
            <SelectItem key={opt} value={opt} className="text-xs">
              {locale === 'zh' ? (ZH_OPTION_LABELS[opt] ?? opt) : opt}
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
        value={item.rawValue === undefined ? '' : String(item.rawValue)}
        onChange={(e) => onPatch?.({ op: 'prop', name: item.name, value: Number(e.target.value) })}
        className="h-8 text-xs"
      />
    )
  }
  if (item.type === 'string') {
    return (
      <Input
        id={id}
        value={String(item.rawValue ?? '')}
        onChange={(e) => onPatch?.({ op: 'prop', name: item.name, value: e.target.value })}
        className="h-8 text-xs"
      />
    )
  }
  return (
    <span className="font-mono text-[10px] text-muted-foreground">
      ({item.type} — bind from dropdown)
    </span>
  )
}
