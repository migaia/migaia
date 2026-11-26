import { describe, expect, it } from 'vitest'
import * as v from 'zod'
import formRhfPlugin from '../src/plugin.ts'
import { createStandardSchemaResolver } from '../src/standard-resolver.ts'

describe('@migaia/part-plugin-form-rhf', () => {
  it('registers the rhf form emitter with scope adapters in its runtime entry', () => {
    /** Emitter contributed under the `rhf` engine name. */
    const emitter = formRhfPlugin.formEmitters?.rhf
    expect(emitter?.scope?.modulePath).toBe('@migaia/part-plugin-form-rhf/runtime')
    expect(emitter?.scope?.fieldHandle).toBe('useRhfFieldHandle')
    expect(emitter?.scope?.submit).toBe('submitRhfForm')
    expect(emitter?.scope?.reset).toBe('resetRhfForm')
  })

  it('maps Standard Schema issues to field errors at their paths, first issue per path', async () => {
    /** Zod schema with a nested field and two rules on `name`. */
    const schema = v.object({
      name: v
        .string()
        .min(2, 'too short')
        .regex(/^[A-Z]/, 'must be capitalized'),
      address: v.object({ city: v.string().min(1, 'city required') })
    })
    /** Resolver under test. */
    const resolver = createStandardSchemaResolver(schema)
    const out = await resolver({ name: 'a', address: { city: '' } }, undefined, {
      fields: {},
      shouldUseNativeValidation: false
    })
    expect(out.errors).toEqual({
      name: { type: 'validation', message: 'too short' },
      address: { city: { type: 'validation', message: 'city required' } }
    })
    const ok = await resolver({ name: 'Xy', address: { city: 'Oslo' } }, undefined, {
      fields: {},
      shouldUseNativeValidation: false
    })
    expect(ok).toEqual({ values: { name: 'Xy', address: { city: 'Oslo' } }, errors: {} })
  })
})
