// @vitest-environment jsdom
/**
 * Form scope runtime: a form node publishes its built-in `FormRuntime` through a stable scope ref;
 * field nodes get an engine-neutral handle (registered while mounted, discriminator fields switch
 * branches), `{ $form }` readers get submit/status state, submit prunes inactive branches and
 * focuses the first invalid control on failure, and loaded values reset the form.
 */
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import {
  fieldControlId,
  formStatusText,
  FormRuntime,
  type IFormFieldHandle,
  type IFormStateHandle
} from '@migaia/part-runtime'
import type { IModelConfig } from '@migaia/part-host'
import {
  FormScopeContext,
  resetBuiltinForm,
  setBuiltinField,
  submitBuiltinForm,
  useBuiltinFieldHandle,
  useBuiltinFormState,
  useFormScope,
  useFormScopeRef,
  useFormValues,
  validateBuiltinFields,
  type IFormScopeRef
} from '../src/runtime/form-scope.ts'
import { useFormField, type IUseFormFieldResult } from '../src/runtime/form-hooks.ts'
import { flush, mount, type IMounted } from './helpers/runtime-render.tsx'

/** Holder a probe component writes its latest hook result into. */
type IHolder<T> = { current?: T; renders?: number }

/** Payment model: a method discriminator and one required field per branch. */
const PAYMENT_MODEL = {
  kind: 'model',
  fields: {
    method: { type: 'string' },
    card: { type: 'string', required: true },
    iban: { type: 'string', required: true },
    note: { type: 'string' }
  }
} as unknown as IModelConfig

/** Branch fields keyed by method. */
const BRANCHES = { card: ['card'], bank: ['iban'] } as const

/** Roots unmounted after each test. */
const mounted: IMounted[] = []

afterEach(async () => {
  for (const root of mounted.splice(0)) await root.unmount()
})

/** Mounts `element` and tracks the root for cleanup. */
async function render(element: ReactNode): Promise<IMounted> {
  /** Mounted root. */
  const root = await mount(element)
  mounted.push(root)
  return root
}

/** Built-in controller placed in the scope. */
type IController = {
  readonly runtime: FormRuntime<Record<string, unknown>>
  readonly formId: string
  readonly discriminator?: string
  readonly branches?: Readonly<Record<string, readonly string[]>>
}

/** Form node: provides `controller` through the scope and renders `children`. */
function FormNode(props: {
  readonly controller: IController
  readonly scopeOut: IHolder<IFormScopeRef>
  readonly children?: ReactNode
}) {
  /** Stable scope ref. */
  const scope = useFormScopeRef(props.controller)
  props.scopeOut.current = scope
  return (
    <FormScopeContext.Provider value={scope}>
      <form id={props.controller.formId}>{props.children}</form>
    </FormScopeContext.Provider>
  )
}

/** Field node: writes the handle of `name` and renders an input with its control id. */
function FieldNode(props: { readonly name: string; readonly out: IHolder<IFormFieldHandle> }) {
  /** Nearest form scope. */
  const scope = useFormScope()
  /** Field handle. */
  const handle = useBuiltinFieldHandle(scope, props.name)
  props.out.current = handle
  return (
    <input id={handle.controlId} name={props.name} aria-invalid={handle.ariaInvalid} readOnly />
  )
}

/** `{ $form }` reader writing the form state handle. */
function FormStateNode(props: { readonly out: IHolder<IFormStateHandle> }) {
  /** Nearest form scope. */
  const scope = useFormScope()
  props.out.current = useBuiltinFormState(scope)
  return null
}

/** Creates a payment form runtime with `formId`. */
function paymentForm(formId: string): FormRuntime<Record<string, unknown>> {
  return new FormRuntime<Record<string, unknown>>('payment', PAYMENT_MODEL, { formId })
}

