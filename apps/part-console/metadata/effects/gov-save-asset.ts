/**
 * Validates `defineXXX` source via server `governance.inspectSource` and saves via
 * `governance.upsert`.
 */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { type IMutableStore } from '../helpers/action-utils.ts'
import { deriveSlugFromTitle, readLastTenant } from '../helpers/nav.ts'
import { localizeCatalogError } from '../helpers/error-messages.ts'
import { isJsonMaterialKind, jsonSourceWithId, readJsonDraft } from '../helpers/gov-json-draft.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  readonly stores: {
    readonly session: IMutableStore
    readonly ui: IMutableStore
    readonly catalog: IMutableStore
  }
  readonly resources: {
    readonly governance: {
      governance(a: { readonly tenant: string }): Promise<unknown>
    }
    readonly catalog: {
      mutate(a: {
        readonly path: string
        readonly payload: Readonly<Record<string, unknown>>
      }): Promise<unknown>
    }
  }
  readonly detail?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Validates and persists the active governance draft, then refreshes the governance list. */
export async function runGovSaveAsset(ctx: ICtx): Promise<void> {
  const s = ctx.stores.session.get()
  const u = ctx.stores.ui.get()
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  const name = String(u.govDraftName ?? '').trim()
  const rawId = String(u.govDraftId ?? '').trim() || deriveSlugFromTitle(name, 'asset')
  const version = String(u.govDraftVersion ?? '0.1.0').trim() || '0.1.0'
  const source = String(u.govDraftSpec ?? '').trim()
  const activeWorkspace = String(s.activeWorkspace ?? '').trim()
  const activeProject = String(s.activeProject ?? '').trim()
  const scope =
    activeProject !== '' && activeWorkspace !== ''
      ? 'project'
      : activeWorkspace !== ''
        ? 'workspace'
        : 'org'
  const kind = String(u.govDraftKind ?? 'theme').trim() || 'theme'
  if (name === '') {
    ctx.stores.ui.setField('dialogNameError', tConsole(locale, 'gov.nameRequired'))
    return
  }
  ctx.stores.ui.setField('dialogNameError', '')
  if (isJsonMaterialKind(kind) && readJsonDraft(source) === undefined) {
    ctx.stores.ui.setField('dialogSlugError', tConsole(locale, 'gov.jsonInvalid'))
    return
  }
  const activeTenant = String(s.activeTenant ?? '') || readLastTenant()
  if (activeTenant === '') return
  /** Source sent: a JSON material that names an `id` is named by the asset id, so both agree. */
  const sentSource = jsonSourceWithId(kind, source, rawId)
  if (source !== '' && !isJsonMaterialKind(kind)) {
    const inspected = (await ctx.resources.catalog.mutate({
      path: `/api/t/${encodeURIComponent(activeTenant)}/cmd/governance.inspectSource`,
      payload: { source }
    })) as
      | {
          readonly ok?: boolean
          readonly output?: { readonly valid?: boolean; readonly error?: string }
          readonly error?: { readonly message?: string }
        }
      | undefined
    if (inspected?.ok === true && inspected.output?.valid === false) {
      ctx.stores.ui.setField(
        'dialogSlugError',
        inspected.output.error ?? 'Invalid source definition'
      )
      return
    }
  }
  const res = (await ctx.resources.catalog.mutate({
    path: `/api/t/${encodeURIComponent(activeTenant)}/cmd/governance.upsert`,
    payload: {
      id: rawId,
      kind,
      scope,
      ...(scope !== 'org' && activeWorkspace !== '' ? { workspace: activeWorkspace } : {}),
      ...(scope === 'project' && activeProject !== '' ? { project: activeProject } : {}),
      name,
      version,
      source: sentSource
    }
  })) as { readonly ok?: boolean; readonly error?: { readonly message?: string } } | undefined
  if (res?.ok === false) {
    ctx.stores.ui.setField('dialogSlugError', localizeCatalogError(res, locale) ?? '')
    return
  }
  ctx.stores.catalog.setField(
    'governance',
    await ctx.resources.governance.governance({ tenant: activeTenant })
  )
  ctx.stores.ui.setField('dialogSlugError', '')
  ctx.stores.ui.setField('govEditorOpen', false)
  ctx.stores.session.setField('statusMessage', tConsole(locale, 'gov.savedToast'))
}

export default defineEffect({
  run: 'runGovSaveAsset',
  reads: ['session', 'ui'],
  writes: ['session', 'ui', 'catalog'],
  resources: ['catalog', 'governance']
})
