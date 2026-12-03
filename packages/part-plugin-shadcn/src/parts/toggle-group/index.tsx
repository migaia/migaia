/** Shared shadcn ToggleGroup part (`shadcn:toggle-group`) supporting single and multiple selection. */
import { ToggleGroup, ToggleGroupItem } from '../../ui/toggle-group.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  normalizeNamedOptions,
  testIdAttr,
  type IRawOption,
  type IShadcnPartInput
} from '../../helpers.ts'

/** Props accepted by `ShadcnToggleGroup`. */
type IShadcnToggleGroupProps = {
  readonly type?: 'single' | 'multiple'
  readonly value?: string | readonly string[]
  readonly options?: readonly IRawOption[]
  readonly variant?: 'default' | 'outline'
  readonly size?: 'default' | 'sm' | 'lg'
  readonly disabled?: boolean
  readonly testId?: string
  readonly onChange?: (value: string | readonly string[]) => void
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix ToggleGroup', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnToggleGroup',
  props: {
    type: { type: 'string', options: ['single', 'multiple'] },
    value: 'any',
    options: 'array',
    variant: { type: 'string', options: ['default', 'outline'] },
    size: { type: 'string', options: ['default', 'sm', 'lg'] },
    disabled: 'boolean',
    testId: 'string'
  },
  events: ['change'],
  eventPayloads: {
    change: { type: 'string', reason: 'an array of strings when type is multiple' }
  },
  editor: {
    category: 'form',
    title: { zh: '切换按钮组', en: 'Toggle Group' },
    label: 'Toggle Group',
    description: {
      zh: '支持单选或多选的切换按钮组',
      en: 'Segmented group of single- or multi-select toggle buttons.'
    },
    examples: [
      {
        type: 'single',
        value: 'left',
        options: [
          { value: 'left', label: { zh: '左对齐', en: 'Left' } },
          { value: 'center', label: { zh: '居中', en: 'Center' } },
          { value: 'right', label: { zh: '右对齐', en: 'Right' } }
        ],
        variant: 'outline'
      },
      { size: 'default', disabled: true, testId: 'shadcn-toggle-group' }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn Radix ToggleGroup emitting string (single) or string[] (multiple) on `change`. */
export function ShadcnToggleGroup(props: IShadcnToggleGroupProps) {
  /** Normalized toggle item definitions. */
  const items = normalizeNamedOptions(props.options)
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  if (props.type === 'multiple') {
    /** Controlled multi-selection string array. */
    const multiValue = Array.isArray(props.value) ? [...props.value] : []
    return (
      <ToggleGroup
        type="multiple"
        value={multiValue}
        variant={props.variant ?? 'default'}
        size={props.size ?? 'default'}
        disabled={props.disabled}
        onValueChange={(next) => props.onChange?.(next)}
        className={props.className}
        style={props.style}
        {...(props.attrs as object)}
        {...testAttr}
      >
        {items.map((opt) => (
          <ToggleGroupItem key={opt.value} value={opt.value} disabled={opt.disabled}>
            {opt.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    )
  }
  return (
    <ToggleGroup
      type="single"
      value={typeof props.value === 'string' ? props.value : ''}
      variant={props.variant ?? 'default'}
      size={props.size ?? 'default'}
      disabled={props.disabled}
      onValueChange={(next) => props.onChange?.(next)}
      className={props.className}
      style={props.style}
      {...(props.attrs as object)}
      {...testAttr}
    >
      {items.map((opt) => (
        <ToggleGroupItem key={opt.value} value={opt.value} disabled={opt.disabled}>
          {opt.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
