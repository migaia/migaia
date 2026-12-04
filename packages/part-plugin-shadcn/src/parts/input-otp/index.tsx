/**
 * Shadcn passcode part (`shadcn:input-otp`): a one-time passcode input. Metadata composes one
 * `shadcn:input-otp-slot` per character and any `shadcn:input-otp-separator` between them. Typing,
 * pasting or clearing a slot reports the passcode on `change`, and a full passcode on `complete`.
 */
import { useMemo, useRef, type ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { InputOtpScope, otpLength, pastedOtp, type IInputOtpScope } from '../../input-otp-scope.ts'

/** Props accepted by `ShadcnInputOtp`. */
type IShadcnInputOtpProps = {
  readonly value?: string
  readonly maxLength?: number
  readonly disabled?: boolean
  readonly testId?: string
  readonly children?: ReactNode
  readonly onChange?: (value: string) => void
  readonly onComplete?: (value: string) => void
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnInputOtp',
  container: true,
  props: {
    value: 'string',
    maxLength: 'number',
    disabled: 'boolean',
    className: 'string',
    testId: 'string'
  },
  events: ['change', 'complete'],
  eventPayloads: { change: { type: 'string' }, complete: { type: 'string' } },
  editor: {
    category: 'form',
    title: { zh: '验证码输入', en: 'Input OTP' },
    label: 'Input OTP',
    description: {
      zh: '分段式一次性验证码输入，每一位是一个组合的格子',
      en: 'One-time passcode input whose characters are composed slot parts.'
    },
    examples: [
      {
        value: '123',
        maxLength: 6,
        disabled: false,
        className: 'gap-2',
        testId: 'shadcn-input-otp'
      }
    ],
    dropConstraints: { accepts: ['shadcn:input-otp-slot', 'shadcn:input-otp-separator'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Reports `next` on `change`, and on `complete` once it fills `length` slots. */
function reportOtp(props: IShadcnInputOtpProps, length: number, next: string): void {
  props.onChange?.(next)
  if (next.length === length) props.onComplete?.(next)
}

/** Row of composed slots sharing the passcode; a paste fills them from the first slot. */
export function ShadcnInputOtp(props: IShadcnInputOtpProps) {
  /** Slot count. */
  const length = otpLength(props.maxLength)
  /** Slot inputs by index, registered by the slots for focus moves. */
  const inputs = useRef<(HTMLInputElement | null)[]>([])
  /** Scope for the slots; rebuilt when the passcode, length, flag or a listener changes. */
  const scope = useMemo<IInputOtpScope>(
    () => ({
      value: props.value ?? '',
      length,
      disabled: props.disabled === true,
      inputs: inputs.current,
      report: (next) => reportOtp(props, length, next)
    }),
    [props.value, length, props.disabled, props.onChange, props.onComplete]
  )
  return (
    <InputOtpScope.Provider value={scope}>
      <div
        data-slot="input-otp"
        className={`inline-flex items-center gap-1.5 ${props.className ?? ''}`}
        style={props.style}
        {...(props.attrs as object)}
        {...testIdAttr(props.testId)}
        onPaste={(event) => {
          const pasted = pastedOtp(event.clipboardData.getData('text'), length)
          if (pasted === '') return
          event.preventDefault()
          scope.report(pasted)
        }}
      >
        {props.children}
      </div>
    </InputOtpScope.Provider>
  )
}
