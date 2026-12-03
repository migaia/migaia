/**
 * Shared shadcn Checkbox part (`shadcn:checkbox`) backed by Radix Checkbox with optional inline
 * label.
 */
import { Checkbox } from '../../ui/checkbox.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnCheckbox`. */
type IShadcnCheckboxProps = {
  readonly checked?: boolean
  readonly label?: string
  readonly disabled?: boolean
  readonly testId?: string
  readonly onChange?: (checked: boolean) => void
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Checkbox', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnCheckbox',
  props: {
    checked: 'boolean',
    label: 'string',
    disabled: 'boolean',
    testId: 'string'
  },
  events: ['change'],
  eventPayloads: { change: { type: 'boolean' } },
  editor: {
    category: 'form',
    title: { zh: '复选框', en: 'Checkbox' },
    label: 'Checkbox',
    description: {
      zh: '支持勾选与取消勾选的复选框',
      en: 'Boolean checkbox control with optional inline label.'
    },
    examples: [
      { label: { zh: '同意服务条款', en: 'Accept terms' }, checked: false },
      { disabled: true, testId: 'shadcn-checkbox' }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn Radix Checkbox emitting boolean values on `change`. */
export function ShadcnCheckbox(props: IShadcnCheckboxProps) {
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined
  if (!props.label) {
    return (
      <Checkbox
        {...(props.attrs as object)}
        {...testAttr}
        style={props.style}
        className={props.className}
        checked={Boolean(props.checked)}
        disabled={props.disabled}
        onCheckedChange={(next) => props.onChange?.(next === true)}
      />
    )
  }
  return (
    <label
      {...(props.attrs as object)}
      {...testAttr}
      style={props.style}
      className={`inline-flex cursor-pointer items-center gap-2 whitespace-nowrap text-xs text-foreground ${props.className ?? ''}`}
    >
      <Checkbox
        checked={Boolean(props.checked)}
        disabled={props.disabled}
        onCheckedChange={(next) => props.onChange?.(next === true)}
      />
      <span className="select-none">{props.label}</span>
    </label>
  )
}
