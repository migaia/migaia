/**
 * Form scope runtime (`framework/react/form-scope.ts`). A `node.form` provides its engine
 * controller through `FormScopeContext` as a stable ref, so descendant `field` nodes, `{ $field }`
 * / `{ $form }` bindings and `{ submitForm: true }` steps reach the controller without re-rendering
 * when the form owner re-renders. Also holds the built-in `FormRuntime` adapters to the
 * engine-neutral handles.
 */
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useSyncExternalStore
} from 'react'
import {
  fieldControlId,
  focusFirstInvalidElement,
  formStatusText,
  type FormRuntime,
  type IFormFieldHandle,
  type IFormStateHandle,
  type IFormSubmitOutcome,
  type IFormValidateOutcome
} from '@migaia/part-runtime'
import { useFormField } from './form-hooks.ts'

/** Stable holder of the nearest form controller; `current` is refreshed on every form render. */
export type IFormScopeRef = { current: unknown }

/** React context carrying the nearest `node.form` controller ref; generated code always provides it. */
export const FormScopeContext = createContext<IFormScopeRef>({ current: undefined })

/** Returns a ref whose identity never changes and whose `current` is the latest `controller`. */
export function useFormScopeRef(controller: unknown): IFormScopeRef {
  /** Stable ref object handed to `FormScopeContext.Provider`. */
  const ref = useRef<unknown>(controller)
  ref.current = controller
  return ref
}

/** Reads the nearest form controller ref provided by an ancestor `node.form`. */
export function useFormScope(): IFormScopeRef {
  return useContext(FormScopeContext)
}

/** Built-in form controller shape placed in the scope by the built-in `useFormModel` emission. */
type IBuiltinScope = {
  readonly runtime: FormRuntime<Record<string, unknown>>
  readonly formId: string
  readonly discriminator?: string
  readonly branches?: Readonly<Record<string, readonly string[]>>
}

/** Unregisters fields belonging to inactive discriminated-union branches on `runtime`. */
function pruneInactiveBranches(
  runtime: FormRuntime<Record<string, unknown>>,
  discriminator: string,
  branches: Readonly<Record<string, readonly string[]>>
): void {
  /** Active branch key currently selected by the discriminator field. */
  const activeKey = String(runtime.getSnapshot().values[discriminator] ?? '')
  /** Active field names retained for the selected branch. */
  const activeSet = new Set(branches[activeKey] ?? [])
  for (const [branchName, fields] of Object.entries(branches)) {
    if (branchName === activeKey) continue
    for (const field of fields) {
      if (!activeSet.has(field)) runtime.unregisterField(field)
    }
  }
}

/** Registers `name` now and returns the cleanup that unregisters it when the field node unmounts. */
function registerWhileMounted(
  runtime: FormRuntime<Record<string, unknown>>,
  name: string
): () => void {
  runtime.registerField(name)
  return () => runtime.unregisterField(name)
}

/**
 * Adapts one built-in `FormRuntime` field to `IFormFieldHandle`; registers on mount and unregisters
 * on unmount.
 */
export function useBuiltinFieldHandle(scope: IFormScopeRef, name: string): IFormFieldHandle {
  /** Built-in controller published by the owning form node. */
  const { runtime, formId, discriminator, branches } = scope.current as IBuiltinScope
  /** Isolated snapshot of this field only. */
  const snap = useFormField(runtime, name)
  useEffect(() => registerWhileMounted(runtime, name), [runtime, name])
  /** True when this field controls a discriminated-union branch map. */
  const isDiscriminator =
    discriminator !== undefined && branches !== undefined && name === discriminator
  return {
    name,
    value: snap.value,
    displayValue: snap.formattedValue,
    error: snap.error,
    invalid: snap.error !== undefined,
    controlId: fieldControlId(formId, name),
    errorId: `${formId}-${name}-error`,
    ariaInvalid: snap.aria['aria-invalid'],
    ariaDescribedBy: snap.aria['aria-describedby'],
    ariaRequired: snap.aria['aria-required'],
    onValueChange: isDiscriminator
      ? (value) => runtime.switchBranch(discriminator, String(value), branches)
      : (value) => runtime.setValue(name, value),
    onInputChange: isDiscriminator
      ? (raw) => runtime.switchBranch(discriminator, raw, branches)
      : (raw) => runtime.setInputValue(name, raw),
    onBlur: () => undefined
  }
}

