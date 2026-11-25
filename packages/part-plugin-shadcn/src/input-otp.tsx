/** Tree-shaken `@migaia/part-plugin-shadcn/input-otp` component (`shadcn:input-otp`). */
import type { ReactNode } from 'react'

/** One-time-passcode input component. */
export function InputOtp(props: {
  readonly value?: string
  readonly maxLength?: number
  readonly onChange?: (value: string) => void
}): ReactNode {
  return (
    <input
      data-slot="input-otp"
      inputMode="numeric"
      maxLength={props.maxLength ?? 6}
      value={props.value ?? ''}
      onChange={(event) => props.onChange?.(event.target.value)}
    />
  )
}
