/**
 * Shared shadcn RadioGroup root part (`shadcn:radio-group`) backed by Radix RadioGroup: holds the
 * picked value. Metadata composes one `shadcn:radio-group-item` per option inside it.
 */
import type { ReactNode } from 'react'
import * as RadioPrimitive from '@radix-ui/react-radio-group'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnRadioGroup`. */
type IShadcnRadioGroupProps = {
  readonly value?: string
  readonly orientation?: 'vertical' | 'horizontal'
  readonly disabled?: boolean
  readonly testId?: string
  readonly children?: ReactNode
  readonly onChange?: (value: string) => void
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix RadioGroup', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnRadioGroup',
  container: true,
  props: {
    value: 'string',
    orientation: { type: 'string', options: ['vertical', 'horizontal'] },
    disabled: 'boolean',
    className: 'string',
    testId: 'string'
  },
  events: ['change'],
  eventPayloads: { change: { type: 'string' } },
  editor: {
    category: 'form',
    title: { zh: '单选组', en: 'Radio Group' },
    label: 'Radio Group',
    description: {
      zh: '单选组根节点；每个选项由 shadcn:radio-group-item 组合',
      en: 'Radio group root; compose one shadcn:radio-group-item per option.'
    },
    examples: [
      {
        value: 'standard',
        orientation: 'vertical',
        disabled: false,
        className: 'gap-3',
        testId: 'shadcn-radio-group'
      }
    ],
    dropConstraints: { accepts: ['shadcn:radio-group-item'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Radix radio group that reports the picked value on `change`. */
export function ShadcnRadioGroup(props: IShadcnRadioGroupProps) {
  return (
    <RadioPrimitive.Root
      data-slot="radio-group"
      value={props.value ?? ''}
      disabled={props.disabled}
      orientation={props.orientation ?? 'vertical'}
      onValueChange={(next) => props.onChange?.(next)}
      className={`grid gap-2 data-[orientation=horizontal]:flex data-[orientation=horizontal]:flex-wrap data-[orientation=horizontal]:items-center data-[orientation=horizontal]:gap-4 ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.children}
    </RadioPrimitive.Root>
  )
}
