import { useCallback, type MouseEvent } from 'react'
import { Checkbox } from '@migaia/part-plugin-shadcn/ui/checkbox'
import { definePart, type IRootProps } from '@migaia/part-host'

/** One selectable SKU entry displayed by `SkuPickerControl`. */
export type ISkuPickerOption = {
  readonly sku: string
  readonly label: string
}

/** Default realistic catalog SKUs offered for bundle composition. */
const DEFAULT_BUNDLE_SKUS: readonly ISkuPickerOption[] = [
  { sku: 'AUR-1001-0001', label: 'Aurora Studio ANC — Obsidian Black' },
  { sku: 'AUR-1001-0002', label: 'Aurora Studio ANC — Arctic Silver' },
  { sku: 'KES-1002-01', label: 'Kestrel Planar Open-Back Monitors' },
  { sku: 'NOR-1003-01', label: 'Nordic Ultrabook 14 Pro' },
  { sku: 'VAN-1010-01', label: 'Vanguard Ballistic Commuter Pack 24L' }
]

/** Props accepted by `SkuPickerControl`. */
export type ISkuPickerControlProps = {
  readonly name?: string
  readonly value?: readonly string[]
  readonly options?: readonly ISkuPickerOption[]
  readonly disabled?: boolean
  readonly testId?: string
  readonly onChange?: (next: readonly string[]) => void
} & IRootProps

/** Toggles `sku` inside `selected` in a single O(n) pass. */
function toggleSkuSelection(selected: readonly string[], sku: string): readonly string[] {
  let exists = false
  const out: string[] = []
  for (const item of selected) {
    if (item === sku) exists = true
    else out.push(item)
  }
  if (!exists) out.push(sku)
  return out
}

export default definePart({
  component: 'SkuPickerControl',
  props: {
    name: 'string',
    value: 'array',
    options: 'array',
    disabled: 'boolean',
    testId: 'string'
  },
  events: ['change'],
  eventPayloads: {
    change: { type: 'shape', fields: { value: { type: 'arrayOf', item: 'string' } } }
  }
})

/**
 * Custom bundle SKU multi-select control; a metadata `field` node supplies value, change and the
 * ARIA attributes via `attrs`.
 */
export function SkuPickerControl(props: ISkuPickerControlProps) {
  /** Active field name registered in the owning form. */
  const fieldName = props.name ?? 'bundleSkus'
  /** Active selected SKU codes. */
  const selected = Array.isArray(props.value) ? props.value : []
  /** Change handler from the owning field node. */
  const onChange = props.onChange
  /** Toggles the SKU named by the clicked checkbox's `data-sku`. */
  const toggleSku = useCallback(
    (event: MouseEvent<HTMLButtonElement>) =>
      onChange?.(toggleSkuSelection(selected, event.currentTarget.dataset.sku ?? '')),
    [onChange, selected]
  )
  /** O(1) lookup set for checked state rendering. */
  const selectedSet = new Set(selected)
  /** Candidate bundle SKUs. */
  const options =
    Array.isArray(props.options) && props.options.length > 0 ? props.options : DEFAULT_BUNDLE_SKUS

  return (
    <div
      role="group"
      tabIndex={-1}
      aria-label="Bundle SKUs"
      {...(props.attrs as object)}
      data-testid={props.testId ?? 'sku-picker-control'}
      style={props.style}
      className={`space-y-1.5 rounded-md border p-2.5 border-input aria-invalid:border-destructive ${props.className ?? ''}`}
    >
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>Bundle SKUs (select at least 2)</span>
        <span data-testid="sku-picker-count" className="font-mono">
          {selected.length} selected
        </span>
      </div>
      <div className="grid gap-1.5">
        {options.map((opt) => (
          <label key={opt.sku} className="flex cursor-pointer items-center gap-2 text-xs">
            <Checkbox
              name={fieldName}
              data-testid={`bundle-sku-${opt.sku}`}
              checked={selectedSet.has(opt.sku)}
              disabled={props.disabled}
              data-sku={opt.sku}
              onClick={toggleSku}
            />
            <span className="font-mono text-[11px] text-muted-foreground">{opt.sku}</span>
            <span>{opt.label}</span>
          </label>
        ))}
      </div>
    </div>
  )
}
