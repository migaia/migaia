import { defineModel } from '@migaia/part-host'

/** Typed field values for the order draft form model. */
export type IOrderDraftValues = {
  readonly customer: string
  readonly code: string
  readonly amount: number
  readonly notes: string
}

/** Custom field validator enforcing an upper bound on order draft amount. */
export function validateAmountCap(value: unknown): string | undefined {
  if (typeof value === 'number' && value > 10000) {
    return 'orderDraft.errAmountCap'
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
    return { notes: 'orderDraft.errApprovalNotes' }
  }
  return undefined
}

/**
 * Declarative order draft form model exercising required, minLength, min, pattern, and custom
 * validators.
 */
export default defineModel({
  title: { zh: '订单草稿', en: 'Order Draft' },
  description: {
    zh: '新建订单表单的数据模型与字段及跨字段校验规则。',
    en: 'Form schema and field/cross-field validation rules for creating a new order draft.'
  },
  fields: {
    customer: {
      type: 'string',
      label: 'createOrder.customerLabel',
      default: '',
      required: true,
      minLength: 2
    },
    code: {
      type: 'string',
      label: 'createOrder.codeLabel',
      default: '',
      required: true,
      pattern: '^ORD-[0-9]{3,}$',
      message: 'orderDraft.errCodePattern'
    },
    amount: {
      type: 'number',
      label: 'createOrder.amountLabel',
      default: 50,
      required: true,
      min: 10,
      validator: 'validateAmountCap'
    },
    notes: {
      type: 'string',
      label: 'createOrder.notesLabel',
      default: ''
    }
  },
  validate: 'validateOrderDraft'
})
