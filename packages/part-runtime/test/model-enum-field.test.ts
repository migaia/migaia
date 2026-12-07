/**
 * A model field of type `enum` takes one of its listed `options`. A form accepts a listed value or
 * an empty one (left to `required`), and reports any other value in the form's language; an enum
 * field starts empty unless it declares a default.
 */
import { describe, expect, it } from 'vitest'
import { FormRuntime, ModelFieldType, validateModelField } from '../src/index.ts'

/** Plan field with three options. */
const PLAN = { type: 'enum', label: 'Plan', options: ['free', 'pro', 'team'] } as const

describe('enum model field', () => {
  it('is a model field type', () => {
    expect(ModelFieldType.enum).toBe('enum')
  })

  it('accepts a listed value or an empty one', () => {
    expect(validateModelField('plan', PLAN, 'pro', {})).toBeUndefined()
    expect(validateModelField('plan', PLAN, '', {})).toBeUndefined()
  })

  it('reports a value outside the options in the form language', () => {
    expect(validateModelField('plan', PLAN, 'gold', {})).toBe(
      'Plan must be one of: free, pro, team'
    )
    expect(
      validateModelField('plan', PLAN, 'gold', {}, undefined, { locale: 'zh', label: (l) => l })
    ).toBe('Plan只能是以下之一：free, pro, team')
  })

  it('starts empty without a default', () => {
    /** Form of a model holding only the plan field. */
    const form = new FormRuntime('signup', { kind: 'model', fields: { plan: PLAN } } as never)
    expect(form.getSnapshot().values.plan).toBe('')
  })
})
