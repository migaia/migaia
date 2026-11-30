/**
 * Single inspector prop row (`studio:prop-field-row`): edits one node prop as either a literal
 * control (`LiteralControl`) or a reactive binding.
 */
import { Badge } from '@migaia/part-plugin-shadcn/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@migaia/part-plugin-shadcn/ui/select'
import { definePart, type IRootProps } from '@migaia/part-host'
import { humanPropLabel } from '../../studio-helpers/human-labels.ts'
import { studioMessages } from '../../studio-helpers/messages.ts'
import type { IBinding, INodePatch, IPropFieldRow } from '../../studio-helpers/types.ts'
import { LiteralControl } from './literal-control.tsx'

/** Sentinel for literal prop mode. */
const LITERAL = '__literal__'

/** Props accepted by `StudioPropFieldRow`. */
type IPropFieldRowProps = {
  readonly item?: IPropFieldRow
  readonly locale?: 'en' | 'zh'
  readonly onPatch?: (patch: INodePatch) => void
} & IRootProps

/** Emits a binding update (or clears the binding back to literal mode). */
function handleBindChange(
  name: string,
  value: string,
  onPatch?: (patch: INodePatch) => void
): void {
  if (value === LITERAL) onPatch?.({ op: 'bind', name, binding: undefined, immediate: true })
  else onPatch?.({ op: 'bind', name, binding: JSON.parse(value) as IBinding, immediate: true })
}

export default definePart({
  examples: [{ item: {} }],
  library: 'studio',
  component: 'StudioPropFieldRow',
  props: { item: 'object', locale: 'string' },
  events: ['patch'],
  eventPayloads: { patch: 'studio-action' }
})

/**
 * Fine-grained inspector row for editing one part prop or binding it to
 * store/derive/context/resource.
 */
export function StudioPropFieldRow(props: IPropFieldRowProps) {
  const item = props.item
  if (!item) return null
  const locale: 'en' | 'zh' = props.locale === 'zh' ? 'zh' : 'en'
  const inputId = `prop-input-${item.name}`

  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3 text-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={inputId} className="text-xs font-medium text-foreground">
          {humanPropLabel(item.name, locale)}
        </label>
        {item.isItem ? (
          <Badge variant="secondary" className="font-mono text-[10px]">
            $item.{item.itemField}
          </Badge>
        ) : (
          <Select
            value={item.boundKey}
            onValueChange={(v) => handleBindChange(item.name, v, props.onPatch)}
          >
            <SelectTrigger size="default" className="h-8 w-40 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={LITERAL} className="text-xs">
                {studioMessages[locale].fixedValue}
              </SelectItem>
              {item.bindOptions.map((opt) => (
                <SelectItem key={opt.value} value={opt.value} className="font-mono text-xs">
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>
      {!item.bound && !item.isItem ? (
        <LiteralControl id={inputId} item={item} locale={locale} onPatch={props.onPatch} />
      ) : null}
    </div>
  )
}
