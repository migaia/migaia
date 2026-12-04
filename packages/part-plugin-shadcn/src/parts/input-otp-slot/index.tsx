/**
 * Shadcn passcode slot part (`shadcn:input-otp-slot`): the input for character `index` of the
 * enclosing `shadcn:input-otp`. Typing moves focus to the next slot, and Backspace in an empty slot
 * moves it back.
 */
import { useContext, type KeyboardEvent } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { InputOtpScope, replaceOtpSlot, type IInputOtpScope } from '../../input-otp-scope.ts'

/** Props accepted by `ShadcnInputOtpSlot`. */
type IShadcnInputOtpSlotProps = {
  readonly index?: number
  readonly ariaLabel?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnInputOtpSlot',
  props: { index: 'number', ariaLabel: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:input-otp' }] },
    category: 'form',
    title: { zh: '验证码格子', en: 'Passcode slot' },
    label: 'Passcode slot',
    description: { zh: '验证码的一位', en: 'Input for one passcode character.' },
    examples: [
      {
        index: 0,
        ariaLabel: { zh: '第 1 位', en: 'Digit 1' },
        className: 'size-10',
        testId: 'shadcn-input-otp-slot'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Reports slot `index` set to the last typed character and moves focus on after a character. */
function typeOtpChar(scope: IInputOtpScope, index: number, text: string): void {
  /** Last typed character, or empty when the slot was cleared. */
  const char = text.slice(-1)
  scope.report(replaceOtpSlot(scope.value, index, char, scope.length))
  if (char !== '' && index + 1 < scope.length) scope.inputs[index + 1]?.focus()
}

/** Moves focus to the previous slot when Backspace is pressed in an empty slot. */
function backOtpSlot(scope: IInputOtpScope, index: number, event: KeyboardEvent): void {
  if (event.key !== 'Backspace' || (scope.value[index] ?? '') !== '' || index === 0) return
  scope.inputs[index - 1]?.focus()
}

/** Single-character input bound to its slot of the passcode. */
export function ShadcnInputOtpSlot(props: IShadcnInputOtpSlotProps) {
  /** Enclosing passcode input. */
  const scope = useContext(InputOtpScope)
  /** Character position of this slot. */
  const index = props.index ?? 0
  return (
    <input
      ref={(element) => {
        scope.inputs[index] = element
      }}
      type="text"
      inputMode="numeric"
      maxLength={1}
      data-slot="input-otp-slot"
      aria-label={props.ariaLabel}
      disabled={scope.disabled}
      value={scope.value[index] ?? ''}
      className={`size-9 rounded-md border border-input bg-background text-center font-mono text-sm focus:border-ring focus:ring-2 focus:ring-ring/40 focus:outline-none disabled:opacity-50 ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
      onChange={(event) => typeOtpChar(scope, index, event.target.value)}
      onKeyDown={(event) => backOtpSlot(scope, index, event)}
    />
  )
}