/** Subscribes to built-in form-level status for confirm-button linkage and the live error region. */
export function useBuiltinFormState(scope: IFormScopeRef): IFormStateHandle {
  /** Built-in runtime published by the owning form node. */
  const { runtime } = scope.current as IBuiltinScope
  /** Whole-form snapshot; only nodes binding `{ $form }` subscribe to it. */
  const snapshot = useSyncExternalStore(runtime.subscribe, runtime.getSnapshot)
  /** Submit enablement derived from the snapshot. */
  const control = runtime.getSubmitControl()
  /** Live-region summary of the current errors. */
  const summary = runtime.getErrorSummary()
  return {
    canSubmit: control.canSubmit,
    submitBlocked: control.canSubmit ? undefined : true,
    submitting: snapshot.submitting,
    dirty: snapshot.dirty,
    errorCount: summary.count,
    announcement: summary.message,
    statusText: formStatusText(!snapshot.submitting, summary.count, snapshot.dirty)
  }
}

/**
 * Validates and submits a built-in form; on failure focuses the first invalid control inside the
 * form root.
 */
export async function submitBuiltinForm(scope: IFormScopeRef): Promise<IFormSubmitOutcome> {
  /** Built-in controller published by the owning form node. */
  const { runtime, formId, discriminator, branches } = scope.current as IBuiltinScope
  if (discriminator !== undefined && branches !== undefined) {
    pruneInactiveBranches(runtime, discriminator, branches)
  }
  /** Submittable values captured before `submit` resets the dirty baseline. */
  const values = runtime.getSubmittableValues()
  const ok = await runtime.submit()
  if (ok) return { ok: true, values }
  runtime.focusFirstInvalid(document.getElementById(formId))
  return { ok: false, errorCount: runtime.getErrorSummary().count }
}

/**
 * Validates only `names` of a built-in form (`validateForm` step) and marks them touched; on
 * failure focuses the first invalid listed control inside the form root.
 */
export async function validateBuiltinFields(
  scope: IFormScopeRef,
  names: readonly string[]
): Promise<IFormValidateOutcome> {
  /** Built-in controller published by the owning form node. */
  const { runtime, formId, discriminator, branches } = scope.current as IBuiltinScope
  if (discriminator !== undefined && branches !== undefined) {
    pruneInactiveBranches(runtime, discriminator, branches)
  }
  /** Errors of the listed fields, in list order. */
  const errors = await runtime.validateFields(names)
  /** Number of listed fields showing an error. */
  const errorCount = Object.keys(errors).length
  if (errorCount === 0) return { ok: true }
  focusFirstInvalidElement(document.getElementById(formId), errors)
  return { ok: false, errorCount }
}

/**
 * Writes `value` into `name` of a built-in form (`setField` step); with `onlyIfPristine` a field
 * the user edited keeps its value.
 */
export function setBuiltinField(
  scope: IFormScopeRef,
  name: string,
  value: unknown,
  onlyIfPristine: boolean
): void {
  ;(scope.current as IBuiltinScope).runtime.setFieldValue(name, value, { onlyIfPristine })
}

/** Resets the built-in form to `values` (model defaults fill missing fields). */
export function resetBuiltinForm(
  scope: IFormScopeRef,
  values: Readonly<Record<string, unknown>>
): void {
  ;(scope.current as IBuiltinScope).runtime.reset(values)
}

/**
 * True when `a` and `b` hold the same keys with `Object.is`-equal values. One pass over each
 * record's own keys.
 */
function sameValues(
  a: Readonly<Record<string, unknown>>,
  b: Readonly<Record<string, unknown>>
): boolean {
  /** Keys of `a`. */
  const keys = Object.keys(a)
  if (keys.length !== Object.keys(b).length) return false
  for (const key of keys) if (!Object.hasOwn(b, key) || !Object.is(a[key], b[key])) return false
  return true
}

/**
 * Resets the owning form through `reset` whenever the content of the `values` record changes; runs
 * before paint so loaded values never flash model defaults. A record recomputed with the same
 * content (a derive re-running) does not reset, so what the user typed stays.
 */
export function useFormValues(
  scope: IFormScopeRef,
  values: Readonly<Record<string, unknown>> | undefined,
  reset: (scope: IFormScopeRef, values: Readonly<Record<string, unknown>>) => void
): void {
  /** Values record last applied to this scope, compared by content on the next render. */
  const applied = useRef<Readonly<Record<string, unknown>> | undefined>(undefined)
  useLayoutEffect(() => {
    if (values === undefined) return
    if (applied.current !== undefined && sameValues(applied.current, values)) return
    applied.current = values
    reset(scope, values)
  }, [scope, values, reset])
}
