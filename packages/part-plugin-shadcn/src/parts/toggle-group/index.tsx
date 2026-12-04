/**
 * Shared shadcn ToggleGroup root part (`shadcn:toggle-group`): holds the pressed value, one string
 * in `single` mode or a string array in `multiple` mode. Metadata composes one
 * `shadcn:toggle-group-item` per option inside it.
 */
import type { ReactNode } from 'react'
import { ToggleGroup } from '../../ui/toggle-group.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnToggleGroup`. */
type IShadcnToggleGroupProps = {
  readonly type?: 'single' | 'multiple'
  readonly value?: string | readonly string[]
  readonly variant?: 'default' | 'outline'
  readonly size?: 'default' | 'sm' | 'lg'
  readonly disabled?: boolean
  readonly testId?: string
  readonly children?: ReactNode
  readonly onChange?: (value: string | readonly string[]) => void
} & IRootProps

/** Radix selection mode and value of a group: `multiple` takes a string array, `single` one string. */
type IToggleGroupSelection =
  | { readonly type: 'multiple'; readonly value: string[] }
  | { readonly type: 'single'; readonly value: string }

export default definePart({
  escape: { reason: 'wraps Radix ToggleGroup', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnToggleGroup',
  container: true,
  props: {
    type: { type: 'string', options: ['single', 'multiple'] },
    value: 'any',
    variant: { type: 'string', options: ['default', 'outline'] },
    size: { type: 'string', options: ['default', 'sm', 'lg'] },
    disabled: 'boolean',
    className: 'string',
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
      zh: '切换按钮组根节点；每个按钮由 shadcn:toggle-group-item 组合',
      en: 'Toggle group root; compose one shadcn:toggle-group-item per option.'
    },
    examples: [
      {
        type: 'single',
        value: 'left',
        variant: 'outline',
        size: 'default',
        disabled: false,
        className: 'w-fit',
        testId: 'shadcn-toggle-group'
      }
    ],
    dropConstraints: { accepts: ['shadcn:toggle-group-item'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Selection mode and value for Radix, read from the part's `type` and `value` props. */
function toggleSelection(props: IShadcnToggleGroupProps): IToggleGroupSelection {
  if (props.type === 'multiple')
    return { type: 'multiple', value: Array.isArray(props.value) ? [...props.value] : [] }
  return { type: 'single', value: typeof props.value === 'string' ? props.value : '' }
}

/** Radix toggle group that reports the pressed value (or values) on `change`. */
export function ShadcnToggleGroup(props: IShadcnToggleGroupProps) {
  return (
    <ToggleGroup
      {...(toggleSelection(props) as { type: 'single'; value: string })}
      variant={props.variant ?? 'default'}
      size={props.size ?? 'default'}
      disabled={props.disabled}
      onValueChange={(next: string | string[]) => props.onChange?.(next)}
      className={props.className}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.children}
    </ToggleGroup>
  )
}
