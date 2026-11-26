// @vitest-environment jsdom
import { act, useRef, useState, useSyncExternalStore } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { FormRuntime, type IModelConfig } from '@migaia/part-runtime'
import {
  useRhfField,
  useRhfFormController,
  useRhfSubmitState,
  useRhfWatch
} from '../src/runtime.ts'

/** Enables React 19 `act(...)` flushing inside jsdom. */
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** Active DOM mount point cleaned up after each test. */
let container: HTMLDivElement
/** Active React root unmounted after each test. */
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

/** Discriminated-union account form values shared by built-in and RHF dialogs. */
type IAccountValues = {
  type: 'personal' | 'company'
  fullName?: string
  nationalId?: string
  companyName?: string
  taxId?: string
  region: 'US' | 'EU'
  tier: string
  features: string[]
  customBadge?: string
  requireNotes: boolean
  notes?: string
}

/** Branch field map separating `personal` and `company` fields. */
const BRANCH_FIELDS: Readonly<Record<string, readonly string[]>> = {
  personal: ['fullName', 'nationalId'],
  company: ['companyName', 'taxId']
}

/** Dependent select options keyed by `region`. */
const REGION_TIERS: Readonly<Record<'US' | 'EU', readonly string[]>> = {
  US: ['us-basic', 'us-pro'],
  EU: ['eu-starter', 'eu-enterprise']
}

/** Dependent checkbox group options keyed by `region`. */
const REGION_FEATURES: Readonly<Record<'US' | 'EU', readonly string[]>> = {
  US: ['ach', 'fedex'],
  EU: ['sepa', 'vat']
}

/**
 * Standard Schema v1 (Zod) enforcing discriminated branches, custom control, and conditional
 * required field.
 */
const ACCOUNT_SCHEMA = z
  .object({
    type: z.enum(['personal', 'company']),
    fullName: z.string().optional(),
    nationalId: z.string().optional(),
    companyName: z.string().optional(),
    taxId: z.string().optional(),
    region: z.enum(['US', 'EU']),
    tier: z.string().min(1, 'tier required'),
    features: z.array(z.string()),
    customBadge: z.string().optional(),
    requireNotes: z.boolean(),
    notes: z.string().optional()
  })
  .superRefine((data, ctx) => {
    if (data.type === 'personal') {
      if (!data.fullName || data.fullName.trim().length === 0) {
        ctx.addIssue({ code: 'custom', path: ['fullName'], message: 'full name required' })
      }
      if (!data.nationalId || data.nationalId.trim().length < 4) {
        ctx.addIssue({ code: 'custom', path: ['nationalId'], message: 'national id too short' })
      }
    } else {
      if (!data.companyName || data.companyName.trim().length === 0) {
        ctx.addIssue({ code: 'custom', path: ['companyName'], message: 'company name required' })
      }
      if (!data.taxId || data.taxId.trim().length < 5) {
        ctx.addIssue({ code: 'custom', path: ['taxId'], message: 'tax id too short' })
      }
    }
    if (data.region === 'EU' && (!data.customBadge || !data.customBadge.startsWith('EU-'))) {
      ctx.addIssue({
        code: 'custom',
        path: ['customBadge'],
        message: 'EU badge must start with EU-'
      })
    }
    if (data.requireNotes && (!data.notes || data.notes.trim().length === 0)) {
      ctx.addIssue({
        code: 'custom',
        path: ['notes'],
        message: 'notes required when flagged'
      })
    }
  })

/** Model metadata shared by built-in `FormRuntime`. */
const ACCOUNT_MODEL: IModelConfig = {
  kind: 'model',
  fields: {
    type: { type: 'string', required: true, default: 'personal' },
    fullName: { type: 'string', required: true, default: '' },
    nationalId: { type: 'string', required: true, default: '' },
    companyName: { type: 'string', required: true, default: '' },
    taxId: { type: 'string', required: true, default: '' },
    region: { type: 'string', required: true, default: 'US' },
    tier: { type: 'string', required: true, default: 'us-basic' },
    features: { type: 'array', default: [] },
    customBadge: { type: 'string', default: '' },
    requireNotes: { type: 'boolean', default: false },
    notes: { type: 'string', default: '' }
  },
  dependencies: { requireNotes: ['notes'], region: ['customBadge'] }
}

