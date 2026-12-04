/**
 * Shared shadcn Select root part (`shadcn:select`) backed by Radix Select: holds the chosen value.
 * Metadata composes `shadcn:select-trigger` and `shadcn:select-content`, with one
 * `shadcn:select-item` per option (usually through a template), inside it. An empty value shows the
 * trigger placeholder.
 */
import type { ReactNode } from 'react'
import { Select } from '../../ui/select.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { SelectRootAttrs } from '../../select-attrs.ts'

/** Props accepted by `ShadcnSelect`. */
type IShadcnSelectProps = {
  readonly value?: string
  readonly disabled?: boolean
  readonly children?: ReactNode
  readonly onChange?: (value: string) => void
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Select', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnSelect',
  container: true,
  props: { value: 'string', disabled: 'boolean' },
  events: ['change'],
  eventPayloads: { change: { type: 'string' } },
  editor: {
    category: 'form',
    title: { zh: '下拉选择', en: 'Select' },
    label: 'Select',
    description: {
      zh: '下拉选择根节点；触发器、选项列表与选项由 shadcn:select-* 组合',
      en: 'Select root; compose its trigger, content and items from shadcn:select-* parts.'
    },
    examples: [{ value: 'medium', disabled: false }],
    dropConstraints: { accepts: ['shadcn:select-trigger', 'shadcn:select-content'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Radix select that reports the chosen value on `change` and hands its attributes to the trigger. */
export function ShadcnSelect(props: IShadcnSelectProps) {
  return (
    <SelectRootAttrs.Provider value={(props.attrs as Record<string, unknown> | undefined) ?? {}}>
      <Select
        value={props.value ?? ''}
        disabled={props.disabled}
        onValueChange={(next) => props.onChange?.(next)}
      >
        {props.children}
      </Select>
    </SelectRootAttrs.Provider>
  )
}
