/**
 * Messages of the built-in field rules (required, length, pattern, range) follow the page language:
 * the rule text is in the locale the form is given, and a field label that is a message key is
 * shown as its text. A form without a locale keeps the English messages with the label as written.
 * Switching the locale rewrites the errors already shown.
 */
import { describe, expect, it } from 'vitest'
import { FormRuntime, validateModelField } from '../src/index.ts'

/** Texts of the label message key in each locale. */
const LABELS: Readonly<Record<string, string>> = { zh: '客户', en: 'Customer' }

/** Rule text for `locale` resolving the customer label key. */
function ruleText(locale: string) {
  return {
    locale,
    label: (label: string) =>
      label === 'createOrder.customerLabel' ? (LABELS[locale.slice(0, 2)] ?? label) : label
  }
}

/** Model with a required customer and a bounded amount. */
const MODEL = {
  kind: 'model',
  fields: {
    customer: { type: 'string', required: true, label: 'createOrder.customerLabel' },
    amount: { type: 'number', min: 1, label: 'Amount' }
  }
} as const

describe('field rule messages', () => {
  it('writes the rule in the given locale with the label text', () => {
    expect(
      validateModelField('customer', MODEL.fields.customer, '', {}, undefined, ruleText('zh-CN'))
    ).toBe('客户为必填项')
    expect(
      validateModelField('amount', MODEL.fields.amount, 0, {}, undefined, ruleText('zh'))
    ).toBe('Amount不能小于1')
    expect(
      validateModelField('customer', MODEL.fields.customer, '', {}, undefined, ruleText('en'))
    ).toBe('Customer is required')
  })

  it('keeps the English message and the written label without a locale', () => {
    expect(validateModelField('customer', MODEL.fields.customer, '', {})).toBe(
      'createOrder.customerLabel is required'
    )
  })

  it('rewrites the errors shown when the locale changes', () => {
    /** Form validated in Chinese. */
    const form = new FormRuntime('order', MODEL as never, { ruleText: ruleText('zh') })
    form.validate()
    expect(form.getSnapshot().errors.customer).toBe('客户为必填项')
    form.setRuleText(ruleText('en'))
    expect(form.getSnapshot().errors.customer).toBe('Customer is required')
  })
})

describe('declared field messages', () => {
  it('shows a declared message key as its text in the given locale', () => {
    /** Field whose pattern rule declares its own message key. */
    const code = { type: 'string', pattern: '^ORD-', message: 'order.codePattern' } as const
    /** Rule text resolving the message key in Chinese. */
    const zh = {
      locale: 'zh',
      label: (text: string) => (text === 'order.codePattern' ? '单号以 ORD- 开头' : text)
    }
    expect(validateModelField('code', code, 'X-1', {}, undefined, zh)).toBe('单号以 ORD- 开头')
    expect(validateModelField('code', code, 'X-1', {})).toBe('order.codePattern')
  })
})
