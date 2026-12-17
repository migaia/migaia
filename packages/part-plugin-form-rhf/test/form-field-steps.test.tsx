// @vitest-environment jsdom
/**
 * Field adapters behind the `validateForm` and `setField` page steps on the `rhf` and `form-mini`
 * engines: validating listed fields shows errors on those fields only, yields `{ ok: true }` or `{
 * ok: false, errorCount }` and focuses the first invalid control; `setField` with `onlyIfPristine`
 * keeps filling a field until the user edits it.
 */
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import formMiniPlugin from '@migaia/part-plugin-form-mini'
import {
  createMiniForm,
  setMiniField,
  validateMiniFields
} from '@migaia/part-plugin-form-mini/runtime'
import type { IFormScopeRef } from '@migaia/part-plugin-react/runtime'
import formRhfPlugin from '../src/plugin.ts'
import { resetRhfForm, setRhfField, validateRhfFields } from '../src/scope.ts'
import { useRhfField, useRhfFormController, type IRhfFormController } from '../src/runtime.ts'

/** Enables React 19 `act(...)` flushing inside jsdom. */
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** Active DOM mount point. */
let container: HTMLDivElement
/** Active React root. */
let root: Root

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => {
    root.unmount()
  })
  container.remove()
})

/** Wizard schema: a title and an id on step one, an owner on step two. */
const WIZARD_SCHEMA = z.object({
  title: z.string().min(1, 'title required'),
  id: z.string().min(1, 'id required'),
  owner: z.string().min(1, 'owner required')
})

/** Empty wizard values. */
const EMPTY = { title: '', id: '', owner: '' }

/** One rhf field rendered as an input carrying its name. */
function RhfInput(props: { readonly ctrl: IRhfFormController; readonly name: string }) {
  /** Isolated field state. */
  const field = useRhfField(props.ctrl.control, props.name)
  return <input name={props.name} value={String(field.value ?? '')} readOnly />
}

/** Form owner publishing its controller into `scope`. */
function RhfWizard(props: { readonly scope: IFormScopeRef }) {
  /** RHF controller under test. */
  const ctrl = useRhfFormController<Record<string, unknown>>({
    schema: WIZARD_SCHEMA,
    defaultValues: EMPTY,
    formId: 'rhf-wizard'
  })
  props.scope.current = ctrl
  return (
    <form id="rhf-wizard">
      <RhfInput ctrl={ctrl} name="title" />
      <RhfInput ctrl={ctrl} name="id" />
      <RhfInput ctrl={ctrl} name="owner" />
    </form>
  )
}

/** Mounts the rhf wizard and returns its scope ref. */
async function mountRhf(): Promise<IFormScopeRef> {
  /** Scope ref filled by the form owner. */
  const scope: IFormScopeRef = { current: undefined }
  await act(async () => {
    root.render(<RhfWizard scope={scope} />)
  })
  return scope
}

describe('rhf field steps', () => {
  it('declares the validate and setField adapters in its scope', () => {
    /** Scope adapters of the engine. */
    const scope = formRhfPlugin.formEmitters?.rhf?.scope
    expect(scope?.validate).toBe('validateRhfFields')
    expect(scope?.setField).toBe('setRhfField')
  })

  it('validates listed fields only and focuses the first invalid one', async () => {
    /** Scope of the mounted form. */
    const scope = await mountRhf()
    /** Controller under test. */
    const ctrl = scope.current as IRhfFormController
    /** Validation outcome. */
    let outcome: Awaited<ReturnType<typeof validateRhfFields>> | undefined
    await act(async () => {
      outcome = await validateRhfFields(scope, ['id', 'title'])
    })
    expect(outcome).toEqual({ ok: false, errorCount: 2 })
    expect(ctrl.form.getFieldState('owner').invalid).toBe(false)
    expect(document.activeElement).toBe(container.querySelector('input[name="id"]'))
    await act(async () => {
      ctrl.setValue('title', 'Shop')
      ctrl.setValue('id', 'shop')
    })
    await act(async () => {
      outcome = await validateRhfFields(scope, ['title', 'id'])
    })
    expect(outcome).toEqual({ ok: true })
  })

  it('fills a pristine field until the user edits it', async () => {
    /** Scope of the mounted form. */
    const scope = await mountRhf()
    /** Controller under test. */
    const ctrl = scope.current as IRhfFormController
    await act(async () => {
      setRhfField(scope, 'id', 's', true)
      setRhfField(scope, 'id', 'sh', true)
    })
    expect(ctrl.getValues('id')).toBe('sh')
    await act(async () => {
      ctrl.setValue('id', 'custom', { shouldDirty: true })
    })
    await act(async () => {
      setRhfField(scope, 'id', 'shop', true)
    })
    expect(ctrl.getValues('id')).toBe('custom')
    await act(async () => {
      setRhfField(scope, 'id', 'forced', false)
    })
    expect(ctrl.getValues('id')).toBe('forced')
  })
})

describe('rhf form values', () => {
  it('keeps the model defaults of fields a partial values record leaves out', async () => {
    /** Scope of the mounted form, whose defaults are EMPTY. */
    const scope = await mountRhf()
    /** Controller of the form. */
    const ctrl = scope.current as IRhfFormController
    await act(async () => {
      ctrl.setValue('owner', 'ops')
      resetRhfForm(scope, { title: 'Orders' })
    })
    expect(ctrl.getValues()).toEqual({ title: 'Orders', id: '', owner: '' })
  })
})

describe('form-mini field steps', () => {
  it('declares the validate and setField adapters in its scope', () => {
    /** Scope adapters of the engine. */
    const scope = formMiniPlugin.formEmitters?.['form-mini']?.scope
    expect(scope?.validate).toBe('validateMiniFields')
    expect(scope?.setField).toBe('setMiniField')
  })

  it('validates listed fields only, marks them touched and focuses the first invalid one', async () => {
    /** Mini form under test. */
    const form = createMiniForm<Record<string, unknown>>({
      schema: WIZARD_SCHEMA,
      defaultValues: EMPTY,
      formId: 'mini-wizard'
    })
    container.innerHTML = '<form id="mini-wizard"><input name="title" /><input name="id" /></form>'
    /** Scope holding the mini form. */
    const scope: IFormScopeRef = { current: form }
    expect(await validateMiniFields(scope, ['id', 'title'])).toEqual({ ok: false, errorCount: 2 })
    expect(form.getFieldSnapshot('owner').error).toBeUndefined()
    expect(form.getFieldSnapshot('id').touched).toBe(true)
    expect(document.activeElement).toBe(container.querySelector('input[name="id"]'))
    form.setValue('title', 'Shop')
    form.setValue('id', 'shop')
    expect(await validateMiniFields(scope, ['title', 'id'])).toEqual({ ok: true })
  })

  it('fills a pristine field until the user edits it', () => {
    /** Mini form under test. */
    const form = createMiniForm<Record<string, unknown>>({ defaultValues: EMPTY })
    /** Scope holding the mini form. */
    const scope: IFormScopeRef = { current: form }
    setMiniField(scope, 'id', 's', true)
    setMiniField(scope, 'id', 'sh', true)
    expect(form.getFieldValue('id')).toBe('sh')
    form.setValue('id', 'custom')
    setMiniField(scope, 'id', 'shop', true)
    expect(form.getFieldValue('id')).toBe('custom')
    setMiniField(scope, 'id', 'forced', false)
    expect(form.getFieldValue('id')).toBe('forced')
  })
})
