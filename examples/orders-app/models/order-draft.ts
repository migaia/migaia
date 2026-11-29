import { defineModel } from '@migaia/part-host'

/** Typed field values for the Wave 3 order draft form model (State R10). */
export type IOrderDraftValues = {
  readonly customer: string
  readonly code: string
  readonly amount: number
  readonly notes: string
}

/** Custom field validator enforcing an upper bound on order draft amount. */
export function validateAmountCap(value: unknown): string | undefined {
  if (typeof value === 'number' && value > 10000) {
    return 'Amount cannot exceed 10000'
  }
  return undefined
}

/** Cross-field form validator requiring notes when amount is at least 1000. */
export function validateOrderDraft(
  values: Readonly<Record<string, unknown>>
): Readonly<Record<string, string>> | undefined {
  /** Parsed order amount value. */
  const amount = typeof values.amount === 'number' ? values.amount : Number(values.amount)
  /** Trimmed approval notes text. */
  const notes = typeof values.notes === 'string' ? values.notes.trim() : ''
  if (amount >= 1000 && notes.length === 0) {
    return { notes: 'Orders >= 1000 require approval notes' }
  }
  return undefined
}

/**
 * Declarative order draft form model exercising required, minLength, min, pattern, and custom
 * validators.
 */
export default defineModel({
  fields: {
    customer: {
      type: 'string',
      label: 'Customer',
      default: '',
      required: true,
      minLength: 2
    },
    code: {
      type: 'string',
      label: 'Order Code',
      default: '',
      required: true,
      pattern: '^ORD-[0-9]{3,}$',
      message: 'Code must match ORD-123'
    },
    amount: {
      type: 'number',
      label: 'Amount',
      default: 50,
      required: true,
      min: 10,
      validator: 'validateAmountCap'
    },
    notes: {
      type: 'string',
      label: 'Notes',
      default: ''
    }
  },
  validate: 'validateOrderDraft'
})