describe('form scope', () => {
  it('reads an empty scope outside any form', async () => {
    /** Scope seen outside a form. */
    const out: IHolder<IFormScopeRef> = {}
    await render(<ScopeReader out={out} />)
    expect(out.current?.current).toBeUndefined()
  })

  it('keeps one scope ref across renders while refreshing its controller', async () => {
    /** First controller. */
    const first = { runtime: paymentForm('f1'), formId: 'f1' }
    /** Second controller. */
    const second = { runtime: paymentForm('f1'), formId: 'f1' }
    /** Scope ref. */
    const scopeOut: IHolder<IFormScopeRef> = {}
    const root = await render(<FormNode controller={first} scopeOut={scopeOut} />)
    /** Ref of the first render. */
    const ref = scopeOut.current
    await root.rerender(<FormNode controller={second} scopeOut={scopeOut} />)
    expect(scopeOut.current).toBe(ref)
    expect(ref?.current).toBe(second)
  })
})

/** Writes the nearest scope. */
function ScopeReader(props: { readonly out: IHolder<IFormScopeRef> }) {
  props.out.current = useFormScope()
  return null
}

describe('built-in field handle', () => {
  it('exposes value, ids and aria state, sets values, and unregisters on unmount', async () => {
    /** Runtime of the form. */
    const runtime = paymentForm('pay')
    /** Field handle. */
    const out: IHolder<IFormFieldHandle> = {}
    /** Scope ref. */
    const scopeOut: IHolder<IFormScopeRef> = {}
    const root = await render(
      <FormNode controller={{ runtime, formId: 'pay' }} scopeOut={scopeOut}>
        <FieldNode name="note" out={out} />
      </FormNode>
    )
    expect(out.current).toMatchObject({
      name: 'note',
      value: '',
      invalid: false,
      controlId: fieldControlId('pay', 'note'),
      errorId: 'pay-note-error'
    })
    expect(runtime.isFieldRegistered('note')).toBe(true)
    await flush(() => out.current?.onValueChange('hello'))
    expect(out.current?.value).toBe('hello')
    await flush(() => out.current?.onInputChange('typed'))
    expect(out.current?.displayValue).toBe('typed')
    expect(out.current?.onBlur()).toBeUndefined()
    await root.rerender(<FormNode controller={{ runtime, formId: 'pay' }} scopeOut={scopeOut} />)
    expect(runtime.isFieldRegistered('note')).toBe(false)
  })

  it('reports a field error as invalid', async () => {
    /** Runtime of the form. */
    const runtime = paymentForm('err')
    /** Field handle. */
    const out: IHolder<IFormFieldHandle> = {}
    await render(
      <FormNode controller={{ runtime, formId: 'err' }} scopeOut={{}}>
        <FieldNode name="card" out={out} />
      </FormNode>
    )
    await flush(() => runtime.validate())
    expect(out.current?.invalid).toBe(true)
    expect(out.current?.error).toBeTypeOf('string')
    expect(out.current?.ariaInvalid).toBe(true)
  })

  it('switches branches through the discriminator field', async () => {
    /** Runtime of the form. */
    const runtime = paymentForm('br')
    /** Discriminator handle. */
    const out: IHolder<IFormFieldHandle> = {}
    await render(
      <FormNode
        controller={{ runtime, formId: 'br', discriminator: 'method', branches: BRANCHES }}
        scopeOut={{}}
      >
        <FieldNode name="method" out={out} />
      </FormNode>
    )
    await flush(() => out.current?.onValueChange('card'))
    expect(runtime.getSnapshot().values.method).toBe('card')
    expect(runtime.isFieldRegistered('iban')).toBe(false)
    await flush(() => out.current?.onInputChange('bank'))
    expect(runtime.isFieldRegistered('iban')).toBe(true)
    expect(runtime.isFieldRegistered('card')).toBe(false)
  })
})

