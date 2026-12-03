/**
 * Literal value input control rendered inside `StudioPropFieldRow` when a prop is not bound. Text
 * props and `{ $t: string }` message references render side-by-side bilingual (`zh`/`en`) inputs
 * (`text-i18n-zh`, `text-i18n-en`) that commit through `set-i18n-text` instead of writing literal
 * UI strings into page metadata.
 */
import { Input } from '@migaia/part-plugin-shadcn/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@migaia/part-plugin-shadcn/ui/select'
import { Switch } from '@migaia/part-plugin-shadcn/ui/switch'
import { normalizeUiLocale } from '@migaia/part-host'
import { isMessageRefValue } from '../../studio-helpers/i18n-catalog.ts'
import { I18nInputPair } from '../../studio-helpers/i18n-input-pair.tsx'
import type { INodePatch, IPropFieldRow } from '../../studio-helpers/types.ts'

/** Sentinel for Radix Select empty value. */
const UNSET = '__unset__'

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

/**
 * Resolves the display label for an enum option from the part's declared `optionLabels` metadata,
 * falling back to the raw token when the owning part declares no localized label.
 */
function resolveOptionLabel(
  option: string,
  optionLabels: IPropFieldRow['optionLabels'],
  locale: 'en' | 'zh'
): string {
  const entry = optionLabels?.[option]
  if (entry === undefined) return option
  if (typeof entry === 'string') return entry
  return entry[locale] ?? entry.en ?? entry.zh ?? option
}

/** Props accepted by `LiteralControl`. */
type ILiteralControlProps = {
  readonly id?: string
  readonly item: IPropFieldRow
  readonly locale?: 'en' | 'zh'
  readonly readOnly?: boolean
  readonly onPatch?: (patch: INodePatch) => void
}

/** Renders the literal input control matching `item.type`, bilingual `$t` text, and `item.options`. */
export function LiteralControl(props: ILiteralControlProps) {
  const { id, item, onPatch } = props
  const locale = normalizeUiLocale(props.locale)
  const readOnly = Boolean(props.readOnly)

  if (item.isTextProp === true || isMessageRefValue(item.rawValue)) {
    /**
     * Text shown while no catalog value is known: the literal itself, or undefined for a message
     * reference whose catalog value has not loaded yet (the input keeps its draft).
     */
    const fallbackText = typeof item.rawValue === 'string' ? item.rawValue : undefined
    const refKey = item.i18nKey ?? (isMessageRefValue(item.rawValue) ? item.rawValue.$t : '')
    return (
      <I18nInputPair
        nodeId={item.nodeId}
        id={id}
        zh={item.i18nZh ?? fallbackText}
        en={item.i18nEn ?? fallbackText}
        refKey={refKey}
        zhTestId="text-i18n-zh"
        enTestId="text-i18n-en"
        locale={locale}
        readOnly={readOnly}
        onCommit={({ zh, en }) => {
          onPatch?.({
            op: 'i18n-text',
            kind: 'prop',
            name: item.name,
            key: refKey,
            zh,
            en,
            immediate: true
          })
        }}
      />
    )
  }
  if (item.options) {
    return (
      <Select
        disabled={readOnly}
        value={safeStringDisplay(item.rawValue ?? item.options[0] ?? UNSET)}
        onValueChange={(v) => {
          if (readOnly) return
          onPatch?.({ op: 'prop', name: item.name, value: v, immediate: true })
        }}
      >
        <SelectTrigger id={id} disabled={readOnly} size="default" className="h-8 text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {item.options.map((opt) => (
            <SelectItem key={opt} value={opt} className="text-xs">
              {resolveOptionLabel(opt, item.optionLabels, locale)}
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
        disabled={readOnly}
        checked={Boolean(item.rawValue)}
        onCheckedChange={(v) => {
          if (readOnly) return
          onPatch?.({ op: 'prop', name: item.name, value: Boolean(v), immediate: true })
        }}
      />
    )
  }
  if (item.type === 'number') {
    return (
      <Input
        id={id}
        type="number"
        disabled={readOnly}
        readOnly={readOnly}
        value={item.rawValue === undefined ? '' : safeStringDisplay(item.rawValue)}
        onChange={(e) => {
          if (readOnly) return
          onPatch?.({ op: 'prop', name: item.name, value: Number(e.target.value) })
        }}
        className="h-8 text-xs"
      />
    )
  }
  if (item.type === 'string') {
    return (
      <Input
        id={id}
        disabled={readOnly}
        readOnly={readOnly}
        value={safeStringDisplay(item.rawValue)}
        onChange={(e) => {
          if (readOnly) return
          onPatch?.({ op: 'prop', name: item.name, value: e.target.value })
        }}
        className="h-8 text-xs"
      />
    )
  }
  return <span className="font-mono text-[10px] text-muted-foreground">({item.type})</span>
}