/** Adds or removes one feature flag from an immutable feature list. */
function toggleFeatureItem(
  current: readonly string[],
  feature: string,
  checked: boolean
): string[] {
  if (checked) return [...current, feature]
  return current.filter((item) => item !== feature)
}

/**
 * Submits a built-in dialog form, closing it on valid submission or focusing the first invalid
 * control.
 */
async function submitBuiltinDialog(
  form: FormRuntime<IAccountValues>,
  formEl: HTMLFormElement | null,
  onResult: (payload: IAccountValues | null) => void,
  setOpen: (open: boolean) => void
): Promise<void> {
  /** Validated submit callback forwarding cleaned values and closing the dialog. */
  const ok = await form.submit()
  if (ok) {
    onResult({ ...form.getSubmittableValues() })
    setOpen(false)
  } else {
    form.focusFirstInvalid(formEl)
  }
}

/** Submits an RHF dialog form, closing it on valid submission or focusing the first invalid control. */
async function submitRhfDialog(
  ctrl: ReturnType<typeof useRhfFormController<IAccountValues>>,
  formEl: HTMLFormElement | null,
  onResult: (payload: IAccountValues | null) => void,
  setOpen: (open: boolean) => void
): Promise<void> {
  /** RHF submit outcome with inactive branch fields stripped. */
  const res = await ctrl.submit(undefined, undefined, formEl)
  if (res.ok) {
    onResult({ ...res.values })
    setOpen(false)
  }
}

/** Shared initial values for both dialog implementations. */
function makeInitialValues(): IAccountValues {
  return {
    type: 'personal',
    fullName: '',
    nationalId: '',
    companyName: '',
    taxId: '',
    region: 'US',
    tier: 'us-basic',
    features: [],
    customBadge: '',
    requireNotes: false,
    notes: ''
  }
}

/** Single feature checkbox item forwarding immutable toggles to its parent group. */
function FeatureCheckboxItem(props: {
  readonly feature: string
  readonly selected: readonly string[]
  readonly onChange: (next: string[]) => void
}) {
  return (
    <label>
      <input
        type="checkbox"
        data-feature={props.feature}
        checked={props.selected.includes(props.feature)}
        onChange={(e) =>
          props.onChange(toggleFeatureItem(props.selected, props.feature, e.target.checked))
        }
      />
      {props.feature}
    </label>
  )
}

/** Checkbox group rendering feature toggles without nested callbacks inside `.map(...)`. */
function FeatureCheckboxGroup(props: {
  readonly options: readonly string[]
  readonly selected: readonly string[]
  readonly onChange: (next: string[]) => void
}) {
  return (
    <div data-testid="feature-group">
      {props.options.map((feat) => (
        <FeatureCheckboxItem
          key={feat}
          feature={feat}
          selected={props.selected}
          onChange={props.onChange}
        />
      ))}
    </div>
  )
}

/** Captures the final dialog result without nesting callbacks inside `act(...)`. */
class DialogResultCapture {
  /** Last payload emitted by the dialog (`null` on cancel, `undefined` while still open). */
  value: IAccountValues | null | undefined = undefined

  /** Callback passed directly as a dialog component's `onResult` prop. */
  readonly record = (payload: IAccountValues | null): void => {
    this.value = payload
  }
}

/** Custom badge picker control participating in value binding, validation, and ARIA. */
function CustomBadgeControl(props: {
  readonly id: string
  readonly value: string
  readonly invalid: boolean
  readonly describedBy?: string
  readonly errorId: string
  readonly error?: string
  readonly onChange: (val: string) => void
}) {
  return (
    <div data-testid="custom-badge-control">
      <label htmlFor={props.id}>EU Badge</label>
      <input
        id={props.id}
        name="customBadge"
        data-field="customBadge"
        value={props.value}
        aria-invalid={props.invalid ? 'true' : undefined}
        aria-describedby={props.describedBy}
        onChange={(e) => props.onChange(e.target.value)}
      />
      <button type="button" data-testid="pick-eu-badge" onClick={() => props.onChange('EU-900')}>
        Set EU-900
      </button>
      {props.error !== undefined ? (
        <span id={props.errorId} data-testid="err-customBadge">
          {props.error}
        </span>
      ) : null}
    </div>
  )
}

