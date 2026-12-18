/** Switches one choice of the policy form and writes it into the draft source. */
import { defineEffect } from '@migaia/part-host'
import { type IMutableStore } from '../helpers/action-utils.ts'
import { readJsonDraft, withJsonField } from '../helpers/gov-json-draft.ts'

type ICtx = {
  /** `field` is the policy field; a list field names the entry in `value`. */
  readonly detail?: {
    readonly field?: string
    readonly value?: string
    readonly checked?: boolean
  }
  readonly stores: { readonly ui: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Applies the choice; an unreadable draft stays as it is, since the source tab says why. */
export async function runPolicyToggle(ctx: ICtx): Promise<void> {
  /** Choice. */
  const { field, value, checked } = ctx.detail ?? {}
  if (!field) return
  /** Draft source. */
  const source = String(ctx.stores.ui.get().govDraftSpec ?? '')
  /** Entries of the field now. */
  const entries = readJsonDraft(source)?.[field]
  /** Field after the choice. */
  const next = withJsonField(
    source,
    field,
    value === undefined
      ? checked === true
      : withEntry(Array.isArray(entries) ? entries : [], value, checked === true)
  )
  if (next === undefined) return
  ctx.stores.ui.setField('govDraftSpec', next.source)
  ctx.stores.ui.setField('govDraftMeta', next.config)
  ctx.stores.ui.setField('dialogSlugError', '')
}

/** `entries` with `value` in it or not. */
function withEntry(entries: readonly unknown[], value: string, on: boolean): readonly unknown[] {
  /** Entries without the value. */
  const others = entries.filter((entry) => entry !== value)
  return on ? [...others, value] : others
}

export default defineEffect({ run: 'runPolicyToggle', reads: ['ui'], writes: ['ui'] })
