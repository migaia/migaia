/** Shared shadcn RadioGroup part (`shadcn:radio-group`) backed by Radix RadioGroup. */
import { Circle } from 'lucide-react'
import * as RadioPrimitive from '@radix-ui/react-radio-group'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  normalizeNamedOptions,
  testIdAttr,
  type IRawOption,
  type IShadcnPartInput
} from '../../helpers.ts'

/** Props accepted by `ShadcnRadioGroup`. */
type IShadcnRadioGroupProps = {
  readonly value?: string
  readonly options?: readonly IRawOption[]
  readonly orientation?: 'vertical' | 'horizontal'
  readonly disabled?: boolean
  readonly testId?: string
  readonly onChange?: (value: string) => void
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix RadioGroup', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnRadioGroup',
  props: {
    value: 'string',
    options: 'array',
    orientation: { type: 'string', options: ['vertical', 'horizontal'] },
    disabled: 'boolean',
    testId: 'string'
  },
  events: ['change'],
  eventPayloads: { change: { type: 'string' } },
  editor: {
    category: 'form',
    title: { zh: '单选组', en: 'Radio Group' },
    label: 'Radio Group',
    description: {
      zh: '从多个互斥选项中单选的控件组',
      en: 'Mutually exclusive radio options backed by Radix RadioGroup.'
    },
    examples: [
      {
        value: 'standard',
        options: [
          { value: 'standard', label: { zh: '标准配送', en: 'Standard' } },
          { value: 'express', label: { zh: '加急配送', en: 'Express' } }
        ]
      },
      { orientation: 'vertical', disabled: true, testId: 'shadcn-radio-group' }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn Radix RadioGroup emitting the selected option string on `change`. */
export function ShadcnRadioGroup(props: IShadcnRadioGroupProps) {
  /** Normalized radio option entries. */
  const options = normalizeNamedOptions(props.options)
  /** Layout direction class for vertical or horizontal radio alignment. */
  const dirClass =
    props.orientation === 'horizontal' ? 'flex flex-wrap items-center gap-4' : 'grid gap-2'
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  return (
    <RadioPrimitive.Root
      data-slot="radio-group"
      value={props.value ?? ''}
      disabled={props.disabled}
      onValueChange={(next) => props.onChange?.(next)}
      className={`${dirClass} ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testAttr}
    >
      {options.map((opt) => (
        <label key={opt.value} className="inline-flex cursor-pointer items-center gap-2 text-sm">
          <RadioPrimitive.Item
            value={opt.value}
            disabled={opt.disabled}
            className="flex size-4 items-center justify-center rounded-full border border-input text-primary shadow-xs focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          >
            <RadioPrimitive.Indicator className="flex items-center justify-center">
              <Circle className="size-2 fill-current" />
            </RadioPrimitive.Indicator>
          </RadioPrimitive.Item>
          <span>{opt.label}</span>
        </label>
      ))}
    </RadioPrimitive.Root>
  )
}
