/**
 * Reads the Material Center draft's source through the service (`governance.inspectSource`) and
 * keeps the extracted metadata for the structured tab. Unreadable source keeps no metadata and
 * shows the parser's message instead.
 */
import { defineEffect } from '@migaia/part-host'
import { type IMutableStore } from '../helpers/action-utils.ts'
import { isJsonMaterialKind, readJsonDraft } from '../helpers/gov-json-draft.ts'
import { readLastTenant } from '../helpers/nav.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  readonly detail?: unknown
  readonly stores: { readonly session: IMutableStore; readonly ui: IMutableStore }
  readonly resources: {
    readonly catalog: {
      mutate(a: {
        readonly path: string
        readonly payload: Readonly<Record<string, unknown>>
      }): Promise<unknown>
    }
  }
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Answer of `governance.inspectSource`, as far as the editor reads it. */
type IInspectAnswer = {
  readonly valid?: boolean
  readonly metadata?: Readonly<Record<string, unknown>>
  readonly error?: string | { readonly message?: string }
}

/** Parser or service message of a refused inspection. */
function errorText(answer: IInspectAnswer | undefined): string {
  /** Error field. */
  const error = answer?.error
  return typeof error === 'string' ? error : (error?.message ?? '')
}

/** Reads a JSON draft here: the define parser cannot read JSON. */
function inspectJsonDraft(ctx: ICtx, source: string): void {
  /** Draft config. */
  const config = readJsonDraft(source)
  ctx.stores.ui.setField('govDraftMeta', config ?? {})
  ctx.stores.ui.setField(
    'govDraftMetaError',
    config === undefined
      ? tConsole(String(ctx.stores.session.get().locale ?? ''), 'gov.jsonInvalid')
      : ''
  )
}

/** Inspects the draft source and stores its metadata or the reason it could not be read. */
export async function runGovInspectDraft(ctx: ICtx): Promise<void> {
  /** Session fields. */
  const s = ctx.stores.session.get()
  /** Tenant the editor works in. */
  const tenant = String(s.activeTenant ?? '') || readLastTenant()
  /** Draft source. */
  const source = String(ctx.stores.ui.get().govDraftSpec ?? '')
  if (tenant === '' || source.trim() === '') {
    ctx.stores.ui.setField('govDraftMeta', {})
    ctx.stores.ui.setField('govDraftMetaError', '')
    return
  }
  if (isJsonMaterialKind(String(ctx.stores.ui.get().govDraftKind ?? ''))) {
    inspectJsonDraft(ctx, source)
    return
  }
  /** Service answer. */
  const answer = (await ctx.resources.catalog.mutate({
    path: `/api/t/${encodeURIComponent(tenant)}/cmd/governance.inspectSource`,
    payload: { source }
  })) as IInspectAnswer | undefined
  if (answer?.valid === true && answer.metadata !== undefined) {
    ctx.stores.ui.setField('govDraftMeta', answer.metadata)
    ctx.stores.ui.setField('govDraftMetaError', '')
    return
  }
  ctx.stores.ui.setField('govDraftMeta', {})
  ctx.stores.ui.setField('govDraftMetaError', errorText(answer))
}

export default defineEffect({
  run: 'runGovInspectDraft',
  reads: ['session', 'ui'],
  writes: ['ui'],
  resources: ['catalog']
})
