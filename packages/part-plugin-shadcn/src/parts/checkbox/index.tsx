/**
 * Shared shadcn Checkbox part (`shadcn:checkbox`) backed by Radix Checkbox with an optional inline
 * label and a line saying what the option is for.
 */
import { useId } from 'react'
import { Checkbox } from '../../ui/checkbox.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnCheckbox`. */
type IShadcnCheckboxProps = {
  readonly checked?: boolean
  readonly label?: string
  readonly description?: string
  readonly disabled?: boolean
  readonly testId?: string
  readonly onChange?: (checked: boolean) => void
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Checkbox', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnCheckbox',
  styles: ['shadcn:check-item'],
  props: {
    checked: 'boolean',
    label: 'string',
    description: 'string',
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
      {
        label: { zh: '动效', en: 'Motion' },
        description: { zh: '进场和滚动动画', en: 'Entrance and scroll animation' },
        checked: true
      },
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
  if (props.description) return <DescribedCheckbox {...props} />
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

/** Checkbox row named by its label and described by the line under it; the whole row toggles it. */
function DescribedCheckbox(props: IShadcnCheckboxProps) {
  /** Base of the ids that tie the box to its name and description. */
  const id = useId()
  return (
    <label
      {...(props.attrs as object)}
      {...(props.testId === undefined ? undefined : { 'data-testid': props.testId })}
      style={props.style}
      className={`ts-check ${props.className ?? ''}`}
    >
      <Checkbox
        aria-labelledby={`${id}-name`}
        aria-describedby={`${id}-purpose`}
        checked={Boolean(props.checked)}
        disabled={props.disabled}
        onCheckedChange={(next) => props.onChange?.(next === true)}
      />
      <span id={`${id}-name`} className="ts-check-t">
        {props.label}
      </span>
      <span id={`${id}-purpose`} className="ts-check-d">
        {props.description}
      </span>
    </label>
  )
}
