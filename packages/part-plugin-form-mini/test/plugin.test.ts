import { describe, expect, it } from 'vitest'
import formMiniPlugin from '../src/plugin.ts'

describe('@migaia/part-plugin-form-mini', () => {
  it('registers form-mini emitter with bare runtime scope adapters', () => {
    /** Registered form emitter under `'form-mini'`. */
    const emitter = formMiniPlugin.formEmitters?.['form-mini']
    expect(emitter).toBeDefined()
    expect(emitter?.scope?.modulePath).toBe('@migaia/part-plugin-form-mini/runtime')
    expect(emitter?.scope?.fieldHandle).toBeTruthy()
    expect(emitter?.scope?.submit).toBeTruthy()
  })
})