describe('built-in form state and submit', () => {
  it('derives submit and status state from the runtime snapshot', async () => {
    /** Runtime of the form. */
    const runtime = paymentForm('st')
    /** Form state handle. */
    const out: IHolder<IFormStateHandle> = {}
    await render(
      <FormNode controller={{ runtime, formId: 'st' }} scopeOut={{}}>
        <FormStateNode out={out} />
      </FormNode>
    )
    expect(out.current).toMatchObject({ submitting: false, dirty: false })
    await flush(() => runtime.validate())
    /** Error summary after validation. */
    const summary = runtime.getErrorSummary()
    expect(out.current?.errorCount).toBe(summary.count)
    expect(out.current?.announcement).toBe(summary.message)
    expect(out.current?.canSubmit).toBe(runtime.getSubmitControl().canSubmit)
    expect(out.current?.submitBlocked).toBe(out.current?.canSubmit ? undefined : true)
    expect(out.current?.statusText).toBe(formStatusText(true, summary.count, false))
  })

  it('submits valid values, pruning fields of inactive branches', async () => {
    /** Runtime of the form. */
    const runtime = paymentForm('ok')
    runtime.setValue('method', 'card')
    runtime.setValue('card', '4242')
    /** Scope ref. */
    const scopeOut: IHolder<IFormScopeRef> = {}
    await render(
      <FormNode
        controller={{ runtime, formId: 'ok', discriminator: 'method', branches: BRANCHES }}
        scopeOut={scopeOut}
      />
    )
    /** Submit outcome. */
    const outcome = await submitBuiltinForm(scopeOut.current as IFormScopeRef)
    expect(outcome.ok).toBe(true)
    expect(outcome.ok && outcome.values).not.toHaveProperty('iban')
    expect(outcome.ok && outcome.values.card).toBe('4242')
  })

  it('treats a missing discriminator value as the empty branch when pruning', async () => {
    /** Runtime of the form. */
    const runtime = paymentForm('none')
    runtime.setValue('method', undefined)
    /** Scope ref. */
    const scopeOut: IHolder<IFormScopeRef> = {}
    await render(
      <FormNode
        controller={{ runtime, formId: 'none', discriminator: 'method', branches: BRANCHES }}
        scopeOut={scopeOut}
      />
    )
    /** Submit outcome: both branch fields were pruned, nothing required remains. */
    const outcome = await submitBuiltinForm(scopeOut.current as IFormScopeRef)
    expect(outcome.ok).toBe(true)
  })

  it('fails with the error count and focuses the first invalid control', async () => {
    /** Runtime of the form. */
    const runtime = paymentForm('bad')
    /** Scope ref. */
    const scopeOut: IHolder<IFormScopeRef> = {}
    /** Card field handle. */
    const card: IHolder<IFormFieldHandle> = {}
    const root = await render(
      <FormNode controller={{ runtime, formId: 'bad' }} scopeOut={scopeOut}>
        <FieldNode name="card" out={card} />
      </FormNode>
    )
    /** Submit outcome. */
    let outcome: Awaited<ReturnType<typeof submitBuiltinForm>> | undefined
    await flush(async () => {
      outcome = await submitBuiltinForm(scopeOut.current as IFormScopeRef)
    })
    expect(outcome).toEqual({ ok: false, errorCount: runtime.getErrorSummary().count })
    expect(runtime.getErrorSummary().count).toBeGreaterThan(0)
    expect(document.activeElement).toBe(root.container.querySelector('input'))
  })

  it('resets to given values and again only when their content changes', async () => {
    /** Runtime of the form. */
    const runtime = paymentForm('rs')
    /** Scope ref. */
    const scopeOut: IHolder<IFormScopeRef> = {}
    await render(<FormNode controller={{ runtime, formId: 'rs' }} scopeOut={scopeOut} />)
    resetBuiltinForm(scopeOut.current as IFormScopeRef, { note: 'n1' })
    expect(runtime.getSnapshot().values.note).toBe('n1')
    /** Reset calls. */
    const resets: Readonly<Record<string, unknown>>[] = []
    /** Recording reset. */
    const reset = (_scope: IFormScopeRef, values: Readonly<Record<string, unknown>>): void => {
      resets.push(values)
    }
    /** Loaded values. */
    const loaded = { note: 'loaded' }
    const root = await render(
      <ValuesNode scope={scopeOut.current as IFormScopeRef} values={undefined} reset={reset} />
    )
    expect(resets).toEqual([])
    await root.rerender(
      <ValuesNode scope={scopeOut.current as IFormScopeRef} values={loaded} reset={reset} />
    )
    await root.rerender(
      <ValuesNode scope={scopeOut.current as IFormScopeRef} values={loaded} reset={reset} />
    )
    expect(resets).toEqual([loaded])
    /** Same content under a new identity, as a derive recomputes it. */
    const recomputed = { note: 'loaded' }
    await root.rerender(
      <ValuesNode scope={scopeOut.current as IFormScopeRef} values={recomputed} reset={reset} />
    )
    expect(resets).toEqual([loaded])
    /** Changed content. */
    const reloaded = { note: 'reloaded' }
    await root.rerender(
      <ValuesNode scope={scopeOut.current as IFormScopeRef} values={reloaded} reset={reset} />
    )
    expect(resets).toEqual([loaded, reloaded])
  })
})

