import { useState, type FormEvent } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { useFormModel, type IUseFormModelResult } from '@migaia/part-plugin-react/runtime'
import orderDraftModel, {
  validateAmountCap,
  validateOrderDraft,
  type IOrderDraftValues
} from '../../models/order-draft.ts'

/** Props accepted by `DraftForm`. */
type IDraftFormProps = {
  readonly title?: string
  readonly testId?: string
} & IRootProps

/** Field validator map bound to `order-draft` custom validators. */
const FIELD_VALIDATORS = {
  amount: validateAmountCap
} as const

/** Formats the submission confirmation message for a valid `order-draft` form submission. */
function formatSubmittedSummary(values: IOrderDraftValues): string {
  return `Submitted ${values.code} for ${values.customer} ($${values.amount})`
}

/**
 * Handles HTML form submission via `FormRuntime.submit` without declaring nested functions inside
 * `DraftForm`.
 */
function submitDraftForm(
  event: FormEvent<HTMLFormElement>,
  form: IUseFormModelResult<IOrderDraftValues>,
  setSavedSummary: (next: string) => void
): void {
  event.preventDefault()
  void form.submit((values) => {
    setSavedSummary(formatSubmittedSummary(values))
  })
}

/**
 * Form part backed by `defineModel` + `useFormModel` with live errors, dirty badge, and
 * `beforeunload` guard (State R10).
 */
export function DraftForm(props: IDraftFormProps) {
  /** Human-readable summary of the last accepted form submission. */
  const [savedSummary, setSavedSummary] = useState('Not submitted yet')
  /** Reactive form runtime wired to `orderDraftModel` with `beforeunload` dirty leave prompt. */
  const form = useFormModel<IOrderDraftValues>('order-draft', orderDraftModel, {
    fieldValidators: FIELD_VALIDATORS,
    formValidator: validateOrderDraft,
    leavePrompt: 'Unsaved order draft changes will be lost.'
  })

  return (
    <form
      {...(props.attrs as object)}
      data-testid={props.testId ?? 'draft-form'}
      style={props.style}
      onSubmit={(event) => submitDraftForm(event, form, setSavedSummary)}
      className={`space-y-4 rounded-lg border bg-card p-4 ${props.className ?? ''}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{props.title ?? 'Order Draft Model Form'}</h3>
        <div className="flex items-center gap-2 text-xs">
          <span
            data-testid="form-dirty"
            className={`rounded px-2 py-0.5 font-mono ${form.dirty ? 'bg-amber-100 text-amber-900' : 'bg-muted text-muted-foreground'}`}
          >
            {form.dirty ? 'dirty' : 'clean'}
          </span>
          <span
            data-testid="form-valid"
            className={`rounded px-2 py-0.5 font-mono ${form.valid ? 'bg-emerald-100 text-emerald-900' : 'bg-destructive/15 text-destructive'}`}
          >
            {form.valid ? 'valid' : 'invalid'}
          </span>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-xs">
          <span className="font-medium">Customer (required, minLength 2)</span>
          <input
            data-testid="input-customer"
            value={form.values.customer}
            onChange={(e) => form.setValue('customer', e.target.value)}
            placeholder="Acme Corp"
            className="w-full rounded border bg-background px-2.5 py-1.5 text-sm"
          />
          {form.errors.customer ? (
            <p data-testid="err-customer" className="text-destructive">
              {form.errors.customer}
            </p>
          ) : null}
        </label>

        <label className="space-y-1 text-xs">
          <span className="font-medium">Order Code (pattern ORD-123)</span>
          <input
            data-testid="input-code"
            value={form.values.code}
            onChange={(e) => form.setValue('code', e.target.value)}
            placeholder="ORD-401"
            className="w-full rounded border bg-background px-2.5 py-1.5 text-sm"
          />
          {form.errors.code ? (
            <p data-testid="err-code" className="text-destructive">
              {form.errors.code}
            </p>
          ) : null}
        </label>

        <label className="space-y-1 text-xs">
          <span className="font-medium">Amount (min 10, max 10000 custom)</span>
          <input
            data-testid="input-amount"
            type="number"
            value={String(form.values.amount)}
            onChange={(e) => form.setValue('amount', Number(e.target.value))}
            className="w-full rounded border bg-background px-2.5 py-1.5 text-sm"
          />
          {form.errors.amount ? (
            <p data-testid="err-amount" className="text-destructive">
              {form.errors.amount}
            </p>
          ) : null}
        </label>

        <label className="space-y-1 text-xs">
          <span className="font-medium">Notes (required if amount &gt;= 1000)</span>
          <input
            data-testid="input-notes"
            value={form.values.notes}
            onChange={(e) => form.setValue('notes', e.target.value)}
            placeholder="Optional approval note"
            className="w-full rounded border bg-background px-2.5 py-1.5 text-sm"
          />
          {form.errors.notes ? (
            <p data-testid="err-notes" className="text-destructive">
              {form.errors.notes}
            </p>
          ) : null}
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          data-testid="form-submit"
          disabled={form.submitting}
          className="rounded bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
        >
          Submit Draft
        </button>
        <button
          type="button"
          data-testid="form-validate"
          onClick={() => form.validate()}
          className="rounded border px-3 py-1.5 text-xs"
        >
          Validate
        </button>
        <button
          type="button"
          data-testid="form-reset"
          onClick={() => {
            form.reset()
            setSavedSummary('Reset to initial defaults')
          }}
          className="rounded border px-3 py-1.5 text-xs"
        >
          Reset
        </button>
        <span data-testid="form-status" className="ml-auto font-mono text-xs text-muted-foreground">
          {savedSummary}
        </span>
      </div>
    </form>
  )
}

export default definePart({
  component: 'DraftForm',
  props: {
    title: 'string',
    testId: 'string'
  },
  events: []
})
