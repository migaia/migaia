/** Shared shadcn Toggle part (`shadcn:toggle`) backed by Radix Toggle. */
import { Toggle } from '../../ui/toggle.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnToggle`. */
type IShadcnToggleProps = {
  readonly pressed?: boolean
  readonly label?: string
  readonly variant?: 'default' | 'outline'
  readonly size?: 'default' | 'sm' | 'lg'
  readonly disabled?: boolean
  readonly testId?: string
  readonly onChange?: (pressed: boolean) => void
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Toggle', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnToggle',
  props: {
    pressed: 'boolean',
    label: 'string',
    variant: { type: 'string', options: ['default', 'outline'] },
    size: { type: 'string', options: ['default', 'sm', 'lg'] },
    disabled: 'boolean',
    testId: 'string'
  },
  events: ['change'],
  eventPayloads: { change: { type: 'boolean' } },
  editor: {
    category: 'form',
    title: { zh: '切换按钮', en: 'Toggle' },
    label: 'Toggle',
    description: {
      zh: '具备按下与未按下双态的切换按钮',
      en: 'Two-state pressable toggle button backed by Radix Toggle.'
    },
    examples: [
      { label: { zh: '加粗', en: 'Bold' }, variant: 'outline', pressed: false },
      { size: 'default', disabled: true, testId: 'shadcn-toggle' }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn Radix Toggle emitting boolean pressed state on `change`. */
export function ShadcnToggle(props: IShadcnToggleProps) {
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  return (
    <Toggle
      pressed={Boolean(props.pressed)}
      variant={props.variant ?? 'default'}
      size={props.size ?? 'default'}
      disabled={props.disabled}
      onPressedChange={(next) => props.onChange?.(next)}
      className={props.className}
      style={props.style}
      {...(props.attrs as object)}
      {...testAttr}
    >
      {props.label}
    </Toggle>
  )
}