describe('built-in field steps', () => {
  it('validates listed fields only, counting their errors and focusing the first one', async () => {
    /** Runtime of the form. */
    const runtime = paymentForm('vf')
    /** Scope ref. */
    const scopeOut: IHolder<IFormScopeRef> = {}
    /** Card field handle. */
    const card: IHolder<IFormFieldHandle> = {}
    const root = await render(
      <FormNode controller={{ runtime, formId: 'vf' }} scopeOut={scopeOut}>
        <FieldNode name="card" out={card} />
      </FormNode>
    )
    /** Validation outcome. */
    let outcome: Awaited<ReturnType<typeof validateBuiltinFields>> | undefined
    await flush(async () => {
      outcome = await validateBuiltinFields(scopeOut.current as IFormScopeRef, ['card'])
    })
    expect(outcome).toEqual({ ok: false, errorCount: 1 })
    expect(runtime.getSnapshot().errors).not.toHaveProperty('iban')
    expect(card.current?.invalid).toBe(true)
    expect(document.activeElement).toBe(root.container.querySelector('input'))
    runtime.setValue('card', '4242')
    expect(await validateBuiltinFields(scopeOut.current as IFormScopeRef, ['card'])).toEqual({
      ok: true
    })
  })

  it('sets a field value, skipping a field the user edited when only pristine fields fill', async () => {
    /** Runtime of the form. */
    const runtime = paymentForm('sf')
    /** Scope ref. */
    const scopeOut: IHolder<IFormScopeRef> = {}
    await render(<FormNode controller={{ runtime, formId: 'sf' }} scopeOut={scopeOut} />)
    /** Scope of the form. */
    const scope = scopeOut.current as IFormScopeRef
    setBuiltinField(scope, 'note', 'auto', true)
    expect(runtime.getSnapshot().values.note).toBe('auto')
    runtime.setValue('note', 'mine')
    setBuiltinField(scope, 'note', 'auto2', true)
    expect(runtime.getSnapshot().values.note).toBe('mine')
    setBuiltinField(scope, 'note', 'forced', false)
    expect(runtime.getSnapshot().values.note).toBe('forced')
  })
})

/** Calls `useFormValues`. */
function ValuesNode(props: {
  readonly scope: IFormScopeRef
  readonly values: Readonly<Record<string, unknown>> | undefined
  readonly reset: (scope: IFormScopeRef, values: Readonly<Record<string, unknown>>) => void
}) {
  useFormValues(props.scope, props.values, props.reset)
  return null
}

/** Per-field probe counting its renders. */
function FieldHookProbe(props: {
  readonly runtime: FormRuntime<Record<string, unknown>>
  readonly field: string
  readonly out: IHolder<IUseFormFieldResult>
}) {
  /** Field result. */
  const result = useFormField(props.runtime, props.field)
  props.out.current = result
  props.out.renders = (props.out.renders ?? 0) + 1
  return null
}

describe('useFormField', () => {
  it('re-renders only the edited field and binds its setters', async () => {
    /** Runtime of the form. */
    const runtime = paymentForm('ff')
    /** Note field. */
    const note: IHolder<IUseFormFieldResult> = {}
    /** Card field. */
    const card: IHolder<IUseFormFieldResult> = {}
    await render(
      <>
        <FieldHookProbe runtime={runtime} field="note" out={note} />
        <FieldHookProbe runtime={runtime} field="card" out={card} />
      </>
    )
    /** Card renders before the note edit. */
    const cardRenders = card.renders
    await flush(() => note.current?.setValue('x'))
    expect(note.current?.value).toBe('x')
    expect(card.renders).toBe(cardRenders)
    await flush(() => note.current?.setInputValue('y'))
    expect(note.current?.formattedValue).toBe('y')
  })
})
