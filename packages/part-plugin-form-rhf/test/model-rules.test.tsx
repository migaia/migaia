// @vitest-environment jsdom
/**
 * The `rhf` engine enforces a model's declarative field rules the same way the built-in engine
 * does: required, pattern and the other rules, a field `message` key shown in the page language
 * (and rewritten after a locale switch), the form-level validator, and no rules for fields of an
 * inactive discriminator branch. `validateRhfFields` reports the same errors for the listed
 * fields.
 */
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { IModelConfig } from '@migaia/part-runtime'
import { I18nRuntime } from '@migaia/part-runtime/shell'
import type { IFormScopeRef } from '@migaia/part-plugin-react/runtime'
import { validateRhfFields } from '../src/scope.ts'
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

/** Declarative project model without any Standard Schema. */
const MODEL = {
  kind: 'model',
  fields: {
    method: { type: 'enum', options: ['card', 'bank'], default: 'card' },
    title: { type: 'string', required: true },
    id: {
      type: 'string',
      required: true,
      pattern: '^[a-z]+$',
      message: 'console:project.errInvalidSlug'
    },
    card: { type: 'string', required: true },
    iban: { type: 'string', required: true }
  }
} as unknown as IModelConfig

/** Field names rendered by the test form. */
const FIELDS = ['method', 'title', 'id', 'card', 'iban'] as const

/** Creates the page i18n runtime with the slug message in both languages. */
function pageI18n(): I18nRuntime {
  return new I18nRuntime('zh', {
    console: {
      zh: { 'project.errInvalidSlug': '只能使用小写字母' },
      en: { 'project.errInvalidSlug': 'Use lowercase letters only' }
    }
  })
}

/** One rhf field rendered as an input carrying its name. */
function RhfInput(props: { readonly ctrl: IRhfFormController; readonly name: string }) {
  /** Isolated field state. */
  const field = useRhfField(props.ctrl.control, props.name)
  return <input name={props.name} value={String(field.value ?? '')} readOnly />
}

/** Form owner publishing its model-backed controller into `scope`. */
function ModelForm(props: { readonly scope: IFormScopeRef; readonly i18n: I18nRuntime }) {
  /** RHF controller under test. */
  const ctrl = useRhfFormController<Record<string, unknown>>({
    model: MODEL,
    i18n: props.i18n,
    formValidator: (values) => (values.title === 'taken' ? { title: 'title taken' } : undefined),
    defaultValues: { method: 'card', title: '', id: '', card: '', iban: '' },
    discriminator: 'method',
    branchFields: { card: ['card'], bank: ['iban'] },
    formId: 'model-form'
  })
  props.scope.current = ctrl
  return (
    <form id="model-form">
      {FIELDS.map((name) => (
        <RhfInput key={name} ctrl={ctrl} name={name} />
      ))}
    </form>
  )
}

/** Mounts the model form and returns its scope ref. */
async function mountForm(i18n: I18nRuntime): Promise<IFormScopeRef> {
  /** Scope ref filled by the form owner. */
  const scope: IFormScopeRef = { current: undefined }
  await act(async () => {
    root.render(<ModelForm scope={scope} i18n={i18n} />)
  })
  return scope
}

/** Current error message of `name`. */
function errorOf(ctrl: IRhfFormController, name: string): string | undefined {
  /** RHF error entry of the field. */
  const error = ctrl.form.getFieldState(name).error
  return typeof error?.message === 'string' ? error.message : undefined
}

describe('rhf engine with declarative model rules', () => {
  it('rejects a submit that breaks required and pattern rules, skipping the inactive branch', async () => {
    /** Scope of the mounted form. */
    const scope = await mountForm(pageI18n())
    /** Controller under test. */
    const ctrl = scope.current as IRhfFormController
    await act(async () => {
      ctrl.setValue('id', 'Bad Slug!')
    })
    /** Submit outcome. */
    let ok: boolean | undefined
    await act(async () => {
      ok = (await ctrl.submit()).ok
    })
    expect(ok).toBe(false)
    expect(errorOf(ctrl, 'title')).toBeTypeOf('string')
    expect(errorOf(ctrl, 'id')).toBe('只能使用小写字母')
    expect(errorOf(ctrl, 'card')).toBeTypeOf('string')
    expect(errorOf(ctrl, 'iban')).toBeUndefined()
  })

  it('runs the form validator and accepts values that meet every rule', async () => {
    /** Scope of the mounted form. */
    const scope = await mountForm(pageI18n())
    /** Controller under test. */
    const ctrl = scope.current as IRhfFormController
    await act(async () => {
      ctrl.setValue('title', 'taken')
      ctrl.setValue('id', 'shop')
      ctrl.setValue('card', '4242')
    })
    await act(async () => {
      await ctrl.submit()
    })
    expect(errorOf(ctrl, 'title')).toBe('title taken')
    await act(async () => {
      ctrl.setValue('title', 'Shop')
    })
    /** Second submit outcome. */
    let ok: boolean | undefined
    await act(async () => {
      ok = (await ctrl.submit()).ok
    })
    expect(ok).toBe(true)
  })

  it('validates listed fields with the model rules and rewrites the message on a locale switch', async () => {
    /** Page i18n runtime. */
    const i18n = pageI18n()
    /** Scope of the mounted form. */
    const scope = await mountForm(i18n)
    /** Controller under test. */
    const ctrl = scope.current as IRhfFormController
    await act(async () => {
      ctrl.setValue('id', 'BAD')
    })
    /** Validation outcome of the id field. */
    let outcome: Awaited<ReturnType<typeof validateRhfFields>> | undefined
    await act(async () => {
      outcome = await validateRhfFields(scope, ['id'])
    })
    expect(outcome).toEqual({ ok: false, errorCount: 1 })
    expect(errorOf(ctrl, 'title')).toBeUndefined()
    expect(errorOf(ctrl, 'id')).toBe('只能使用小写字母')
    await act(async () => {
      i18n.setLocale('en')
    })
    await act(async () => {
      await Promise.resolve()
    })
    expect(errorOf(ctrl, 'id')).toBe('Use lowercase letters only')
  })
})
