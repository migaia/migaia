/** Shared shadcn Switch part (`shadcn:switch`) backed by Radix Switch with optional inline label. */
import { Switch } from '../../ui/switch.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnSwitch`. */
type IShadcnSwitchProps = {
  /** Element id, so a label with a matching `htmlFor` focuses the control. */
  readonly id?: string
  readonly checked?: boolean
  readonly label?: string
  readonly disabled?: boolean
  readonly size?: 'default' | 'sm'
  readonly testId?: string
  readonly onChange?: (checked: boolean) => void
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Switch', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnSwitch',
  props: {
    checked: 'boolean',
    label: 'string',
    disabled: 'boolean',
    size: {
      type: 'string',
      options: ['default', 'sm'],
      optionLabels: {
        default: { zh: '默认', en: 'Default' },
        sm: { zh: '小', en: 'Small' }
      }
    },
    testId: 'string',
    id: 'string'
  },
  events: ['change'],
  eventPayloads: { change: { type: 'boolean' } },
  editor: {
    category: 'form',
    title: { zh: '开关', en: 'Switch' },
    label: 'Switch',
    description: {
      zh: '用于开启或关闭状态的切换开关',
      en: 'On/off toggle switch with optional inline label.'
    },
    examples: [
      { label: { zh: '开启通知提醒', en: 'Enable notifications' }, checked: true },
      { disabled: true, size: 'default', testId: 'shadcn-switch', id: 'notify' }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn Radix Switch toggle emitting boolean values on `change`. */
export function ShadcnSwitch(props: IShadcnSwitchProps) {
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined
  if (!props.label) {
    return (
      <Switch
        {...(props.attrs as object)}
        {...testAttr}
        style={props.style}
        className={props.className}
        size={props.size ?? 'default'}
        {...(props.id === undefined ? undefined : { id: props.id })}
        checked={Boolean(props.checked)}
        disabled={props.disabled}
        onCheckedChange={(next) => props.onChange?.(Boolean(next))}
      />
    )
  }
  return (
    <label
      {...(props.attrs as object)}
      {...testAttr}
      style={props.style}
      className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground ${props.className ?? ''}`}
    >
      <Switch
        size={props.size ?? 'default'}
        {...(props.id === undefined ? undefined : { id: props.id })}
        checked={Boolean(props.checked)}
        disabled={props.disabled}
        onCheckedChange={(next) => props.onChange?.(Boolean(next))}
      />
      <span className="select-none font-normal">{props.label}</span>
    </label>
  )
}
