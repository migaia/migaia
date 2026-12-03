/**
 * Shared shadcn InputOTP part (`shadcn:input-otp`) rendering accessible segmented verification
 * slots.
 */
import { useRef } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnInputOtp`. */
type IShadcnInputOtpProps = {
  readonly value?: string
  readonly maxLength?: number
  readonly separatorAt?: number
  readonly disabled?: boolean
  readonly testId?: string
  readonly onChange?: (value: string) => void
  readonly onComplete?: (value: string) => void
} & IRootProps

/** Updates a single character slot in an OTP string and returns the trimmed result. */
function replaceOtpSlot(current: string, index: number, char: string, maxLen: number): string {
  /** Fixed-length slot characters padded with empty strings. */
  const chars: string[] = []
  for (let i = 0; i < maxLen; i += 1) {
    chars.push(current[i] ?? '')
  }
  chars[index] = char
  return chars.join('').slice(0, maxLen)
}

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnInputOtp',
  props: {
    value: 'string',
    maxLength: 'number',
    separatorAt: 'number',
    disabled: 'boolean',
    testId: 'string'
  },
  events: ['change', 'complete'],
  eventPayloads: { change: { type: 'string' }, complete: { type: 'string' } },
  editor: {
    category: 'form',
    title: { zh: '验证码输入', en: 'Input OTP' },
    label: 'Input OTP',
    description: {
      zh: '分段式一次性验证码输入框',
      en: 'Segmented one-time passcode input emitting change and complete events.'
    },
    examples: [
      { maxLength: 6, separatorAt: 3 },
      { value: 'value', disabled: true, testId: 'shadcn-input-otp' }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn multi-slot OTP input supporting typing, paste, and backspace focus movement. */
export function ShadcnInputOtp(props: IShadcnInputOtpProps) {
  /** Total number of character slots bounded to [1, 12]. */
  const length = Math.max(1, Math.min(12, props.maxLength ?? 6))
  /** Current raw OTP string value. */
  const rawValue = props.value ?? ''
  /** Input element references for slot-to-slot focus movement. */
  const refs = useRef<(HTMLInputElement | null)[]>([])
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  /** Rendered OTP slot elements built in a flat 1-level loop. */
  const slots = []
  for (let i = 0; i < length; i += 1) {
    if (props.separatorAt && i === props.separatorAt) {
      slots.push(
        <span key={`sep-${i}`} className="px-0.5 text-muted-foreground">
          -
        </span>
      )
    }
    slots.push(
      <input
        key={i}
        ref={(el) => {
          refs.current[i] = el
        }}
        type="text"
        inputMode="numeric"
        maxLength={1}
        aria-label={`Digit ${i + 1}`}
        disabled={props.disabled}
        value={rawValue[i] ?? ''}
        onChange={(e) => {
          /** Last entered character in this slot. */
          const ch = e.target.value.slice(-1)
          const next = replaceOtpSlot(rawValue, i, ch, length)
          props.onChange?.(next)
          if (ch && i + 1 < length) refs.current[i + 1]?.focus()
          if (next.length === length) props.onComplete?.(next)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Backspace' && !rawValue[i] && i > 0) refs.current[i - 1]?.focus()
        }}
        className="size-9 rounded-md border border-input bg-background text-center font-mono text-sm focus:border-ring focus:ring-2 focus:ring-ring/40 focus:outline-none disabled:opacity-50"
      />
    )
  }
  return (
    <div
      data-slot="input-otp"
      className={`inline-flex items-center gap-1.5 ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testAttr}
      onPaste={(e) => {
        /** Pasted text trimmed to slot count. */
        const pasted = e.clipboardData.getData('text').replace(/\s+/g, '').slice(0, length)
        if (!pasted) return
        e.preventDefault()
        props.onChange?.(pasted)
        if (pasted.length === length) props.onComplete?.(pasted)
      }}
    >
      {slots}
    </div>
  )
}