/** Dynamic dialog form powered by built-in `FormRuntime`. */
function BuiltinDynamicDialog(props: {
  readonly onResult: (payload: IAccountValues | null) => void
}) {
  /** Dialog open state. */
  const [open, setOpen] = useState(true)
  /** Form element ref for focusing the first invalid control. */
  const formRef = useRef<HTMLFormElement | null>(null)
  /** Stable FormRuntime instance configured with Zod schema and initial `personal` branch. */
  const runtimeRef = useRef<FormRuntime<IAccountValues> | null>(null)
  if (runtimeRef.current === null) {
    runtimeRef.current = new FormRuntime<IAccountValues>('account', ACCOUNT_MODEL, {
      formId: 'dlg-builtin',
      initialValues: makeInitialValues(),
      schema: ACCOUNT_SCHEMA
    })
    runtimeRef.current.switchBranch('type', 'personal', BRANCH_FIELDS)
  }
  /** Active built-in form runtime. */
  const form = runtimeRef.current
  /** Reactive form snapshot. */
  const snap = useSyncExternalStore(form.subscribe, form.getSnapshot)
  /** Current account type branch. */
  const accountType = snap.values.type
  /** Current region driving dependent select/checkbox/custom control. */
  const region = snap.values.region
  /** Current submit linkage state. */
  const submitControl = form.getSubmitControl()
  /** Current live-region error summary. */
  const summary = form.getErrorSummary()
  /** Active tier options for `region`. */
  const tierOptions = REGION_TIERS[region]
  /** Active checkbox options for `region`. */
  const featureOptions = REGION_FEATURES[region]

  if (!open) return <div data-testid="dialog-closed">closed</div>

  return (
    <div role="dialog" aria-label="Account Dialog">
      <form ref={formRef} id="dlg-builtin">
        <button
          type="button"
          data-testid="switch-personal"
          onClick={() => form.switchBranch('type', 'personal', BRANCH_FIELDS)}
        >
          Personal
        </button>
        <button
          type="button"
          data-testid="switch-company"
          onClick={() => form.switchBranch('type', 'company', BRANCH_FIELDS)}
        >
          Company
        </button>

        {accountType === 'personal' ? (
          <div>
            <input
              name="fullName"
              value={snap.values.fullName ?? ''}
              aria-required="true"
              aria-invalid={snap.errors.fullName ? 'true' : undefined}
              aria-describedby={form.getFieldAria('fullName')['aria-describedby']}
              onChange={(e) => form.setValue('fullName', e.target.value)}
            />
            {snap.errors.fullName ? (
              <span id="dlg-builtin-fullName-error">{snap.errors.fullName}</span>
            ) : null}
            <input
              name="nationalId"
              value={snap.values.nationalId ?? ''}
              aria-required="true"
              aria-invalid={snap.errors.nationalId ? 'true' : undefined}
              aria-describedby={form.getFieldAria('nationalId')['aria-describedby']}
              onChange={(e) => form.setValue('nationalId', e.target.value)}
            />
            {snap.errors.nationalId ? (
              <span id="dlg-builtin-nationalId-error">{snap.errors.nationalId}</span>
            ) : null}
          </div>
        ) : (
          <div>
            <input
              name="companyName"
              value={snap.values.companyName ?? ''}
              aria-required="true"
              aria-invalid={snap.errors.companyName ? 'true' : undefined}
              aria-describedby={form.getFieldAria('companyName')['aria-describedby']}
              onChange={(e) => form.setValue('companyName', e.target.value)}
            />
            {snap.errors.companyName ? (
              <span id="dlg-builtin-companyName-error">{snap.errors.companyName}</span>
            ) : null}
            <input
              name="taxId"
              value={snap.values.taxId ?? ''}
              aria-required="true"
              aria-invalid={snap.errors.taxId ? 'true' : undefined}
              aria-describedby={form.getFieldAria('taxId')['aria-describedby']}
              onChange={(e) => form.setValue('taxId', e.target.value)}
            />
            {snap.errors.taxId ? (
              <span id="dlg-builtin-taxId-error">{snap.errors.taxId}</span>
            ) : null}
          </div>
        )}

        <select
          name="region"
          value={region}
          onChange={(e) => {
            const next = e.target.value as 'US' | 'EU'
            form.setValue('region', next)
            form.setValue('tier', REGION_TIERS[next][0])
            form.setValue('features', [])
          }}
        >
          <option value="US">US</option>
          <option value="EU">EU</option>
        </select>

        <select
          name="tier"
          value={snap.values.tier}
          onChange={(e) => form.setValue('tier', e.target.value)}
        >
          {tierOptions.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>

        <FeatureCheckboxGroup
          options={featureOptions}
          selected={snap.values.features ?? []}
          onChange={(next) => form.setValue('features', next)}
        />

        {region === 'EU' ? (
          <CustomBadgeControl
            id="dlg-builtin-customBadge"
            value={snap.values.customBadge ?? ''}
            invalid={Boolean(snap.errors.customBadge)}
            describedBy={form.getFieldAria('customBadge')['aria-describedby']}
            errorId="dlg-builtin-customBadge-error"
            error={snap.errors.customBadge}
            onChange={(val) => form.setValue('customBadge', val)}
          />
        ) : null}

        <input
          type="checkbox"
          name="requireNotes"
          checked={snap.values.requireNotes}
          onChange={(e) => {
            form.setValue('requireNotes', e.target.checked)
            form.validate()
          }}
        />
        <input
          name="notes"
          value={snap.values.notes ?? ''}
          aria-required={snap.values.requireNotes ? 'true' : undefined}
          aria-invalid={snap.errors.notes ? 'true' : undefined}
          aria-describedby={form.getFieldAria('notes')['aria-describedby']}
          onChange={(e) => form.setValue('notes', e.target.value)}
        />
        {snap.errors.notes ? <span id="dlg-builtin-notes-error">{snap.errors.notes}</span> : null}

        <div role="alert" data-testid="live-summary">
          {summary.message}
        </div>
        {submitControl.disabledReason ? (
          <div data-testid="disabled-reason">{submitControl.disabledReason}</div>
        ) : null}

        <button
          type="button"
          data-testid="confirm-btn"
          aria-disabled={submitControl['aria-disabled'] ? 'true' : undefined}
          disabled={!submitControl.canSubmit}
          onClick={() => void submitBuiltinDialog(form, formRef.current, props.onResult, setOpen)}
        >
          Confirm
        </button>
        <button
          type="button"
          data-testid="cancel-btn"
          onClick={() => {
            form.reset()
            props.onResult(null)
            setOpen(false)
          }}
        >
          Cancel
        </button>
      </form>
    </div>
  )
}

/** Dynamic dialog form powered by `react-hook-form` (`useRhfFormController`). */
function RhfDynamicDialog(props: { readonly onResult: (payload: IAccountValues | null) => void }) {
  /** Dialog open state. */
  const [open, setOpen] = useState(true)
  /** Form element ref for focus-first-invalid verification. */
  const formRef = useRef<HTMLFormElement | null>(null)
  /** Native RHF controller configured with Zod schema, branch fields, and dependencies. */
  const ctrl = useRhfFormController<IAccountValues>({
    formId: 'dlg-rhf',
    defaultValues: makeInitialValues(),
    schema: ACCOUNT_SCHEMA,
    discriminator: 'type',
    branchFields: BRANCH_FIELDS,
    dependencies: { requireNotes: ['notes'], region: ['customBadge'] },
    requiredFields: ['fullName', 'nationalId', 'companyName', 'taxId'],
    shouldUnregister: true
  })
  /**
   * Watched branch value; `region` and `requireNotes` are registered via `useRhfField` so
   * `shouldUnregister` preserves them.
   */
  const accountType = useRhfWatch(ctrl.control, 'type') ?? 'personal'
  /** Isolated form-level submit linkage and error summary. */
  const submitState = useRhfSubmitState(ctrl.control)
  /** Active branch and shared field handles. */
  const regionField = useRhfField(ctrl.control, 'region')
  const requireNotesField = useRhfField(ctrl.control, 'requireNotes')
  const region: 'US' | 'EU' = regionField.value === 'EU' ? 'EU' : 'US'
  const requireNotes = Boolean(requireNotesField.value)
  const fullName = useRhfField(ctrl.control, 'fullName')
  const nationalId = useRhfField(ctrl.control, 'nationalId')
  const companyName = useRhfField(ctrl.control, 'companyName')
  const taxId = useRhfField(ctrl.control, 'taxId')
  const tier = useRhfField(ctrl.control, 'tier')
  const features = useRhfField(ctrl.control, 'features')
  const customBadge = useRhfField(ctrl.control, 'customBadge')
  const notes = useRhfField(ctrl.control, 'notes')

  if (!open) return <div data-testid="dialog-closed">closed</div>

  /** Active tier options for `region`. */
  const tierOptions = REGION_TIERS[region]
  /** Active feature checkboxes for `region`. */
  const featureOptions = REGION_FEATURES[region]

  return (
    <div role="dialog" aria-label="Account Dialog">
      <form ref={formRef} id="dlg-rhf">
        <button
          type="button"
          data-testid="switch-personal"
          onClick={() => ctrl.switchBranch('personal')}
        >
          Personal
        </button>
        <button
          type="button"
          data-testid="switch-company"
          onClick={() => ctrl.switchBranch('company')}
        >
          Company
        </button>

        {accountType === 'personal' ? (
          <div>
            <input
              name="fullName"
              value={fullName.displayValue}
              aria-required="true"
              aria-invalid={fullName.invalid ? 'true' : undefined}
              aria-describedby={fullName.aria['aria-describedby']}
              onChange={(e) => fullName.onChange(e.target.value)}
            />
            {fullName.error ? <span id={fullName.errorId}>{fullName.error}</span> : null}
            <input
              name="nationalId"
              value={nationalId.displayValue}
              aria-required="true"
              aria-invalid={nationalId.invalid ? 'true' : undefined}
              aria-describedby={nationalId.aria['aria-describedby']}
              onChange={(e) => nationalId.onChange(e.target.value)}
            />
            {nationalId.error ? <span id={nationalId.errorId}>{nationalId.error}</span> : null}
          </div>
        ) : (
          <div>
            <input
              name="companyName"
              value={companyName.displayValue}
              aria-required="true"
              aria-invalid={companyName.invalid ? 'true' : undefined}
              aria-describedby={companyName.aria['aria-describedby']}
              onChange={(e) => companyName.onChange(e.target.value)}
            />
            {companyName.error ? <span id={companyName.errorId}>{companyName.error}</span> : null}
            <input
              name="taxId"
              value={taxId.displayValue}
              aria-required="true"
              aria-invalid={taxId.invalid ? 'true' : undefined}
              aria-describedby={taxId.aria['aria-describedby']}
              onChange={(e) => taxId.onChange(e.target.value)}
            />
            {taxId.error ? <span id={taxId.errorId}>{taxId.error}</span> : null}
          </div>
        )}

        <select
          name="region"
          value={region}
          onChange={(e) => {
            const next = e.target.value as 'US' | 'EU'
            regionField.onChange(next)
            tier.onChange(REGION_TIERS[next][0])
            features.onChange([])
          }}
        >
          <option value="US">US</option>
          <option value="EU">EU</option>
        </select>

        <select
          name="tier"
          value={tier.displayValue}
          onChange={(e) => tier.onChange(e.target.value)}
        >
          {tierOptions.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>

        <FeatureCheckboxGroup
          options={featureOptions}
          selected={Array.isArray(features.value) ? features.value : []}
          onChange={features.onChange}
        />

        {region === 'EU' ? (
          <CustomBadgeControl
            id="dlg-rhf-customBadge"
            value={customBadge.displayValue}
            invalid={customBadge.invalid}
            describedBy={customBadge.aria['aria-describedby']}
            errorId={customBadge.errorId}
            error={customBadge.error}
            onChange={(val) => customBadge.onChange(val)}
          />
        ) : null}

        <input
          type="checkbox"
          name="requireNotes"
          checked={requireNotes}
          onChange={(e) => {
            requireNotesField.onChange(e.target.checked)
            void ctrl.trigger()
          }}
        />
        <input
          name="notes"
          value={notes.displayValue}
          aria-required={requireNotes ? 'true' : undefined}
          aria-invalid={notes.invalid ? 'true' : undefined}
          aria-describedby={notes.aria['aria-describedby']}
          onChange={(e) => notes.onChange(e.target.value)}
        />
        {notes.error ? <span id={notes.errorId}>{notes.error}</span> : null}

        <div role="alert" data-testid="live-summary">
          {submitState.errorSummary.announcement}
        </div>
        {submitState.disabledReason ? (
          <div data-testid="disabled-reason">{submitState.disabledReason}</div>
        ) : null}

        <button
          type="button"
          data-testid="confirm-btn"
          aria-disabled={submitState.ariaDisabled ? 'true' : undefined}
          disabled={!submitState.canSubmit}
          onClick={() => void submitRhfDialog(ctrl, formRef.current, props.onResult, setOpen)}
        >
          Confirm
        </button>
        <button
          type="button"
          data-testid="cancel-btn"
          onClick={() => {
            ctrl.reset()
            props.onResult(null)
            setOpen(false)
          }}
        >
          Cancel
        </button>
      </form>
    </div>
  )
}

/** Dispatches a controlled input value change compatible with React 19 in jsdom. */
function setInputValue(el: HTMLInputElement | HTMLSelectElement, value: string): void {
  const proto =
    el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  if (setter !== undefined) Reflect.apply(setter, el, [value])
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

/** Shared acceptance scenario run identically against both built-in and RHF dialogs. */
async function runDynamicDialogScenario(
  DialogComponent: typeof BuiltinDynamicDialog | typeof RhfDynamicDialog
): Promise<void> {
  /** Captured dialog result (`null` on cancel, stripped payload on valid confirm). */
  const capture = new DialogResultCapture()

  await act(async () => {
    root.render(<DialogComponent onResult={capture.record} />)
  })

  // 1. Personal branch renders personal fields only; fill them before switching to company.
  expect(container.querySelector('input[name="fullName"]')).not.toBeNull()
  expect(container.querySelector('input[name="companyName"]')).toBeNull()
  await act(async () => {
    setInputValue(container.querySelector('input[name="fullName"]') as HTMLInputElement, 'Ada')
    setInputValue(
      container.querySelector('input[name="nationalId"]') as HTMLInputElement,
      'ID-1234'
    )
  })

  // 2. Switch to company branch -> personal fields unmount, company fields appear.
  await act(async () => {
    ;(container.querySelector('[data-testid="switch-company"]') as HTMLButtonElement).click()
  })
  expect(container.querySelector('input[name="fullName"]')).toBeNull()
  expect(container.querySelector('input[name="companyName"]')).not.toBeNull()
  expect(container.querySelector('input[name="taxId"]')).not.toBeNull()

  // 3. Submit invalid company form -> focuses first invalid (`companyName`), sets aria-invalid & aria-describedby, announces live region.
  await act(async () => {
    ;(container.querySelector('[data-testid="confirm-btn"]') as HTMLButtonElement).click()
  })
  /** First invalid input in company branch. */
  const companyInput = container.querySelector('input[name="companyName"]') as HTMLInputElement
  expect(document.activeElement).toBe(companyInput)
  expect(companyInput.getAttribute('aria-invalid')).toBe('true')
  /** Error element referenced by `aria-describedby`. */
  const describedId = companyInput.getAttribute('aria-describedby')
  expect(describedId).toBeTruthy()
  expect(container.querySelector(`#${describedId}`)?.textContent).toContain('company name required')
  expect(container.querySelector('[data-testid="live-summary"]')?.textContent).toContain(
    'companyName'
  )

  // Confirm button becomes disabled with aria-disabled and visible reason while errors exist.
  /** Confirm button element. */
  const confirmBtn = container.querySelector('[data-testid="confirm-btn"]') as HTMLButtonElement
  expect(confirmBtn.disabled).toBe(true)
  expect(confirmBtn.getAttribute('aria-disabled')).toBe('true')
  expect(container.querySelector('[data-testid="disabled-reason"]')?.textContent).toBeTruthy()

  // 4. Fill company fields + switch region to EU -> dependent select, checkbox group, and custom badge control appear.
  await act(async () => {
    setInputValue(companyInput, 'Acme GmbH')
    setInputValue(container.querySelector('input[name="taxId"]') as HTMLInputElement, 'DE-99887')
    setInputValue(container.querySelector('select[name="region"]') as HTMLSelectElement, 'EU')
  })
  /** Tier options updated for EU region. */
  const tierOptionValues = Array.from(container.querySelectorAll('select[name="tier"] option')).map(
    (o) => (o as HTMLOptionElement).value
  )
  expect(tierOptionValues).toEqual(['eu-starter', 'eu-enterprise'])
  expect(container.querySelector('[data-feature="sepa"]')).not.toBeNull()
  expect(container.querySelector('[data-feature="ach"]')).toBeNull()
  expect(container.querySelector('[data-testid="custom-badge-control"]')).not.toBeNull()

  // 5. Toggle `requireNotes` so `notes` becomes conditionally required -> confirm disabled with reason until filled.
  await act(async () => {
    ;(container.querySelector('input[name="requireNotes"]') as HTMLInputElement).click()
  })
  expect(
    (container.querySelector('[data-testid="confirm-btn"]') as HTMLButtonElement).disabled
  ).toBe(true)
  expect(container.querySelector('[data-testid="disabled-reason"]')?.textContent).toBeTruthy()

  // Fill valid custom badge, check SEPA feature, and fill notes -> confirm re-enables and submits cleanly.
  await act(async () => {
    ;(container.querySelector('[data-testid="pick-eu-badge"]') as HTMLButtonElement).click()
    ;(container.querySelector('[data-feature="sepa"]') as HTMLInputElement).click()
    setInputValue(
      container.querySelector('input[name="notes"]') as HTMLInputElement,
      'Approved EU vendor'
    )
  })
  expect(
    (container.querySelector('[data-testid="confirm-btn"]') as HTMLButtonElement).disabled
  ).toBe(false)

  await act(async () => {
    ;(container.querySelector('[data-testid="confirm-btn"]') as HTMLButtonElement).click()
  })
  expect(container.querySelector('[data-testid="dialog-closed"]')?.textContent).toBe('closed')
  /** Submitted account payload captured from the dialog. */
  const result = capture.value
  expect(result).toBeDefined()
  expect(result?.type).toBe('company')
  expect(result?.companyName).toBe('Acme GmbH')
  expect(result?.taxId).toBe('DE-99887')
  expect(result?.customBadge).toBe('EU-900')
  expect(result?.features).toEqual(['sepa'])
  expect(result?.notes).toBe('Approved EU vendor')
  // Inactive `personal` branch fields must be completely stripped from submitted values!
  expect('fullName' in (result as object)).toBe(false)
  expect('nationalId' in (result as object)).toBe(false)
}

describe('Dynamic forms in dialogs (discriminated union, dependent controls, conditional required, ARIA & focus)', () => {
  it('passes all dynamic form behaviors under built-in FormRuntime', async () => {
    await runDynamicDialogScenario(BuiltinDynamicDialog)
  })

  it('passes identical dynamic form behaviors under react-hook-form', async () => {
    await runDynamicDialogScenario(RhfDynamicDialog)
  })

  it('discards changes and resolves null when the dialog is cancelled', async () => {
    /** Recorded dialog cancel outcome. */
    const capture = new DialogResultCapture()
    await act(async () => {
      root.render(<RhfDynamicDialog onResult={capture.record} />)
    })
    await act(async () => {
      ;(container.querySelector('[data-testid="cancel-btn"]') as HTMLButtonElement).click()
    })
    expect(capture.value).toBeNull()
    expect(container.querySelector('[data-testid="dialog-closed"]')?.textContent).toBe('closed')
  })
})
