/**
 * Field-level form operations behind the `validateForm` and `setField` page steps: validating only
 * some fields shows errors on those fields alone and marks them touched, and a programmatic write
 * with `onlyIfPristine` keeps filling a field until the user edits it, then stops, and resumes once
 * the user puts the default value back.
 */
import { describe, expect, it } from 'vitest'
import { FormRuntime, type IModelConfig } from '../src/index.ts'

/** Project wizard model: two required fields per step. */
const MODEL = {
  kind: 'model',
  fields: {
    title: { type: 'string', required: true },
    id: { type: 'string', required: true },
    owner: { type: 'string', required: true }
  }
} as unknown as IModelConfig

/** Creates a fresh wizard form. */
function wizardForm(): FormRuntime<Record<string, unknown>> {
  return new FormRuntime<Record<string, unknown>>('project', MODEL, { formId: 'wizard' })
}

describe('FormRuntime.validateFields', () => {
  it('validates only the listed fields, in list order, and marks them touched', async () => {
    /** Form under test. */
    const form = wizardForm()
    /** Errors of the listed fields. */
    const errors = await form.validateFields(['id', 'title'])
    expect(Object.keys(errors)).toEqual(['id', 'title'])
    /** Snapshot after validation. */
    const snap = form.getSnapshot()
    expect(snap.errors).not.toHaveProperty('owner')
    expect(snap.touched).toEqual({ id: true, title: true })
    expect(snap.valid).toBe(false)
  })

  it('clears the errors of listed fields that became valid and keeps other errors', async () => {
    /** Form under test. */
    const form = wizardForm()
    form.validate()
    form.setValue('title', 'Shop')
    form.setValue('id', 'shop')
    expect(await form.validateFields(['title', 'id'])).toEqual({})
    /** Errors after the second validation. */
    const errors = form.getSnapshot().errors
    expect(errors).not.toHaveProperty('title')
    expect(errors).not.toHaveProperty('id')
    expect(errors).toHaveProperty('owner')
  })

  it('skips unregistered fields', async () => {
    /** Form whose fields join validation only while mounted. */
    const form = new FormRuntime<Record<string, unknown>>('project', MODEL, {
      formId: 'wizard',
      registerOnMount: true
    })
    form.registerField('title')
    expect(Object.keys(await form.validateFields(['title', 'owner']))).toEqual(['title'])
  })
})

describe('FormRuntime.setFieldValue', () => {
  it('fills a pristine field and keeps refilling its own value', () => {
    /** Form under test. */
    const form = wizardForm()
    expect(form.setFieldValue('id', 's', { onlyIfPristine: true })).toBe(true)
    expect(form.setFieldValue('id', 'sh', { onlyIfPristine: true })).toBe(true)
    expect(form.getSnapshot().values.id).toBe('sh')
  })

  it('stops filling after the user edits the field and resumes after a revert to the default', () => {
    /** Form under test. */
    const form = wizardForm()
    form.setFieldValue('id', 'shop', { onlyIfPristine: true })
    form.setValue('id', 'custom')
    expect(form.isFieldPristine('id')).toBe(false)
    expect(form.setFieldValue('id', 'shop2', { onlyIfPristine: true })).toBe(false)
    expect(form.getSnapshot().values.id).toBe('custom')
    form.setValue('id', '')
    expect(form.setFieldValue('id', 'shop3', { onlyIfPristine: true })).toBe(true)
    expect(form.getSnapshot().values.id).toBe('shop3')
  })

  it('writes over a user edit without onlyIfPristine and forgets fills on reset', () => {
    /** Form under test. */
    const form = wizardForm()
    form.setValue('id', 'custom')
    expect(form.setFieldValue('id', 'forced')).toBe(true)
    expect(form.getSnapshot().values.id).toBe('forced')
    form.reset()
    form.setValue('id', 'forced')
    expect(form.isFieldPristine('id')).toBe(false)
  })
})
