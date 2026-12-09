/**
 * One edit in the Material Center's structured tables: the typed text shows in the table at once,
 * then the service rewrites that text in the draft source (`governance.inspectSource` with an
 * `edit`) and the draft takes the new source and metadata.
 */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { localizeCatalogError } from '../helpers/error-messages.ts'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { type IMutableStore } from '../helpers/action-utils.ts'
import { isJsonMaterialKind, jsonCellValue, withJsonField } from '../helpers/gov-json-draft.ts'
import { govTextPath, withMetaText } from '../helpers/gov-text-edit.ts'
import { readLastTenant } from '../helpers/nav.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  /** `table` names the structured table; `change` is the cell input's `{ rowKey, column, value }`. */
  readonly detail?: {
    readonly table?: string
    readonly change?: {
      readonly rowKey?: string | number
      readonly column?: string
      readonly value?: string | boolean
    }
  }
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

/** Answer of `governance.inspectSource` with an edit, as far as the editor reads it. */
type IEditAnswer = {
  readonly ok?: boolean
  readonly valid?: boolean
  readonly source?: string
  readonly metadata?: Readonly<Record<string, unknown>>
  readonly error?: string | { readonly message?: string }
}

/**
 * Times the edit is sent: once, plus a resend each time another answer replaced the draft source
 * while this one was on its way. Three covers edits of three cells within one round trip.
 */
const MAX_SENDS = 3

/**
 * Cell edits sent and not yet settled, keyed by config path: the latest typed text of each cell.
 * Deliberately module-private: the draft is one per page, and an applied answer re-lays these texts
 * over its metadata so a cell still waiting for its own answer keeps showing what was typed.
 */
const inFlight = new Map<string, { readonly path: readonly string[]; readonly value: string }>()

/** Key of `path` in `inFlight`. */
function pathKey(path: readonly string[]): string {
  return path.join('\u0000')
}

/** `meta` with every in-flight cell text laid over it. One pass over the in-flight edits. */
function withInFlight(meta: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> {
  /** Metadata built so far. */
  let out = meta
  for (const edit of inFlight.values()) out = withMetaText(out, edit.path, edit.value)
  return out
}

/** Settles the edit of `key` unless a newer edit of the same cell replaced it. */
function settle(key: string, value: string): void {
  if (inFlight.get(key)?.value === value) inFlight.delete(key)
}

/**
 * Text of a refused edit. A service refusal (`ok: false`, or no answer) shows the console's own
 * text for its code; an unreadable draft (`valid: false`) shows the parser's message, as the source
 * tab does.
 */
function refusalText(answer: IEditAnswer | undefined, locale: string): string {
  if (answer === undefined || answer.ok === false) {
    return localizeCatalogError(answer as Parameters<typeof localizeCatalogError>[0], locale) ?? ''
  }
  /** Parser error field. */
  const error = answer.error
  return typeof error === 'string' ? error : (error?.message ?? '')
}

/**
 * Applies one cell edit. An answer is dropped when the cell has been edited again meanwhile (the
 * newer edit carries the whole text and answers for itself), and asked again on the current source
 * when another answer replaced the source it was computed on. A refusal shows as the structured
 * error and keeps the source.
 */
export async function runGovEditStructuredText(ctx: ICtx): Promise<void> {
  /** Cell change. */
  const change = ctx.detail?.change
  if (isJsonMaterialKind(String(ctx.stores.ui.get().govDraftKind ?? ''))) {
    editJsonField(ctx, String(change?.rowKey ?? ''), String(change?.column ?? ''), change?.value)
    return
  }
  /** Config path of the cell. */
  const path = govTextPath(
    String(ctx.detail?.table ?? ''),
    String(change?.rowKey ?? ''),
    String(change?.column ?? '')
  )
  /** Tenant the editor works in. */
  const tenant = String(ctx.stores.session.get().activeTenant ?? '') || readLastTenant()
  if (path === undefined || typeof change?.value !== 'string' || tenant === '') return
  /** Typed text. */
  const value = change.value
  /** Draft metadata before the edit. */
  const meta = (ctx.stores.ui.get().govDraftMeta ?? {}) as Readonly<Record<string, unknown>>
  /** In-flight key of the cell. */
  const key = pathKey(path)
  inFlight.set(key, { path, value })
  ctx.stores.ui.setField('govDraftMeta', withMetaText(meta, path, value))
  try {
    await sendEdit(ctx, tenant, path, value)
  } finally {
    settle(key, value)
  }
}

/**
 * Edits one top-level field of a JSON draft here, since the service rewrites only define sources. A
 * list cell keeps its typed text so the table shows it as typed. An unreadable draft keeps its
 * source and says why; a changed source drops the reason a save was refused.
 */
function editJsonField(ctx: ICtx, field: string, column: string, value: unknown): void {
  if (field === '') return
  /** Draft after the edit. */
  const next = withJsonField(
    String(ctx.stores.ui.get().govDraftSpec ?? ''),
    field,
    jsonCellValue(column, value)
  )
  if (next === undefined) {
    /** UI language. */
    const locale = normalizeUiLocale(ctx.stores.session.get().locale, CONSOLE_DEFAULT_LOCALE)
    ctx.stores.ui.setField('govDraftMetaError', tConsole(locale, 'gov.jsonInvalid'))
    return
  }
  if (column === 'list')
    ctx.stores.ui.setField('govListDraft', { field, text: String(value ?? '') })
  ctx.stores.ui.setField('govDraftSpec', next.source)
  ctx.stores.ui.setField('govDraftMeta', next.config)
  ctx.stores.ui.setField('govDraftMetaError', '')
  ctx.stores.ui.setField('dialogSlugError', '')
}

/**
 * Sends the edit until its answer applies, is superseded or is refused (see `MAX_SENDS`). An
 * applied answer changes the source, so it drops the reason a save was refused.
 */
async function sendEdit(
  ctx: ICtx,
  tenant: string,
  path: readonly string[],
  value: string
): Promise<void> {
  for (let send = 0; send < MAX_SENDS; send += 1) {
    /** Source the edit is applied to. */
    const source = String(ctx.stores.ui.get().govDraftSpec ?? '')
    /** Service answer. */
    const answer = (await ctx.resources.catalog.mutate({
      path: `/api/t/${encodeURIComponent(tenant)}/cmd/governance.inspectSource`,
      payload: { source, edit: { path, value } }
    })) as IEditAnswer | undefined
    /** Draft fields now. */
    const now = ctx.stores.ui.get()
    if (inFlight.get(pathKey(path))?.value !== value) return
    if (answer?.valid !== true || typeof answer.source !== 'string') {
      ctx.stores.ui.setField(
        'govDraftMetaError',
        refusalText(
          answer,
          normalizeUiLocale(ctx.stores.session.get().locale, CONSOLE_DEFAULT_LOCALE)
        )
      )
      return
    }
    if (now.govDraftSpec !== source) continue
    ctx.stores.ui.setField('govDraftSpec', answer.source)
    settle(pathKey(path), value)
    ctx.stores.ui.setField('govDraftMeta', withInFlight(answer.metadata ?? {}))
    ctx.stores.ui.setField('govDraftMetaError', '')
    ctx.stores.ui.setField('dialogSlugError', '')
    return
  }
}

export default defineEffect({
  run: 'runGovEditStructuredText',
  reads: ['session', 'ui'],
  writes: ['ui'],
  resources: ['catalog']
})
