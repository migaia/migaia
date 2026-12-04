/**
 * Scope a `shadcn:input-otp` shares with its composed slots: the passcode, its length, the disabled
 * flag, the slot inputs for focus moves, and the reporter for an edited passcode.
 */
import { createContext } from 'react'

/** Passcode, length, flag, slot inputs and reporter of the enclosing passcode input. */
export type IInputOtpScope = {
  readonly value: string
  readonly length: number
  readonly disabled: boolean
  readonly inputs: (HTMLInputElement | null)[]
  readonly report: (next: string) => void
}

/** Scope outside any passcode input: one empty slot whose edits are dropped. */
export const InputOtpScope = createContext<IInputOtpScope>({
  value: '',
  length: 1,
  disabled: false,
  inputs: [],
  report: () => undefined
})

/** Largest number of passcode slots. */
export const MAX_OTP_LENGTH = 12

/** Slot count from `maxLength`, defaulting to 6 and bounded to `[1, MAX_OTP_LENGTH]`. */
export function otpLength(maxLength: number | undefined): number {
  return Math.max(1, Math.min(MAX_OTP_LENGTH, maxLength ?? 6))
}

/** `current` with slot `index` set to `char`, padded to `length` slots and cut to `length`. */
export function replaceOtpSlot(
  current: string,
  index: number,
  char: string,
  length: number
): string {
  /** Slot characters, one per slot; at most `MAX_OTP_LENGTH`. */
  const chars: string[] = []
  for (let i = 0; i < length; i += 1) chars.push(current[i] ?? '')
  chars[index] = char
  return chars.join('').slice(0, length)
}

/** Pasted text without whitespace, cut to `length` slots. */
export function pastedOtp(text: string, length: number): string {
  return text.replace(/\s+/g, '').slice(0, length)
}
