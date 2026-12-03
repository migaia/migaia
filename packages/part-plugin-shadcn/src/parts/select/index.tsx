/**
 * Shared shadcn Select part (`shadcn:select`) backed by Radix Select with string or `{ value, label
 * }` options.
 */
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'

/** Sentinel value used for a disabled placeholder option when no options are provided. */
const NONE_SENTINEL = '__shadcn_select_none__'

/**
 * Sentinel value encoding an option whose raw value is the empty string (Radix forbids empty item
 * values).
 */
const EMPTY_VALUE_SENTINEL = '__shadcn_select_empty__'

/** Normalized select option shape. */
type ISelectOption = {
  readonly value: string
  readonly label: string
}

/**
 * Raw option entry: a string, `{ value, label }`, or an API record read through `valueKey` /
 * `labelKey`.
 */
type IRawSelectOption = string | ISelectOption | Readonly<Record<string, unknown>>

/** Props accepted by `ShadcnSelect`. */
type IShadcnSelectProps = {
  readonly value?: string
  readonly options?: readonly IRawSelectOption[]
  /** Record key holding the option value (default `value`), e.g. `id` for API records. */
  readonly valueKey?: string
  /** Record key holding the option label (default `label`), e.g. `name` for API records. */
  readonly labelKey?: string
  readonly placeholder?: string
  readonly disabled?: boolean
  readonly size?: 'default' | 'sm'
  readonly testId?: string
  readonly onChange?: (value: string) => void
} & IRootProps

/**
 * Normalizes string or object options in one O(n) pass and reports whether `target` matches an
 * option.
 */
function resolveOptions(
  raw: readonly IRawSelectOption[] | undefined,
  target: string | undefined,
  valueKey: string,
  labelKey: string
): { readonly items: readonly ISelectOption[]; readonly matched: boolean } {
  /** Accumulated normalized option list. */
  const items: ISelectOption[] = []
  /** Tracks whether `target` matches any normalized option value. */
  let matched = false
  if (raw) {
    for (let i = 0; i < raw.length; i += 1) {
      const entry = raw[i]
      const value =
        typeof entry === 'string'
          ? entry
          : String((entry as Readonly<Record<string, unknown>>)[valueKey] ?? '')
      const label =
        typeof entry === 'string'
          ? entry
          : String((entry as Readonly<Record<string, unknown>>)[labelKey] ?? value)
      const encoded = value === '' ? EMPTY_VALUE_SENTINEL : value
      if (target !== undefined && value === target) matched = true
      items.push({ value: encoded, label })
    }
  }
  return { items, matched }
}

/** Decodes a Radix Select value back to the caller's string value. */
function decodeSelectValue(encoded: string): string {
  return encoded === EMPTY_VALUE_SENTINEL ? '' : encoded
}

export default definePart({
  escape: { reason: 'wraps Radix Select', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnSelect',
  props: {
    value: 'string',
    options: 'array',
    valueKey: 'string',
    labelKey: 'string',
    placeholder: 'string',
    disabled: 'boolean',
    size: {
      type: 'string',
      options: ['default', 'sm'],
      optionLabels: {
        default: { zh: '默认', en: 'Default' },
        sm: { zh: '小', en: 'Small' }
      }
    },
    testId: 'string'
  },
  events: ['change'],
  eventPayloads: { change: { type: 'string' } },
  editor: {
    category: 'form',
    title: { zh: '下拉选择', en: 'Select' },
    label: 'Select',
    description: {
      zh: '从下拉列表中选择一项的选择器',
      en: 'Dropdown single-select control backed by Radix Select.'
    },
    examples: [
      {
        placeholder: { zh: '请选择选项', en: 'Select option' },
        options: [
          { zh: '低', en: 'Low' },
          { zh: '中', en: 'Medium' },
          { zh: '高', en: 'High' }
        ]
      },
      {
        value: 'u2',
        options: [
          { id: 'u1', name: 'Ada' },
          { id: 'u2', name: 'Lin' }
        ],
        valueKey: 'id',
        labelKey: 'name',
        disabled: true,
        size: 'default',
        testId: 'shadcn-select'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn Radix Select wrapper emitting the chosen option value on `change`. */
export function ShadcnSelect(props: IShadcnSelectProps) {
  /** Normalized options and whether `props.value` is present among them. */
  const resolved = resolveOptions(
    props.options,
    props.value,
    props.valueKey ?? 'value',
    props.labelKey ?? 'label'
  )
  /** Controlled Radix value, keeping empty-list and placeholder states valid. */
  const encodedValue =
    resolved.items.length === 0
      ? NONE_SENTINEL
      : resolved.matched
        ? props.value === ''
          ? EMPTY_VALUE_SENTINEL
          : props.value
        : props.placeholder
          ? ''
          : resolved.items[0].value
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined

  return (
    <Select
      value={encodedValue}
      disabled={props.disabled}
      onValueChange={(next) => {
        if (next !== NONE_SENTINEL) props.onChange?.(decodeSelectValue(next))
      }}
    >
      <SelectTrigger
        size={props.size ?? 'default'}
        className={props.className}
        {...(props.attrs as object)}
        {...testAttr}
        style={props.style}
      >
        <SelectValue placeholder={props.placeholder} />
      </SelectTrigger>
      <SelectContent>
        {resolved.items.length === 0 ? (
          <SelectItem value={NONE_SENTINEL} disabled>
            (none)
          </SelectItem>
        ) : (
          resolved.items.map((opt) => (
            <SelectItem key={opt.value} value={opt.value}>
              {opt.label}
            </SelectItem>
          ))
        )}
      </SelectContent>
    </Select>
  )
}
